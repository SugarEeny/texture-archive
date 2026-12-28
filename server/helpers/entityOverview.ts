// クリエイター / パブリッシャー / シリーズの一覧・候補サジェスト用の集約ロジック（純粋関数）。
// N+1 を避けるため呼び出し側で1回 findMany した Content 配列を Map に集約する
// （server/helpers/remapByLayout.ts の createLayoutMatcher が前例）。

import { resolveContentCreatorIds } from './contentCreators';

export interface CreatorAssignmentRef {
  creatorId: number;
  creatorTypeId: string;
}

export interface OverviewContent {
  id: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
  creatorAssignments: CreatorAssignmentRef[];
  subscriptionAuthorId: number | null;
  socialMediaAuthorId: number | null;
  /** 作者から買った購入作品の作者。省略は null と同じ */
  purchaseAuthorId?: number | null;
}

export interface PublisherOverviewContent {
  id: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
  publisherId: number | null;
}

export interface SeriesOverviewContent {
  id: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
  seriesId: number | null;
}

export interface TagOverviewContent {
  id: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
  /** 直接付与されたタグ id（子タグ・親タグの付与は含めない） */
  tagIds: readonly number[];
}

export interface PeopleThumbnail {
  contentId: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
}

export interface PeopleAggregate {
  contentCount: number;
  thumbnails: PeopleThumbnail[];
}

export interface CreatorRoleBreakdown {
  totalCount: number;
  roleCounts: Map<string, number>;
}

// サムネは横スクロールで最大10枚まで並べる（PeopleThumbnailCarousel 参照。タグ一覧の行・人物選択モーダルのカード）
const MAX_THUMBNAILS = 10;

function addToAggregate(
  map: Map<number, PeopleAggregate>,
  id: number,
  content: {
    id: number;
    contentTypeId: string;
    thumbnailUrl: string | null;
    maturityRatingId: string | null;
  }
): void {
  let agg = map.get(id);
  if (!agg) {
    agg = { contentCount: 0, thumbnails: [] };
    map.set(id, agg);
  }
  agg.contentCount += 1;
  if (agg.thumbnails.length < MAX_THUMBNAILS) {
    agg.thumbnails.push({
      contentId: content.id,
      contentTypeId: content.contentTypeId,
      thumbnailUrl: content.thumbnailUrl,
      maturityRatingId: content.maturityRatingId
    });
  }
}

/**
 * クリエイターごとの作品数・代表サムネを集計する。
 * 呼び出し側は id 降順（新しい順）で contents を渡すこと（代表サムネの選定順に直結する）。
 * 同一作品が複数ロールで同じクリエイターに紐づいていても、作品としては1回だけ数える。
 */
export function aggregateCreatorOverview(
  contents: OverviewContent[]
): Map<number, PeopleAggregate> {
  const result = new Map<number, PeopleAggregate>();
  for (const content of contents) {
    // 3経路の束ね方は統計・作家フィルタと共用する（resolveContentCreatorIds の JSDoc 参照）
    for (const id of resolveContentCreatorIds(content)) addToAggregate(result, id, content);
  }
  return result;
}

/** パブリッシャーごとの作品数・代表サムネを集計する。publisherId が無い作品は無視する */
export function aggregatePublisherOverview(
  contents: PublisherOverviewContent[]
): Map<number, PeopleAggregate> {
  const result = new Map<number, PeopleAggregate>();
  for (const content of contents) {
    if (content.publisherId == null) continue;
    addToAggregate(result, content.publisherId, content);
  }
  return result;
}

/** シリーズごとの作品数・代表サムネを集計する。seriesId が無い作品は無視する */
export function aggregateSeriesOverview(
  contents: SeriesOverviewContent[]
): Map<number, PeopleAggregate> {
  const result = new Map<number, PeopleAggregate>();
  for (const content of contents) {
    if (content.seriesId == null) continue;
    addToAggregate(result, content.seriesId, content);
  }
  return result;
}

