import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { logger } from '../helpers/logger';
import { formatCsv } from '../helpers/csv/formatCsv';
import { decodeCsvBytes } from '../helpers/csv/decodeCsv';
import { buildTimestampedFileName } from '../helpers/timestampedFileName';
import { buildContentDisposition } from '../helpers/download/downloadName';
import { invalidateStatsCache } from '../helpers/stats/statsCache';
import { canSeeAdultTags } from '../helpers/tagScope';
import { requireScope } from '../middleware/accessScope';
import { findMasterCsvKind } from '../helpers/masterCsv/registry';
import { resolveExportProfile } from '../helpers/masterCsv/exportProfile';
import { computeBaseline } from '../helpers/masterCsv/fingerprint';
import { createImportBackup, pruneBackupDir } from '../helpers/backup/importBackup';
import type { MasterCsvKind, MasterCsvPlan } from '../helpers/masterCsv/kind';
import type { MasterCsvPlanDto } from '../helpers/masterCsv/dto';

/**
 * マスタの CSV 往復。
 *
 * 下見（preview）と取り込み（import）は**エンドポイントを分ける**（`dryRun` フラグにしない）。
 * どちらも種目の `plan()` という同じ 1 本を通るので「下見は通ったのに実行で落ちる」が起きない
 * （`routes/tags/remap.ts` と同じ流儀）。
 *
 * 取り込みの手順には順序の意味がある:
 *   ① tx の外で plan を通し、エラーがあれば 400（1 行も書かない）
 *   ② バックアップ（`VACUUM INTO` は tx の中では実行できない。①が先なので無駄に溜まらない）
 *   ③ tx の中で **もう一度** plan → 指紋照合 → commit
 *
 * 認可は `writeGuard` が非 GET を既定 admin にするので追加のガードは要らない。
 * 書き出し（GET と `POST /export`）は role=user にも開く — 同じ情報は `GET /api/tags` から取れるので
 * 情報量は増えない。`POST /export` は ID の一覧を本文で受けるための POST で、何も書かない。
 */

/** 下見を通らずに取り込ませないための合図。無ければ 400（サーバ側で機械強制する） */
const BASELINE_HEADER = 'x-master-csv-baseline';

/** UTF-8 BOM。ソースに直接置くと不可視でレビューできないのでエスケープで持つ */
const BOM = '\ufeff';

const CONFLICT_MESSAGE = '他の変更が入りました。もう一度下見をしてください';

function requireKind(id: string): MasterCsvKind {
  const kind = findMasterCsvKind(id);
  if (!kind) throw new HttpError(404, 'その種類の CSV はありません');
  return kind;
}

/**
 * 生ボディを CSV 文字列にする。
 * Content-Type が無いと `express.raw` が素通しして `req.body` が undefined のまま入るので、
 * ここで弾かないと 500 に化ける。
 */
function readCsvBody(body: unknown): string {
  if (!Buffer.isBuffer(body)) {
    throw new HttpError(400, 'CSV は text/csv の本文として送ってください');
  }
  return decodeCsvBytes(new Uint8Array(body));
}

/** 選んだ行の ID。空や欠けを「全件」と読み替えない（絞ったつもりで全部出るのを防ぐ） */
function readExportIds(raw: unknown): ReadonlySet<number> {
  if (!Array.isArray(raw) || raw.length === 0 || !raw.every((id) => Number.isSafeInteger(id))) {
    throw new HttpError(400, 'ids は 1 件以上の ID の配列で送ってください');
  }
  return new Set(raw as number[]);
}

/** 1 行目（ヘッダ）と、鍵の列が `ids` に含まれる行だけを残す。並びは変えない */
function pickRows(kind: MasterCsvKind, rows: string[][], ids: ReadonlySet<number>): string[][] {
  const keyIndex = kind.columns.findIndex((c) => c.role === 'key');
  return rows.filter((row, i) => i === 0 || ids.has(Number(row[keyIndex])));
}

function toDto(plan: MasterCsvPlan, baseline: string, backupFile: string | null): MasterCsvPlanDto {
  return {
    summary: plan.summary,
    diffs: plan.diffs,
    diffTruncated: plan.diffTruncated,
    changedColumnCounts: plan.changedColumnCounts,
    errors: plan.errors,
    warnings: plan.warnings,
    skipped: plan.skipped,
    ignoredColumns: plan.ignoredColumns,
    baseline,
    backupFile
  };
}

