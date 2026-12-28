import * as fs from 'fs';
import * as path from 'path';
import type { PrismaClient } from '../../prismaClient';
import { TUSD_UPLOAD_DIR_NAME } from '../../tusInfo';
import { INBOX_FILES_DIR, fileSetDir } from '../../inbox/files/fileSetPaths';
import { removeFileSetDir } from '../../inbox/files/fileSetDisk';
import { INBOX_THUMBNAIL_ORPHAN_GRACE_MS } from './inboxThumbnailOrphans';
import { measureTree, ScanSemaphore, SCAN_CONCURRENCY, withSem } from './walk';

/**
 * 採録の実体ファイル（束 = `CollectedFileSet` + `data/.inbox/files/<id>/`）まわりの残骸。
 *
 * 3 種類ある残骸を1つの「下見」「実行」関数にまとめる（`/storage/cleanup-targets` の他の
 * カテゴリは list（下見）だけを持ち、削除の実処理はルータ側にある。ここは実行までヘルパー側
 * に持たせる — ルート配線（B2）がまだ無いため、この段では単体で完結させておく必要がある）。
 *
 * 1. **24時間以上 pending のまま放置された束** — 拡張がページを閉じた／回線が切れたまま
 *    戻ってこなかった投函。行とディレクトリの両方を消す。
 * 2. **行の無い束ディレクトリ** — 束の行を消してもディレクトリの rm に失敗すると残る
 *    （`removeFileSetDir` は best-effort で例外を投げない）。5分の猶予は「束を作った直後、
 *    DB 行のコミットとディレクトリ作成の間」を消さないため（`inboxThumbnailOrphans.ts` と同じ理由）。
 * 3. **tusd に残った採録用アップロード** — 受け入れ（`acceptCollectedFile`）や束の入れ替えが
 *    フックの途中で失敗すると `.tusd_uploads/<id>` と `.info` が残りうる。
 *
 * **完了済み（complete）の束は対象外** — 束が complete ということは実体は既に束ディレクトリへ
 * 収まっている（tusd 側にコピーは残らない）ので、ここで消す対象にはそもそもならない。
 * また束そのもの（complete の行とディレクトリ）は、拡張が取り込みへ進める前提のデータであり、
 * 一度消すとページを再度開いて取り直せる保証が無い。「消しても作り直せるもの」という
 * 掃除の前提から外れるため、ここでは意図的に対象にしない（人が判断して消す）。
 *
 * **取り込み済み（`importedAt` あり）の行との関係（C7）**: finalize 成功時に束のディレクトリは
 * `removeFileSetDir` で消えるが、**行は残す**（取り込み印。再投函で同じ束を作り直させないため）。
 * この後始末は best-effort なので、まれにディレクトリの rm だけ失敗して残ることがある —
 * その場合でも「種別2: 行の無い束ディレクトリ」は行の有無だけで判定しており、取り込み済みでも
 * 行が残っていれば「行の無い」扱いにはならず対象外のまま（`listOrphanFileSetDirs` 参照）。
 * 取り込み済みで実体だけ残った孤児は、この掃除の対象になっていない（新しい種別は今回足さない）。
 */

/** pending のまま・tusd の `.info` が古いままとみなす経過時間 */
export const INBOX_FILE_STALE_MS = 24 * 60 * 60_000;

/**
 * 受信途中の束が「放置」（この掃除の対象）とみなせるか。**境界は「以上」**（`>=`）。
 * 画面の一覧・単品の要約（`fileSets.pending.stale`）と詳細（`GET .../files`）が同じ規則を
 * 使うための唯一の場所 —— ここだけを直せば両方に効く（`routes/inbox/collectedDto.ts` の
 * `pendingFileSetActivity` から呼ばれる）
 */
export function isPendingFileSetStale(createdAt: Date, now: number = Date.now()): boolean {
  return now - createdAt.getTime() >= INBOX_FILE_STALE_MS;
}

export type InboxFileLeftoverKind = 'pending-expired' | 'orphan-dir' | 'orphan-tusd-upload';

