import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import { isPdfBackedContent } from '../viewerPaging';
import { logger } from '../logger';
import { buildDiffGroups } from './buildDiffGroups';
import { comparePagePair, isDiffPair } from './comparePagePair';
import { DIFF_MAX_PAGES } from './diffGroupConstants';
import { loadFamilyPages } from './loadFamilyPages';
import { loadPageBuffers, type PageDecoder } from './loadPageBuffers';
import { collectDiffPairCandidates } from './pairCandidates';
import { persistDiffGroups } from './persistDiffGroups';
import { resolveFamily, type DiffFamily } from './resolveFamily';
import type { DiffGroup, FamilyPage } from './types';

/**
 * 家族（本体 + バリアント）ぶんの差分ページグループを候補ページだけ読んで計算する束ね役。
 * ここは保存しない — 書き込みは `persistDiffGroups` に一本化されている
 * （`computeAndPersistDiffGroups` がその後段として呼ぶ）。
 */
export interface ComputeDiffGroupsResult {
  groups: DiffGroup[];
  /** 家族のページ数が DIFF_MAX_PAGES を超えた、または候補ペアが DIFF_MAX_CANDIDATE_PAIRS で切れた */
  truncated: boolean;
  pageCount: number;
  eligiblePages: number;
  candidatePairs: number;
  decodedPages: number;
  comparedPairs: number;
}

export interface ComputeDiffGroupsDeps {
  decodePage?: PageDecoder;
}

const EMPTY_RESULT = (
  pageCount: number,
  truncated: boolean,
  eligiblePages = 0
): ComputeDiffGroupsResult => ({
  groups: [],
  truncated,
  pageCount,
  eligiblePages,
  candidatePairs: 0,
  decodedPages: 0,
  comparedPairs: 0
});

/** 家族全体の差分グループを計算する（保存しない） */
export async function computeFamilyDiffGroups(
  db: PrismaClient,
  dataDir: string,
  family: DiffFamily,
  deps: ComputeDiffGroupsDeps = {}
): Promise<ComputeDiffGroupsResult> {
  const allPages = await loadFamilyPages(db, family);
  const pageCount = allPages.length;

  // 後段が N² で効くため、家族が大きすぎる場合は計算自体をしない。
  // 0 グループとして保存されるが truncated が立つので「差分無し」と「未計算」を区別できる
  if (pageCount > DIFF_MAX_PAGES) {
    logger.warn('diffGroups', 'Content family has too many pages, diff computation skipped', {
      rootId: family.rootId,
      pageCount,
      max: DIFF_MAX_PAGES
    });
    return EMPTY_RESULT(pageCount, true);
  }

  // PDF-backed のメンバーは前段に載せない。pdfimages 経由で ImageMeta にハッシュはあるが
  // ページ画像を `readCbzPage` では読めず、候補にしても比較できないまま warn が並ぶだけ
  const { containerPathOf, pdfBackedContentIds } = await buildContainerPathOf(db, dataDir, family);
  const pages = allPages.filter((p) => !pdfBackedContentIds.has(p.contentId));

  const candidates = collectDiffPairCandidates(pages);
  if (candidates.pairs.length === 0) {
    return EMPTY_RESULT(pageCount, candidates.truncated, candidates.eligible);
  }

  const indices = new Set<number>();
  for (const pair of candidates.pairs) {
    indices.add(pair.a);
    indices.add(pair.b);
  }

  const buffers = await loadPageBuffers(pages, indices, family, {
    decodePage: deps.decodePage,
    containerPathOf
  });

  const { diffPairs, comparedPairs } = compareCandidates(pages, candidates.pairs, buffers);
  const groups = buildDiffGroups(pages, diffPairs);

  return {
    groups,
    truncated: candidates.truncated,
    pageCount,
    eligiblePages: candidates.eligible,
    candidatePairs: candidates.pairs.length,
    decodedPages: buffers.size,
    comparedPairs
  };
}

/**
 * resolveFamily → 計算 → persistDiffGroups('computed')。
 * 作品単位の再計算・finalize・一括走査の共通の入口。
 * 作品が無い / 家族が解決できなければ null（何も保存しない）。
 */
