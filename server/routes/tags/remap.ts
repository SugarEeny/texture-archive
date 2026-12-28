import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { mapPrismaError } from '../../helpers/prismaErrorHandler';
import { invalidateTagRedirectCache } from '../../helpers/tagRedirect';
import { invalidateStatsCache } from '../../helpers/stats/statsCache';
import {
  applyRemapOp,
  purgeLiveTagRedirects,
  type ApplyRemapResult
} from '../../helpers/tags/applyRemap';
import { previewRemapOp, type RemapPreview } from '../../helpers/tags/previewRemap';
import { foldRemapOps, validateRemapOps, type FoldedOp } from '../../helpers/tags/remapPlan';
import { removeTagIcons } from '../../helpers/tags/removeTagIcons';
import { parseRemapBody } from './remapDto';

/**
 * タグの統合・分割（写像の下見と適用）。
 *
 * **プレビューと実行はエンドポイントを分ける**（`dryRun` フラグにしない）。
 * フラグ方式は付け忘れが即データ破壊になり、しかも undo が無い。
 * 一方で「プレビューで見た件数と実行結果がずれる」のも最悪なので、
 * **検証（{@link planRemap}）と件数の畳み込み（{@link sumCounts}）は両方が同じものを通る**。
 *
 * 書き込み経路は `server/helpers/writeGuard.ts` により GET/HEAD 以外が既定で admin 限定、
 * API キー経由は `apiScopeRules.ts` の `/tags/remap` 専用ルール（master:write）が守る。
 */

/** 作品付与の合計。プレビューと実行で数え方を揃えるための共通形 */
interface RemapCounts {
  moved: number;
  merged: number;
}

interface RemapTotals {
  totalMoved: number;
  totalMerged: number;
}

/** 件数の畳み込み。**プレビューと実行の両方がここを通る**（別々に数えるとずれる） */
function sumCounts(rows: readonly RemapCounts[]): RemapTotals {
  let totalMoved = 0;
  let totalMerged = 0;
  for (const row of rows) {
    totalMoved += row.moved;
    totalMerged += row.merged;
  }
  return { totalMoved, totalMerged };
}

const previewCounts = (p: RemapPreview): RemapCounts => ({
  moved: p.totalMoved,
  merged: p.totalMerged
});

const appliedCounts = (r: ApplyRemapResult): RemapCounts => ({
  moved: r.movedAssignments,
  merged: r.mergedAssignments
});

/**
 * 入力を検証し、適用順に依存しない写像へ畳む。**プレビューと実行で必ずここを通す** —
 * 検証を二重に書くと「プレビューは通ったのに実行で 409」が起きる。
 *
 * `titleOf` は**全タグ分**を渡す（別名が「操作後も残るタグ」の名前と衝突していないかを
 * `validateRemapOps` が見るため）。`existingTagIds` も同じ取得から作る。
 * 親子関係（parentMap）はここでは読まない — 子の付け替え判定は同じバッチ内の
 * 先行 op の結果を見る必要があるため、`applyRemapOp` が tx 内で読み直す。
 */
async function planRemap(db: PrismaClient, raw: unknown): Promise<FoldedOp[]> {
  const { ops } = parseRemapBody(raw);
  const tags = await db.tag.findMany({ select: { id: true, title: true, adult: true } });
  const titleOf = new Map(tags.map((t) => [t.id, t.title]));
  validateRemapOps(ops, { existingTagIds: new Set(titleOf.keys()), titleOf });
  const folded = foldRemapOps(ops, titleOf);
  assertAdultStaysAdult(folded, new Set(tags.filter((t) => t.adult).map((t) => t.id)), titleOf);
  return folded;
}

/**
 * R18 のタグは R18 のタグへしか寄せない。R18 でないタグへ寄せると、旧名（TagRedirect）・
 * 別名・付与が R18 を見られない人にも見えるようになるため。
 * 判定は畳んだ後の最終的な引き継ぎ先で行う（連鎖の途中のタグは消えるので関係ない）。
 */
function assertAdultStaysAdult(
  folded: FoldedOp[],
  adultIds: ReadonlySet<number>,
  titleOf: ReadonlyMap<number, string>
): void {
  for (const op of folded) {
    if (!adultIds.has(op.fromTagId)) continue;
    const plain = op.toTagIds.find((id) => !adultIds.has(id));
    if (plain === undefined) continue;
    throw new HttpError(
      400,
      `R18 のタグ「${op.fromTitle}」は、R18 でないタグ「${titleOf.get(plain) ?? ''}」へ統合・分割できません`
    );
  }
}

/**
 * バッチ全体を1トランザクションで適用する。途中で失敗したら全 op が巻き戻る
 * （「一部だけ統合済み」は undo が無い以上、残してはいけない状態）。
 */
async function applyBatch(db: PrismaClient, folded: FoldedOp[]): Promise<ApplyRemapResult[]> {
  try {
    return await db.$transaction(
      async (tx) => {
        const results: ApplyRemapResult[] = [];
        // 畳んだ後の op は互いに独立だが、SQLite は単一ライタなので直列に流す
        for (const op of folded) results.push(await applyRemapOp(op, tx));
        // 生きたタグ発のリダイレクト掃除は**1バッチ1回・全 op の適用後**（同じ tx 内で）
        await purgeLiveTagRedirects(tx);
        return results;
      },
      // 既定の5秒では数百件のバッチに足りない。この2つは better-sqlite3 アダプタでも
      // 効くことを実測済み（効かないと長いバッチが途中で打ち切られる）
      { timeout: 120_000, maxWait: 15_000 }
    );
  } catch (e) {
    mapPrismaError(e, {
      duplicate: 'タグ名または別名が重複するため統合できません',
      notFound: 'タグが見つかりません',
      fkConflict: '他のデータから参照されているため統合できません'
    });
  }
}

export function createTagsRemapRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  /** 件数の下見。**書き込みは一切しない**ので tx も張らない */
  router.post(
    '/tags/remap/preview',
    asyncHandler(async (req, res) => {
      const folded = await planRemap(db, req.body);
      // 互いに依存しない読み取りなので並列で引く
      const ops = await Promise.all(folded.map((op) => previewRemapOp(op, db)));
      res.json({ ops, ...sumCounts(ops.map(previewCounts)) });
    })
  );

  router.post(
    '/tags/remap',
    asyncHandler(async (req, res) => {
      const folded = await planRemap(db, req.body);
      const ops = await applyBatch(db, folded);

      // 重いキャッシュ無効化は**tx の外**（tx 内で長時間 I/O を持つと SQLite の
      // 書込ロックを保持する — applyMetaRemap.ts と同じ方針）。
      // 統計は固定キーで全ユーザー共有のため、捨てないと消えたタグを 0 件で返し続ける
      invalidateTagRedirectCache();
      invalidateStatsCache('library');
      // 統合元の画像は引き継がず捨てる（統合先の画像はそのまま）。tx の外・DB 確定後
      await removeTagIcons(
        dataDir,
        ops.map((o) => o.fromTagId)
      );

      const totals = sumCounts(ops.map(appliedCounts));
      logger.info('tags/remap', 'Applied tag merges and splits', { ops: ops.length, ...totals });
      res.json({ ops, ...totals });
    })
  );

  return router;
}