/**
 * タグごとの作品数・代表サムネを集計する。付与の無いタグは Map に入れない。
 * 数えるのは直接付与だけ（作品一覧の `tag=` 絞り込みと同じ定義）。
 * 呼び出し側は id 降順（新しい順）で contents を渡すこと（代表サムネの選定順に直結する）。
 */
export function aggregateTagOverview(
  contents: readonly TagOverviewContent[]
): Map<number, PeopleAggregate> {
  const result = new Map<number, PeopleAggregate>();
  for (const content of contents) {
    // 同じ作品に同じタグが重複して渡されても 1 回だけ数える
    for (const id of new Set(content.tagIds)) addToAggregate(result, id, content);
  }
  return result;
}

/**
 * 単一クリエイターの役割別内訳を集計する（クリエイター個別ページの役割チップ用）。
 * - 'author' バケット: creatorTypeId==='author' の assignment ＋ サブスク/SNS の authorId（両者とも
 *   role 概念を持たないため author 相当として合算）。同一作品の重複は Set で除去する
 * - author 以外のバケット: assignment のみ（サブスク/SNS に対応概念がないため含めない）
 * - totalCount: いずれかのバケットに該当する作品の重複除去件数
 *   （buildScopeFilter の creatorId 単独スコープと同じ定義）
 */
export function aggregateCreatorRoleBreakdown(
  contents: OverviewContent[],
  creatorId: number
): CreatorRoleBreakdown {
  const totalIds = new Set<number>();
  const authorContentIds = new Set<number>();
  const nonAuthorRoleCounts = new Map<string, number>();

  for (const content of contents) {
    let matched = false;

    for (const a of content.creatorAssignments) {
      if (a.creatorId !== creatorId) continue;
      matched = true;
      if (a.creatorTypeId === 'author') {
        authorContentIds.add(content.id);
      } else {
        nonAuthorRoleCounts.set(
          a.creatorTypeId,
          (nonAuthorRoleCounts.get(a.creatorTypeId) ?? 0) + 1
        );
      }
    }
    if (content.subscriptionAuthorId === creatorId) {
      matched = true;
      authorContentIds.add(content.id);
    }
    if (content.socialMediaAuthorId === creatorId) {
      matched = true;
      authorContentIds.add(content.id);
    }
    if (content.purchaseAuthorId === creatorId) {
      matched = true;
      authorContentIds.add(content.id);
    }

    if (matched) totalIds.add(content.id);
  }

  const roleCounts = new Map<string, number>();
  if (authorContentIds.size > 0) roleCounts.set('author', authorContentIds.size);
  for (const [role, count] of nonAuthorRoleCounts) roleCounts.set(role, count);

  return { totalCount: totalIds.size, roleCounts };
}

// --- 候補サジェストのランキング用 使用件数集計 ---

/** 候補ランキング用の Content 断片。overview と違いサムネ・年齢区分を見ない */
export interface UsageCountContent {
  contentTypeId: string;
  creatorAssignments: readonly { creatorId: number }[];
  subscriptionAuthorId: number | null;
  socialMediaAuthorId: number | null;
  /** 作者から買った購入作品の作者。省略は null と同じ */
  purchaseAuthorId?: number | null;
  publisherId: number | null;
}

export interface PersonUsageCounts {
  totalCount: number;
  /** contentTypeId → 件数。0 件の形式はキーごと持たない */
  countsByContentType: Map<string, number>;
}

/** 1件分を加算する。countsByContentType は加算時にしかキーを作らない（0 件の形式は持たない） */
function addUsage(map: Map<number, PersonUsageCounts>, id: number, contentTypeId: string): void {
  let counts = map.get(id);
  if (!counts) {
    counts = { totalCount: 0, countsByContentType: new Map() };
    map.set(id, counts);
  }
  counts.totalCount += 1;
  const byType = counts.countsByContentType;
  byType.set(contentTypeId, (byType.get(contentTypeId) ?? 0) + 1);
}

/**
 * 集計 Map の1件を API レスポンスの形へ寄せる。
 * **Map に無い＝一度も使われていない**ので 0 件として返す（候補から落とさない）。
 * この契約を creator / publisher / series で1箇所に持つためにここへ置く。
 */