export interface InboxFileLeftoverItem {
  kind: InboxFileLeftoverKind;
  /**
   * kind='pending-expired' は `CollectedFileSet.id`、'orphan-dir' は束ディレクトリ名
   * （数値文字列）、'orphan-tusd-upload' は tusd の Upload ID
   */
  id: string;
  bytes: number;
}

/** `.info` の `MetaData.inboxSetId` を正の整数へ。数値でなければ inbox 用と判定しない */
function toPositiveInt(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** 種別1: 24時間以上 pending のまま放置された束 */
async function listPendingExpiredSets(
  dataDir: string,
  db: PrismaClient,
  now: number
): Promise<InboxFileLeftoverItem[]> {
  const rows = await db.collectedFileSet.findMany({
    where: { state: 'pending', createdAt: { lt: new Date(now - INBOX_FILE_STALE_MS) } },
    select: { id: true }
  });
  if (rows.length === 0) return [];

  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  return Promise.all(
    rows.map(async (row) => ({
      kind: 'pending-expired' as const,
      id: String(row.id),
      bytes: await measureTree(fileSetDir(dataDir, row.id), sem)
    }))
  );
}

/** 種別2: 行の無い束ディレクトリ（数値名のみ対象・5分の猶予付き） */
async function listOrphanFileSetDirs(
  dataDir: string,
  db: PrismaClient,
  now: number
): Promise<InboxFileLeftoverItem[]> {
  const root = path.join(dataDir, INBOX_FILES_DIR);
  const entries = await fs.promises.readdir(root, { withFileTypes: true }).catch(() => null);
  if (!entries) return [];

  // 数値名でないエントリは触らない（想定外のものが紛れていても無視する）
  const numericDirs = entries.filter((e) => e.isDirectory() && /^\d+$/.test(e.name));
  if (numericDirs.length === 0) return [];

  const rows = await db.collectedFileSet.findMany({
    where: { id: { in: numericDirs.map((e) => Number(e.name)) } },
    select: { id: true }
  });
  const existing = new Set(rows.map((r) => r.id));

  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const judged = await Promise.all(
    numericDirs.map(async (entry): Promise<InboxFileLeftoverItem | null> => {
      if (existing.has(Number(entry.name))) return null;
      const abs = path.join(root, entry.name);
      const stats = await withSem(sem, () => fs.promises.stat(abs).catch(() => null));
      if (!stats) return null;
      if (now - stats.mtimeMs < INBOX_THUMBNAIL_ORPHAN_GRACE_MS) return null;
      return {
        kind: 'orphan-dir',
        id: entry.name,
        bytes: await measureTree(abs, sem)
      };
    })
  );
  return judged.filter((item): item is InboxFileLeftoverItem => item !== null);
}

/** 種別3: tusd に残った採録用アップロード（`inboxSetId` 付きの `.info` を持つもののみ対象） */
async function listOrphanTusdUploads(
  dataDir: string,
  db: PrismaClient,
  now: number
): Promise<InboxFileLeftoverItem[]> {
  const dir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  const names = await fs.promises.readdir(dir).catch(() => null);
  if (!names) return [];

  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const parsed = await Promise.all(
    names
      .filter((name) => name.endsWith('.info'))
      .map(async (infoName) => {
        const uploadId = infoName.slice(0, -'.info'.length);
        const infoPath = path.join(dir, infoName);
        const [raw, stats] = await Promise.all([
          withSem(sem, () => fs.promises.readFile(infoPath, 'utf-8').catch(() => null)),
          withSem(sem, () => fs.promises.stat(infoPath).catch(() => null))
        ]);
        if (raw === null || stats === null) return null;
        // 壊れた JSON は inbox 用と判定できないので触らない（try/catch は1件ごとに閉じる）
        let setId: number | null;
        try {
          setId = toPositiveInt(JSON.parse(raw)?.MetaData?.inboxSetId);
        } catch {
          return null;
        }
        // inboxSetId の無い（作品用の）アップロードには絶対に触らない
        if (setId === null) return null;
        return { uploadId, setId, infoMtimeMs: stats.mtimeMs, infoBytes: stats.size };
      })
  );
  const candidates = parsed.filter(
    (v): v is { uploadId: string; setId: number; infoMtimeMs: number; infoBytes: number } =>
      v !== null
  );
  if (candidates.length === 0) return [];

  const rows = await db.collectedFileSet.findMany({
    where: { id: { in: [...new Set(candidates.map((c) => c.setId))] } },
    select: { id: true, state: true }
  });
  const stateById = new Map(rows.map((r) => [r.id, r.state]));

  const judged = await Promise.all(
    candidates.map(async (c): Promise<InboxFileLeftoverItem | null> => {
      const stillPending = stateById.get(c.setId) === 'pending';
      const infoStale = now - c.infoMtimeMs >= INBOX_FILE_STALE_MS;
      // 束がまだ pending で、.info も十分に新しければ触らない（受信中の可能性がある）
      if (stillPending && !infoStale) return null;
      const bodyStats = await withSem(sem, () =>
        fs.promises.stat(path.join(dir, c.uploadId)).catch(() => null)
      );
      return {
        kind: 'orphan-tusd-upload',
        id: c.uploadId,
        bytes: (bodyStats?.size ?? 0) + c.infoBytes
      };
    })
  );
  return judged.filter((item): item is InboxFileLeftoverItem => item !== null);
}

/** 3種の残骸をまとめて下見する（件数・バイト数の表示用）。判定に必要な走査・DB 参照はここだけで完結する */
export async function listInboxFileLeftovers(
  dataDir: string,
  db: PrismaClient,
  now: number = Date.now()
): Promise<{ items: InboxFileLeftoverItem[]; bytes: number }> {
  const [pendingExpired, orphanDirs, orphanTusdUploads] = await Promise.all([
    listPendingExpiredSets(dataDir, db, now),
    listOrphanFileSetDirs(dataDir, db, now),
    listOrphanTusdUploads(dataDir, db, now)
  ]);
  const items = [...pendingExpired, ...orphanDirs, ...orphanTusdUploads];
  const bytes = items.reduce((sum, item) => sum + item.bytes, 0);
  return { items, bytes };
}

async function deleteLeftoverItem(
  dataDir: string,
  db: PrismaClient,
  item: InboxFileLeftoverItem
): Promise<void> {
  if (item.kind === 'pending-expired') {
    const setId = Number(item.id);
    // 判定し直した後でも、最後のファイルが届いて complete へ移ることがある。
    // state を条件に含め、消せた（まだ pending だった）ときだけディレクトリも消す
    const { count } = await db.collectedFileSet.deleteMany({
      where: { id: setId, state: 'pending' }
    });
    if (count > 0) await removeFileSetDir(dataDir, setId);
    return;
  }
  if (item.kind === 'orphan-dir') {
    await fs.promises.rm(path.join(dataDir, INBOX_FILES_DIR, item.id), {
      recursive: true,
      force: true
    });
    return;
  }
  const dir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  await Promise.all(
    [item.id, `${item.id}.info`].map((name) =>
      fs.promises.unlink(path.join(dir, name)).catch(() => undefined)
    )
  );
}

/**
 * 3種の残骸をまとめて削除する。
 *
 * **削除の直前にもう一度判定し直す**（`listInboxFileLeftovers` を呼び出し側の下見結果は
 * 使わず、ここで改めて取り直す）。下見から実行までの間に束が complete になった・
 * 新しいファイルが届いた等の変化を確実に反映するため（`inboxThumbnailOrphans` 系と同じ作法）。
 */
export async function cleanupInboxFileLeftovers(
  dataDir: string,
  db: PrismaClient,
  now: number = Date.now()
): Promise<{ deletedCount: number; deletedBytes: number }> {
  const { items } = await listInboxFileLeftovers(dataDir, db, now);

  let deletedBytes = 0;
  for (const item of items) {
    await deleteLeftoverItem(dataDir, db, item);
    deletedBytes += item.bytes;
  }
  return { deletedCount: items.length, deletedBytes };
}
