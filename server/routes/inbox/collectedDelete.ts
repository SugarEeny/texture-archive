import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { removeCollectedThumbnailFile } from '../../helpers/inbox/collectedThumbnail';
import { removeFileSetDir } from '../../helpers/inbox/files/fileSetDisk';
import { findLinkedContents, linkedContentOf } from '../../helpers/inbox/linkedContents';
import {
  COLLECTED_DELETE_LIMITS,
  type CollectedDeletePreview,
  type CollectedDeleteResult
} from '../../helpers/inbox/collectedDeleteTypes';
import { parseCollectedId } from './collectedDto';

/**
 * 採録（`CollectedMetadata`）を消す3本の口。
 *
 * 認可はルータ先頭の `createRequireAdmin()`（`index.ts`）で既に閉じている。ここで
 * ハンドラごとに貼らない（`collected.ts` と同じ判断）。加えてスコープ表
 * （`apiScopeRules.ts`）でも `admin` に寄せてある —— 拡張の収集プリセット
 * （inbox:read / inbox:write / master:read）のキーで受け皿を空にできてしまうため、
 * ここは人の作業に限定する。
 *
 * ## 手順は「行を読む → DB を消す → サムネを unlink」の3段で固定する
 *
 * `thumbnailPath` は DB を消す前に読んでおく必要がある（消した後では引けない）。
 * **DB を先に消すのは、unlink が失敗したときの壊れ方を選んでいる**——DB 行だけ先に
 * 消えてサムネ実体が残っても、それは一覧から辿れない孤児ファイルで、
 * `DELETE /storage/inbox-thumbnails`（`/settings` のストレージ掃除）でいつでも
 * 回収できる。逆に unlink を先にして DB 側の delete が失敗すると、
 * 「一覧には残っているのに画像だけ 404 になる行」ができる。DB は一覧の唯一の真実
 * （source of truth）なので、こちらの壊れ方は人が気付いても直しようがない。
 *
 * 実体ファイルの束（`CollectedFileSet`）も同じ順序で扱う。行は FK の Cascade で採録と一緒に
 * 消えるので、束の id は DB を消す前に読んでおき、ディレクトリは後から消す。
 */
export function registerCollectedDeleteRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.delete(
    '/inbox/collected/:id',
    asyncHandler(async (req, res) => {
      // GET /inbox/collected/:id と対称: 非数値 id は findUnique に渡さず先に 404
      // にする（Prisma 例外 = 500 を避ける。collectedDto.ts の parseCollectedId）
      const id = parseCollectedId(req.params.id);
      if (id === null) throw new HttpError(404, '採録が見つかりません');

      const row = await db.collectedMetadata.findUnique({
        where: { id },
        select: { thumbnailPath: true, fileSets: { select: { id: true } } }
      });
      if (!row) throw new HttpError(404, '採録が見つかりません');

      await db.collectedMetadata.delete({ where: { id } });
      await Promise.all([
        removeCollectedThumbnailFile(dataDir, row.thumbnailPath),
        ...row.fileSets.map((set) => removeFileSetDir(dataDir, set.id))
      ]);

      res.json({ deleted: 1 } satisfies CollectedDeleteResult);
    })
  );

  router.post(
    '/inbox/collected/batch-delete',
    asyncHandler(async (req, res) => {
      const ids = parseIdsBody(req.body);

      // 存在しない id は黙って無視する（冪等）。deleted は実際に消えた行数で、
      // 要求した ids の件数と一致しないことがある
      const rows = await db.collectedMetadata.findMany({
        where: { id: { in: ids } },
        select: { id: true, thumbnailPath: true, fileSets: { select: { id: true } } }
      });
      if (rows.length > 0) {
        await db.collectedMetadata.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
        // unlink は上限 500 件（COLLECTED_DELETE_LIMITS.maxIds）なので同時実行数を
        // 制限しない（500 並列でも OS のファイルディスクリプタ上限に届かない規模）
        // 束のディレクトリは 1 採録あたり高々 2 つなので、合わせても同じ規模に収まる
        await Promise.all(
          rows.flatMap((r) => [
            removeCollectedThumbnailFile(dataDir, r.thumbnailPath),
            ...r.fileSets.map((set) => removeFileSetDir(dataDir, set.id))
          ])
        );
      }

      res.json({ deleted: rows.length } satisfies CollectedDeleteResult);
    })
  );

  router.post(
    '/inbox/collected/batch-delete/preview',
    asyncHandler(async (req, res) => {
      const ids = parseIdsBody(req.body);

      // 何も消さない下見。既に消された id は total に数えない（呼び出し元が見せる
      // 確認ダイアログの「N 件」が、実際に消える件数と一致するようにする）
      const rows = await db.collectedMetadata.findMany({
        where: { id: { in: ids } },
        select: { platformId: true, externalId: true, purchasedAt: true }
      });

      // linked の数え方は linkedContents.ts の 2 IN superset 方式（findLinkedContents）を
      // そのまま使う。作品鍵の OR 連鎖は SQLite の式深さ上限に当たるため組まない
      const linked = await findLinkedContents(db, rows);
      const linkedCount = rows.filter((row) => linkedContentOf(linked, row) !== null).length;
      const purchasedCount = rows.filter((row) => row.purchasedAt !== null).length;

      res.json({
        total: rows.length,
        linked: linkedCount,
        purchased: purchasedCount
      } satisfies CollectedDeletePreview);
    })
  );
}

/** 一括削除2口が共有する body スキーマ。上限は `COLLECTED_DELETE_LIMITS.maxIds` */
const batchDeleteBodySchema = z
  .object({
    ids: z
      .array(
        z.number({ message: 'ids は数値の配列で指定してください' }).int({
          message: 'ids は整数の配列で指定してください'
        })
      )
      .min(1, { message: 'ids は1件以上指定してください' })
      .max(COLLECTED_DELETE_LIMITS.maxIds, {
        message: `ids は${COLLECTED_DELETE_LIMITS.maxIds}件以内で指定してください`
      })
  })
  .strict();

/**
 * 一括2口（batch-delete / batch-delete/preview）で共有する body 検証。
 * issues をそのまま返す流儀は `collected.ts` の 400 と同じ。
 */
export function parseIdsBody(body: unknown): number[] {
  const parsed = batchDeleteBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, '削除する id の形式が正しくありません', {
      issues: parsed.error.issues
    });
  }
  return parsed.data.ids;
}
