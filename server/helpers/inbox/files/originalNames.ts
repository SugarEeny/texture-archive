// 採録の束の元のファイル名（`CollectedFileSet.names`）を、取り込んだ作品の ContentFile の
// `originalName` へ写す。音声・動画・その他の束だけが名前を持つ（画像・本文は null）。
//
// **対応は位置でなく保存名の接頭辞で取る**: 音声は取り込みで埋め込みタグのトラック番号順に
// 並び替わるので、ContentFile の fileIndex は束の位置と一致しない。保存名（`0001.mp3`）は
// 束の n 番目のまま `ContentFile.fileName` に残るので、その接頭辞（`storedFilePrefix`）で引く
// （`contentArticle/resolveCollectedRef.ts` と同じ事情）。

import type { PrismaClient } from '../../prismaClient';
import { MAX_FILES_PER_SET, storedFilePrefix } from './fileSetPaths';

/** `names` 列（宣言の `name` を位置ごとに並べた JSON 配列。無い要素は null）を読む。壊れていれば無いものとして扱う */
export function parseNames(raw: string | null): (string | null)[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((v) => (typeof v === 'string' ? v : null)) : [];
  } catch {
    return [];
  }
}

export interface OriginalNameMatch {
  fileIndex: number;
  originalName: string;
}

/**
 * `names[i]` を、保存名が `storedFilePrefix(i)` で始まる行へ対応させる純関数。
 * null の名前は飛ばす。接頭辞の合わない行（手で足したファイル・fileName が null）は無視し、
 * 対応する行の無い名前は捨てる。names が上限（`MAX_FILES_PER_SET`）を超えて長くても投げない
 */
export function matchOriginalNames(
  names: readonly (string | null)[],
  files: readonly { fileIndex: number; fileName: string | null }[]
): OriginalNameMatch[] {
  const matches: OriginalNameMatch[] = [];
  const limit = Math.min(names.length, MAX_FILES_PER_SET);
  for (let i = 0; i < limit; i++) {
    const name = names[i];
    if (name === null) continue;
    const prefix = storedFilePrefix(i);
    const file = files.find((f) => f.fileName?.startsWith(prefix));
    if (file) matches.push({ fileIndex: file.fileIndex, originalName: name });
  }
  return matches;
}

/**
 * 束の `names` を読み、取り込み先の作品の ContentFile の `originalName` を更新する。
 * 名前の無い束（画像・本文など）は何も書かない。失敗は呼び出し側が warn にとどめる
 */
export async function applyCollectedOriginalNames(
  db: PrismaClient,
  setId: number,
  contentId: number
): Promise<void> {
  const set = await db.collectedFileSet.findUnique({
    where: { id: setId },
    select: { names: true }
  });
  const names = parseNames(set?.names ?? null);
  if (!names.some((n) => n !== null)) return;

  const files = await db.contentFile.findMany({
    where: { contentId },
    select: { fileIndex: true, fileName: true }
  });
  await Promise.all(
    matchOriginalNames(names, files).map((m) =>
      db.contentFile.update({
        where: { contentId_fileIndex: { contentId, fileIndex: m.fileIndex } },
        data: { originalName: m.originalName }
      })
    )
  );
}