export async function computeAndPersistDiffGroups(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  deps: ComputeDiffGroupsDeps = {}
): Promise<ComputeDiffGroupsResult | null> {
  const family = await resolveFamily(db, contentId);
  if (!family) return null;

  const result = await computeFamilyDiffGroups(db, dataDir, family, deps);
  await persistDiffGroups(db, family.rootId, result.groups, 'computed');
  return result;
}

/**
 * 候補ペアを距離の昇順に回し、比較の重複を union-find で早期に省く。
 * 推移的に同じグループになると分かっているペア（find(a) === find(b)）は比較しない
 * — 大きな塊ほど効く。どちらかの raw が無ければ（デコード失敗）比較せず飛ばす。
 */
function compareCandidates(
  pages: readonly FamilyPage[],
  candidatePairs: readonly { a: number; b: number; distance: number }[],
  buffers: ReadonlyMap<number, Uint8Array>
): { diffPairs: { a: number; b: number }[]; comparedPairs: number } {
  const sorted = [...candidatePairs].sort((x, y) => x.distance - y.distance);
  const { find, union } = createUnionFind(pages.length);

  const diffPairs: { a: number; b: number }[] = [];
  let comparedPairs = 0;

  for (const pair of sorted) {
    if (find(pair.a) === find(pair.b)) continue;
    const rawA = buffers.get(pair.a);
    const rawB = buffers.get(pair.b);
    if (!rawA || !rawB) continue;

    comparedPairs++;
    if (isDiffPair(comparePagePair(rawA, rawB))) {
      union(pair.a, pair.b);
      diffPairs.push({ a: pair.a, b: pair.b });
    }
  }

  return { diffPairs, comparedPairs };
}

/** 経路圧縮つきの単純な union-find。`buildDiffGroups` 側の実装と同形だが、
 * ここでは最終グループを作らず「比較を省いてよいか」の判定だけに使う */
function createUnionFind(size: number): {
  find: (x: number) => number;
  union: (a: number, b: number) => void;
} {
  const parent = Array.from({ length: size }, (_, i) => i);
  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    let cur = x;
    while (parent[cur] !== root) {
      const next = parent[cur];
      parent[cur] = root;
      cur = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  return { find, union };
}

/**
 * 家族ぶんの ContentFile を 1 クエリで読み、ページ → コンテナ絶対パスの関数と、
 * PDF-backed（fileIndex 0 が .pdf）なメンバーの集合を作る。
 * `member.path` が無い、または該当 fileIndex の ContentFile.fileName が無ければ null。
 */
async function buildContainerPathOf(
  db: PrismaClient,
  dataDir: string,
  family: DiffFamily
): Promise<{
  containerPathOf: (page: FamilyPage) => string | null;
  pdfBackedContentIds: ReadonlySet<number>;
}> {
  const memberIds = family.members.map((m) => m.contentId);
  const files = await db.contentFile.findMany({
    where: { contentId: { in: memberIds } },
    select: { contentId: true, fileIndex: true, fileName: true, length: true },
    orderBy: { fileIndex: 'asc' }
  });

  const fileNameByKey = new Map<string, string>();
  const filesByContentId = new Map<number, typeof files>();
  for (const f of files) {
    if (f.fileName) fileNameByKey.set(`${f.contentId}:${f.fileIndex}`, f.fileName);
    const bucket = filesByContentId.get(f.contentId);
    if (bucket) bucket.push(f);
    else filesByContentId.set(f.contentId, [f]);
  }
  const memberByContentId = new Map(family.members.map((m) => [m.contentId, m]));

  const pdfBackedContentIds = new Set<number>();
  for (const m of family.members) {
    const contentFiles = filesByContentId.get(m.contentId) ?? [];
    if (isPdfBackedContent({ contentTypeId: m.contentTypeId, path: m.path, contentFiles })) {
      pdfBackedContentIds.add(m.contentId);
    }
  }

  const containerPathOf = (page: FamilyPage): string | null => {
    const member = memberByContentId.get(page.contentId);
    if (!member || member.path == null) return null;
    const fileName = fileNameByKey.get(`${page.contentId}:${page.fileIndex}`);
    if (!fileName) return null;
    return path.join(toAbsoluteContentPath(dataDir, member.path), fileName);
  };
  return { containerPathOf, pdfBackedContentIds };
}
