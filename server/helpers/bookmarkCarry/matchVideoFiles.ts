import path from 'path';
import { VIDEO_DURATION_TOLERANCE } from '../duplicates/duplicateConstants';
import { isDegenerateImageHash } from '../duplicates/fingerprintQuality';
import { defaultFrameExtract, type FrameExtractor } from '../fingerprint/videoFingerprint';
import { computeDHash64 } from '../perceptualHash';
import type { PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import type { BookmarkCarryReason } from './bookmarkCarryTypes';
import {
  bookmarkKey,
  hashMatchesFor,
  unitKey,
  type CarryInput,
  type CarryUnit,
  type NamePlan
} from './planBookmarkCarry';
import type { BookmarkCarrySnapshot } from './snapshotBookmarkCarry';
import { judgeVideoMatch, scaledPosition, type VideoPoint } from './videoHashMatch';

export interface VideoOldFile {
  unit: CarryUnit;
  length: number;
  points: readonly VideoPoint[];
}

export interface VideoNewFile {
  unit: CarryUnit;
  absPath: string;
  length: number;
}

const withinTolerance = (a: number, b: number) =>
  a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) <= VIDEO_DURATION_TOLERANCE;

async function frameHash(extract: FrameExtractor, absPath: string, ms: number) {
  try {
    const h = await computeDHash64(await extract(absPath, ms));
    return isDegenerateImageHash(h).degenerate ? null : h;
  } catch {
    return null;
  }
}

/**
 * 名前で当たらなかった旧の動画ファイルを、フレームの指紋で新しいファイルへ当てる（旧キー → 新しい単位）。
 * 候補は尺の差が許容内の新ファイルだけ。旧 1 つに新 1 つ（複数当たれば不成立）。
 * 新 1 つを複数の旧が取り合った場合も、どちらも不成立にする
 */
export async function matchVideoFiles(
  oldFiles: readonly VideoOldFile[],
  newFiles: readonly VideoNewFile[],
  extract: FrameExtractor = defaultFrameExtract
): Promise<Map<string, CarryUnit>> {
  const hits: { key: string; next: VideoNewFile }[] = [];
  for (const old of oldFiles) {
    const key = unitKey('file', old.unit);
    if (key === null || old.points.length === 0) continue;
    const found: VideoNewFile[] = [];
    for (const next of newFiles) {
      if (!withinTolerance(old.length, next.length)) continue;
      const hashes = await Promise.all(
        old.points.map((p) =>
          frameHash(extract, next.absPath, scaledPosition(p.posMs, old.length, next.length))
        )
      );
      if (judgeVideoMatch(old.points, hashes, old.length, next.length)) found.push(next);
    }
    if (found.length === 1) hits.push({ key, next: found[0] });
  }
  const claims = new Map<VideoNewFile, number>();
  for (const h of hits) claims.set(h.next, (claims.get(h.next) ?? 0) + 1);
  const result = new Map<string, CarryUnit>();
  for (const h of hits) if (claims.get(h.next) === 1) result.set(h.key, h.next.unit);
  return result;
}

/**
 * file モードの付け替えで、名前で当たらなかった動画のブックマークをフレームの指紋で引き直す。
 * 動画の作品でなく、旧の指紋も無い（設定が OFF など）ときは何も読まない
 */
export async function videoHashMatchesFor(params: {
  db: PrismaClient;
  contentId: number;
  dataDir: string;
  input: CarryInput;
  byName: NamePlan;
  snapshot: BookmarkCarrySnapshot;
  extract?: FrameExtractor;
}): Promise<{ hashMatches: Map<number, CarryUnit>; reasons: Map<number, BookmarkCarryReason> }> {
  const { db, contentId, dataDir, input, byName, snapshot, extract } = params;
  const none = { hashMatches: new Map<number, CarryUnit>(), reasons: new Map() };
  if (byName.unmatched.length === 0) return none;
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: { contentTypeId: true, path: true }
  });
  if (content?.contentTypeId !== 'video') return none;
  // 指紋が 1 つも無い動画は照合できない。理由は確認モーダル（classifyPreview）と同じ no_hash にする
  if (snapshot.videoPoints.length === 0) {
    return hashMatchesFor(input, byName, new Map(), () => false);
  }
  if (content.path == null) return none;

  const pointsByName = new Map<string, { length: number; points: VideoPoint[] }>();
  for (const p of snapshot.videoPoints) {
    const entry = pointsByName.get(p.fileName) ?? { length: p.length, points: [] };
    entry.points.push({ posMs: p.posMs, hash: p.hash });
    pointsByName.set(p.fileName, entry);
  }
  const wanted = new Set(byName.unmatched.map((b) => bookmarkKey(input, b)));
  const oldFiles: VideoOldFile[] = [];
  for (const unit of input.oldUnits) {
    const entry = unit.filePath ? pointsByName.get(unit.filePath) : undefined;
    if (entry && wanted.has(unitKey('file', unit))) oldFiles.push({ unit, ...entry });
  }
  const lengths = new Map(
    (
      await db.contentFile.findMany({
        where: { contentId },
        select: { fileIndex: true, length: true }
      })
    ).map((f) => [f.fileIndex, f.length ?? 0])
  );
  const base = toAbsoluteContentPath(dataDir, content.path);
  const newFiles: VideoNewFile[] = byName.unclaimedNewUnits.flatMap((unit) =>
    unit.filePath
      ? [
          {
            unit,
            absPath: path.join(base, unit.filePath),
            length: lengths.get(unit.fileIndex) ?? 0
          }
        ]
      : []
  );
  const matches = await matchVideoFiles(oldFiles, newFiles, extract);
  return hashMatchesFor(
    input,
    byName,
    matches,
    (old) => !!old.filePath && pointsByName.has(old.filePath)
  );
}