export function createMasterCsvRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  /** `ids` があればその行だけ、無ければ全件を送る */
  async function sendExport(
    req: Request,
    res: Response,
    rawProfile: unknown,
    ids?: ReadonlySet<number>
  ): Promise<void> {
    const kind = requireKind(req.params.kind as string);
    // タグの CSV は親の名前の列から R18 タグ名が漏れる。伏せた CSV は作らず、無いものとして 404
    if (kind.id === 'tags' && !canSeeAdultTags(requireScope(req))) {
      throw new HttpError(404, 'その種類の CSV はありません');
    }
    const { bom, eol } = resolveExportProfile(rawProfile);
    // 本文は全部組み立ててから送る。途中で例外が出たときに CSV のヘッダーを書き始めていると、
    // エラー JSON が .csv として落ちてくる
    const all = await kind.exportRows(db);
    const rows = ids ? pickRows(kind, all, ids) : all;
    const body = Buffer.from(`${bom ? BOM : ''}${formatCsv(rows, { eol })}`, 'utf8');
    const fileName = buildTimestampedFileName(kind.filePrefix, 'csv', new Date());
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Length', String(body.byteLength));
    res.setHeader('Content-Disposition', buildContentDisposition(fileName));
    res.end(body);
  }

  router.get(
    '/master-csv/:kind',
    asyncHandler((req, res) => sendExport(req, res, req.query.profile))
  );

  router.post(
    '/master-csv/:kind/export',
    asyncHandler((req, res) =>
      sendExport(req, res, req.body?.profile, readExportIds(req.body?.ids))
    )
  );

  router.post(
    '/master-csv/:kind/preview',
    asyncHandler(async (req, res) => {
      const kind = requireKind(req.params.kind as string);
      const csv = readCsvBody(req.body);
      // 下見は 1 文も書かないのでトランザクションを張らない。
      // 検証エラーは 400 ではなく 200 の本体で返す（400 は封筒レベルの失敗だけ）
      const plan = await kind.plan(db, csv);
      const baseline = await computeBaseline(kind, db, plan.touchedIds);
      res.json(toDto(plan, baseline, null));
    })
  );

  router.post(
    '/master-csv/:kind/import',
    asyncHandler(async (req, res) => {
      const kind = requireKind(req.params.kind as string);
      const expected = req.header(BASELINE_HEADER);
      if (!expected) {
        throw new HttpError(400, '先に下見をしてください');
      }
      const csv = readCsvBody(req.body);

      // ① 先に検証する。エラーで止まるのにバックアップだけ溜まるのを防ぐ
      const preflight = await kind.plan(db, csv);
      if (preflight.errors.length > 0) {
        res.status(400).json(toDto(preflight, expected, null));
        return;
      }
      // 指紋も tx の外で先に見る。**正しさのためではなく、409 で止まるときに
      // バックアップだけ残さないため**（本当の関門は tx の中の同じ照合）
      if ((await computeBaseline(kind, db, preflight.touchedIds)) !== expected) {
        throw new HttpError(409, CONFLICT_MESSAGE);
      }

      // ② VACUUM INTO はトランザクションの中では実行できないので tx を開く前に取る。
      //    失敗したら取り込みを中止する（「取る」と言って取れないまま書くのが最悪）
      let backupFile: string | null = null;
      if (req.query.backup !== '0') {
        try {
          backupFile = await createImportBackup(db, dataDir);
        } catch (e) {
          logger.error('master-csv', 'Backup before import failed', e);
          throw new HttpError(500, 'バックアップに失敗したため取り込みを中止しました');
        }
      }

      // ③ tx の中でもう一度 plan を通す。下見と同じ関数なので結果がずれない
      const applied = await db.$transaction(
        async (tx) => {
          const plan = await kind.plan(tx, csv);
          if (plan.errors.length > 0) {
            throw new HttpError(409, CONFLICT_MESSAGE);
          }
          const actual = await computeBaseline(kind, tx, plan.touchedIds);
          if (actual !== expected) {
            throw new HttpError(409, CONFLICT_MESSAGE);
          }
          await plan.commit(tx);
          return plan;
        },
        { timeout: 120_000, maxWait: 15_000 }
      );

      // 後片付けは tx の外。重い無効化を tx に含めない（remap.ts と同じ理由）
      invalidateStatsCache('library');
      if (backupFile) await pruneBackupDir(dataDir);
      logger.info('master-csv', 'Applied a master CSV import', {
        kind: kind.id,
        userId: req.user?.id,
        username: req.user?.username,
        ...applied.summary,
        skipped: applied.skipped.length,
        backupFile
      });
      res.json(toDto(applied, expected, backupFile));
    })
  );

  return router;
}
