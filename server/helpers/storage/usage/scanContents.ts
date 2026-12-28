import * as fs from 'fs';
import * as path from 'path';
import { measureTree, ScanSemaphore, SCAN_CONCURRENCY, withSem } from './walk';

/** data 直下の作品本体ディレクトリ名 */
export const CONTENTS_DIR_NAME = 'contents';
/** 孤児一覧の上限。壊れた data でレスポンスが膨張しないための打ち切り */
export const ORPHAN_LIMIT = 200;

export interface OrphanEntry {
  /** data 相対パス */
  path: string;
  bytes: number;
}

export interface ContentsScanResult {
  bytesByContentId: Map<number, number>;
  orphans: OrphanEntry[];
  /** 打ち切られた分も含む孤児の合計 */
  orphanBytes: number;
  orphanTruncated: boolean;
  /** = ΣbytesByContentId + orphanBytes */
  total: number;
}

/**
 * data/contents を 1 パスで走査し、作品別バイト数・孤児・合計を同時に出す。
 * ディレクトリ命名規則には依存せず「DB が知っているパスか」だけで判定する
 * （owner セグメントも数値のため、名前が数値かどうかでは孤児を判定できない）。
 */
export async function scanContents(
  dataDir: string,
  pathToIds: Map<string, number[]>
): Promise<ContentsScanResult> {
  const ancestors = buildAncestors(pathToIds);
  const bytesByContentId = new Map<number, number>();
  const orphans: OrphanEntry[] = [];
  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  let orphanBytes = 0;
  let orphanTruncated = false;

  const addOrphan = (rel: string, bytes: number): void => {
    if (bytes <= 0) return;
    orphanBytes += bytes;
    if (orphans.length < ORPHAN_LIMIT) orphans.push({ path: rel, bytes });
    else orphanTruncated = true;
  };

  const visit = async (rel: string): Promise<void> => {
    const abs = path.join(dataDir, rel);
    const ids = pathToIds.get(rel);
    if (ids && ids.length > 0) {
      // 複数行が同じパスを共有し得る。最小 id にだけ計上して多重計上を防ぐ
      const owner = ids.reduce((a, b) => (b < a ? b : a));
      const bytes = await measureTree(abs, sem);
      bytesByContentId.set(owner, (bytesByContentId.get(owner) ?? 0) + bytes);
      return;
    }
    if (!ancestors.has(rel)) {
      // 子孫に既知 content が 1 つも無い ＝ 部分木まるごと孤児
      addOrphan(rel, await measureTree(abs, sem));
      return;
    }

    const entries = await withSem(sem, () =>
      fs.promises.readdir(abs, { withFileTypes: true }).catch(() => null)
    );
    if (!entries) return;

    const dirs: string[] = [];
    const files: string[] = [];
    for (const entry of entries) {
      if (entry.isDirectory()) dirs.push(entry.name);
      else if (entry.isFile()) files.push(entry.name);
    }

    // 既知 content を子孫に持つ階層に直接置かれたファイルは、どの作品にも属さない
    const fileSizes = await Promise.all(
      files.map((name) =>
        withSem(sem, () =>
          fs.promises
            .stat(path.join(abs, name))
            .then((s) => s.size)
            .catch(() => 0)
        )
      )
    );
    files.forEach((name, i) => addOrphan(`${rel}/${name}`, fileSizes[i]));

    await Promise.all(dirs.map((name) => visit(`${rel}/${name}`)));
  };

  await visit(CONTENTS_DIR_NAME);

  let total = orphanBytes;
  for (const bytes of bytesByContentId.values()) total += bytes;
  return { bytesByContentId, orphans, orphanBytes, orphanTruncated, total };
}

/** pathToIds のキーの祖先ディレクトリ集合（キー自体は含めない） */
function buildAncestors(pathToIds: Map<string, number[]>): Set<string> {
  const set = new Set<string>();
  for (const key of pathToIds.keys()) {
    const parts = key.split('/');
    for (let i = 1; i < parts.length; i++) set.add(parts.slice(0, i).join('/'));
  }
  return set;
}
