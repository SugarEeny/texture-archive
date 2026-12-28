import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import { Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { parseCollectedId, pendingFileSetActivity } from './collectedDto';
import type { CollectedFileKind } from '../../helpers/inbox/files/collectedFilesSchema';
import { groupSetsByKind } from '../../helpers/inbox/files/representativeSet';
import { fileSetDir, storedFilePrefix } from '../../helpers/inbox/files/fileSetPaths';
import { allPositions, computeRemaining } from '../../helpers/inbox/files/fileSetDisk';
import { activeUploadsOf } from '../../helpers/inbox/files/uploadActivity';
import { parseNames } from '../../helpers/inbox/files/originalNames';
import { TUSD_UPLOAD_DIR_NAME } from '../../helpers/tusInfo';
import type {
  CollectedCompleteFileSetDetail,
  CollectedFileSetGroupDetail,
  CollectedPendingFileSetDetail
} from '../../helpers/inbox/collectedDtoTypes';

/**
 * `GET /inbox/collected/:id/files` — 束（`CollectedFileSet`）の詳細。一覧・単品の要約
 * `fileSets` をディスクまで読んで膨らませたもの。詳細画面だけが叩く想定なので、
 * 一覧・単品の DTO には出さない。
 *
 * 認可はルータ先頭の requireAdmin（`index.ts`）に乗る。
 */

export type FileSetRow = Prisma.CollectedFileSetGetPayload<Record<string, never>>;

/** 宣言（manifest）1件分。`declareFileSet.ts` の buildManifest と対になる形 */
interface ManifestItem {
  bytes: number;
  sha256: string;
  /** 元の作品での 1 始まりのページ番号。宣言に付いていた時だけある */
  page?: number;
}

type SetFile = CollectedCompleteFileSetDetail['files'][number];

/**
 * 束ディレクトリの中身から、届いている位置のファイル名・サイズと、欠けている位置を1回の readdir で作る。
 * 宣言に元のページ番号（`page`）があれば、その位置のファイルにも載せる
 */
async function listSetFiles(
  dir: string,
  manifest: ManifestItem[],
  fileCount: number,
  originalNames: (string | null)[]
): Promise<{ files: SetFile[]; missing: number[] }> {
  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch (err) {
    // ディレクトリが無い（束の作成直後に readdir が競合した等）＝全て欠けている扱い
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { files: [], missing: allPositions(fileCount) };
    }
    throw err;
  }
  const files: SetFile[] = [];
  const missing: number[] = [];
  for (let index = 0; index < fileCount; index++) {
    const name = names.find((n) => n.startsWith(storedFilePrefix(index)));
    if (name === undefined) {
      missing.push(index);
      continue;
    }
    const stat = await fs.promises.stat(path.join(dir, name));
    const page = manifest[index]?.page;
    const originalName = originalNames[index] ?? undefined;
    files.push({
      index,
      name,
      bytes: stat.size,
      ...(page === undefined ? {} : { page }),
      ...(originalName === undefined ? {} : { originalName })
    });
  }
  return { files, missing };
}

/**
 * 完了済み束の詳細。**取り込み済み（importedAt あり）は実体を消してあるのでディスクを読まない**
 * （files / missing は空のまま返す）。`completedAt` は 'complete' への遷移時に必ず書かれるが、
 * 万一欠けていても createdAt へ倒す（collectedDto.ts の summarizeFileSets と同じ方針）
 */
async function buildCompleteDetail(
  dataDir: string,
  set: FileSetRow
): Promise<CollectedCompleteFileSetDetail> {
  const imported =
    set.importedAt === null
      ? null
      : { contentId: set.importedContentId, at: set.importedAt.toISOString() };
  const { files, missing } =
    set.importedAt !== null
      ? { files: [], missing: [] }
      : await listSetFiles(
          fileSetDir(dataDir, set.id),
          JSON.parse(set.manifest) as ManifestItem[],
          set.fileCount,
          parseNames(set.names)
        );
  return {
    setId: set.id,
    kind: set.kind as CollectedFileKind,
    fileCount: set.fileCount,
    totalBytes: Number(set.totalBytes),
    completedAt: (set.completedAt ?? set.createdAt).toISOString(),
    imported,
    files,
    missing
  };
}

/**
 * 揃った位置の宣言バイト数の合計 + 通信中のアップロードの tusd 一時ファイルの現在サイズ
 * （まだ揃っていない位置のみ。揃った位置は既に束のディレクトリへ移っており tusd 側には無い）。
 * `totalBytes` で頭打ちする（宣言と実サイズがずれていても進捗バーが 100% を超えないように）
 */
async function computeReceivedBytes(
  dataDir: string,
  set: FileSetRow,
  remaining: number[]
): Promise<number> {
  const manifest = JSON.parse(set.manifest) as ManifestItem[];
  const remainingSet = new Set(remaining);

  let total = 0;
  for (let index = 0; index < set.fileCount; index++) {
    if (!remainingSet.has(index)) total += manifest[index]?.bytes ?? 0;
  }

  const uploadingTusdSizes = await Promise.all(
    activeUploadsOf(set.id)
      .filter((u) => remainingSet.has(u.index))
      .map((u) =>
        fs.promises.stat(path.join(dataDir, TUSD_UPLOAD_DIR_NAME, u.uploadId)).then(
          (stat) => stat.size,
          /* 一時ファイルがまだ無い等 */ () => 0
        )
      )
  );
  total += uploadingTusdSizes.reduce((sum, bytes) => sum + bytes, 0);

  return Math.min(total, Number(set.totalBytes));
}

/** 受信途中の束の詳細。`received` は「揃った数」で、進捗バーが直接使える形にしてある */
async function buildPendingDetail(
  dataDir: string,
  set: FileSetRow
): Promise<CollectedPendingFileSetDetail> {
  const remaining = await computeRemaining(fileSetDir(dataDir, set.id), set.fileCount);
  const receivedBytes = await computeReceivedBytes(dataDir, set, remaining);
  return {
    setId: set.id,
    kind: set.kind as CollectedFileKind,
    fileCount: set.fileCount,
    totalBytes: Number(set.totalBytes),
    createdAt: set.createdAt.toISOString(),
    received: set.fileCount - remaining.length,
    receivedBytes,
    ...pendingFileSetActivity(set.id, set.createdAt)
  };
}

export function registerCollectedFilesDetailRoute(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.get(
    '/inbox/collected/:id/files',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      if (id === null) throw new HttpError(404, '採録が見つかりません');
      const collected = await db.collectedMetadata.findUnique({
        where: { id },
        select: { id: true }
      });
      if (!collected) throw new HttpError(404, '採録が見つかりません');

      const sets = await db.collectedFileSet.findMany({ where: { collectedId: id } });
      // kind ごとの群を並列に読む（互いに独立）
      const groups: CollectedFileSetGroupDetail[] = await Promise.all(
        groupSetsByKind(sets).map(async (group) => {
          const [complete, pending] = await Promise.all([
            group.complete === null ? null : buildCompleteDetail(dataDir, group.complete),
            group.pending === null ? null : buildPendingDetail(dataDir, group.pending)
          ]);
          return { kind: group.kind, complete, pending };
        })
      );

      res.json({ groups });
    })
  );
}