export function toCountsResponse(counts: PersonUsageCounts | undefined): {
  totalCount: number;
  countsByContentType: Record<string, number>;
} {
  return {
    totalCount: counts?.totalCount ?? 0,
    countsByContentType: Object.fromEntries(counts?.countsByContentType ?? [])
  };
}

/** クリエイターごとの使用件数を集計する。同一作品の重複は resolveContentCreatorIds で除去済み */
export function aggregateCreatorUsage(
  contents: readonly UsageCountContent[]
): Map<number, PersonUsageCounts> {
  const result = new Map<number, PersonUsageCounts>();
  for (const content of contents) {
    // 3経路の束ね方は aggregateCreatorOverview / 作家フィルタと共用する
    for (const id of resolveContentCreatorIds(content)) {
      addUsage(result, id, content.contentTypeId);
    }
  }
  return result;
}

/** パブリッシャーごとの使用件数を集計する。publisherId が無い作品は無視する */
export function aggregatePublisherUsage(
  contents: readonly UsageCountContent[]
): Map<number, PersonUsageCounts> {
  const result = new Map<number, PersonUsageCounts>();
  for (const content of contents) {
    if (content.publisherId == null) continue;
    addUsage(result, content.publisherId, content.contentTypeId);
  }
  return result;
}

/**
 * シリーズ候補サジェスト用の1件。件数集計と代表サムネの選定を1パスで行うため、
 * 巻数とサムネ URL を件数用の情報と一緒に受け取る。
 */
export interface SeriesUsageContent {
  id: number;
  contentTypeId: string;
  seriesId: number | null;
  volNumber: number | null;
  thumbnailUrl: string | null;
}

export interface SeriesUsageCounts extends PersonUsageCounts {
  /**
   * シリーズの「顔」に使う代表作品のサムネ URL。サムネを持つ作品が無ければ null
   * （呼び出し側は名前の頭文字へフォールバックする）。
   */
  representativeThumbnailUrl: string | null;
}

/** 代表サムネの比較キー。巻数が無い作品は常に後ろへ回す */
function representativeRank(content: SeriesUsageContent): [number, number] {
  return [content.volNumber ?? Number.POSITIVE_INFINITY, content.id];
}

/**
 * シリーズごとの使用件数と代表サムネを集計する。seriesId が無い作品は無視する。
 *
 * 代表サムネは「サムネを持つ作品のうち巻数が最小、同値なら id が最小」のもの。
 * 1巻の表紙がシリーズの顔になり、かつ**新刊を追加しても顔が変わらない**
 * （最新順で選ぶと巻を足すたびに候補一覧の絵が入れ替わって見分けの手掛かりを失う）。
 * 選定は入力順に依存しないので、呼び出し側は orderBy を付けなくてよい。
 */
export function aggregateSeriesUsage(
  contents: readonly SeriesUsageContent[]
): Map<number, SeriesUsageCounts> {
  const counts = new Map<number, PersonUsageCounts>();
  const representatives = new Map<number, SeriesUsageContent>();

  for (const content of contents) {
    const seriesId = content.seriesId;
    if (seriesId == null) continue;
    addUsage(counts, seriesId, content.contentTypeId);

    if (content.thumbnailUrl === null) continue;
    const current = representatives.get(seriesId);
    if (current === undefined || isBetterRepresentative(content, current)) {
      representatives.set(seriesId, content);
    }
  }

  const result = new Map<number, SeriesUsageCounts>();
  for (const [seriesId, usage] of counts) {
    result.set(seriesId, {
      ...usage,
      representativeThumbnailUrl: representatives.get(seriesId)?.thumbnailUrl ?? null
    });
  }
  return result;
}

/** 巻数 → id の辞書順で比較する（タプルの比較を1箇所に閉じ込める） */
function isBetterRepresentative(
  candidate: SeriesUsageContent,
  current: SeriesUsageContent
): boolean {
  const [candidateVol, candidateId] = representativeRank(candidate);
  const [currentVol, currentId] = representativeRank(current);
  if (candidateVol !== currentVol) return candidateVol < currentVol;
  return candidateId < currentId;
}
