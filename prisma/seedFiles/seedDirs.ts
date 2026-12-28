/**
 * seed が作った作品フォルダの目印（.ta-seed.json）と、安全な片付け。
 *
 * data/contents にはユーザー本人のファイルが大量にあるので、全体を走査せず
 * 作品フォルダの深さだけを readdir する。今の置き方は `contents/<id>`（名前が数字。中へは潜らない）。
 * 古い置き方 `contents/<種別>/<owner>/<id>` と `contents/other/<id>` も、残った seed を片付けるために探す。
 * 目印が正しく、シンボリックリンクでないものだけ消す。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../../server/helpers/logger';

const MOD = 'seedDirs';
export const SEED_MARKER_FILE = '.ta-seed.json';
const GENERATOR = 'ta-seed-files';

export interface SeedMarker {
  generator: typeof GENERATOR;
  version: number;
  contentId: number;
}

export interface SeedDir {
  dir: string;
  contentId: number;
}

export async function writeSeedMarker(
  dir: string,
  contentId: number,
  version: number
): Promise<void> {
  const marker: SeedMarker = { generator: GENERATOR, version, contentId };
  await fs.writeFile(path.join(dir, SEED_MARKER_FILE), JSON.stringify(marker));
}

/** 目印を読む。無い・壊れている・形が違うときは null */
export async function readSeedMarker(dir: string): Promise<SeedMarker | null> {
  try {
    const file = path.join(dir, SEED_MARKER_FILE);
    if ((await fs.lstat(file)).isSymbolicLink()) return null;
    const json: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!json || typeof json !== 'object') return null;
    const m = json as Record<string, unknown>;
    if (m.generator !== GENERATOR) return null;
    if (typeof m.version !== 'number' || !Number.isInteger(m.contentId)) return null;
    return { generator: GENERATOR, version: m.version, contentId: m.contentId as number };
  } catch {
    return null;
  }
}

/** シンボリックリンクでないサブディレクトリ名だけ返す。読めなければ空 */
async function childDirs(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
}

/** 今の置き方の作品フォルダ名（作品 id）。古い置き方の最上位（purchase / other など）は数字でない */
const CONTENT_ID_DIR = /^\d+$/;

/** id を置く深さのディレクトリ候補（シンボリックリンクは含めない） */
async function candidateDirs(contentsDir: string): Promise<string[]> {
  const result: string[] = [];
  for (const typeDir of await childDirs(contentsDir)) {
    if (CONTENT_ID_DIR.test(path.basename(typeDir))) {
      result.push(typeDir);
      continue;
    }
    if (path.basename(typeDir) === 'other') {
      result.push(...(await childDirs(typeDir)));
      continue;
    }
    for (const ownerDir of await childDirs(typeDir)) {
      result.push(...(await childDirs(ownerDir)));
    }
  }
  return result;
}

/** 目印が正しく、ディレクトリ名と contentId が一致するものを列挙する */
export async function listSeedDirs(dataDir: string): Promise<SeedDir[]> {
  const found: SeedDir[] = [];
  for (const dir of await candidateDirs(path.join(dataDir, 'contents'))) {
    const marker = await readSeedMarker(dir);
    if (marker && String(marker.contentId) === path.basename(dir)) {
      found.push({ dir, contentId: marker.contentId });
    }
  }
  return found;
}

/**
 * 古い置き方で消した作品フォルダの、空になった親（持ち主・種類）を contents の手前まで消す。
 * rmdir は空でなければ失敗するので、利用者のファイルがある親は残る
 */
async function removeEmptyParents(dir: string, realContents: string): Promise<void> {
  let current = dir;
  while (current.startsWith(realContents + path.sep)) {
    try {
      await fs.rmdir(current);
    } catch {
      return;
    }
    current = path.dirname(current);
  }
}

/** 目印付きの作品フォルダを消し、消した contentId を返す（clearPageCache は呼び出し側） */
export async function removeSeedDirs(dataDir: string): Promise<number[]> {
  const contentsDir = path.join(dataDir, 'contents');
  let realContents: string;
  try {
    realContents = await fs.realpath(contentsDir);
  } catch {
    return [];
  }
  const removed: number[] = [];
  for (const { dir, contentId } of await listSeedDirs(dataDir)) {
    try {
      if ((await fs.lstat(dir)).isSymbolicLink()) continue;
      const real = await fs.realpath(dir);
      if (!real.startsWith(realContents + path.sep)) continue;
      await fs.rm(real, { recursive: true, force: true });
      removed.push(contentId);
      await removeEmptyParents(path.dirname(real), realContents);
    } catch (error) {
      logger.warn(MOD, '作品フォルダを消せませんでした', { dir, error: String(error) });
    }
  }
  return removed;
}

/** 置き先が未作成か目印付きなら true。目印の無い既存ディレクトリ（ユーザーのもの）は false */
export async function canWriteContentDir(absDir: string): Promise<boolean> {
  let stat;
  try {
    stat = await fs.lstat(absDir);
  } catch {
    return true;
  }
  if (!stat.isDirectory()) return false;
  const marker = await readSeedMarker(absDir);
  return marker !== null;
}
