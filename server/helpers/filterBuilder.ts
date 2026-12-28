import type { Prisma } from './prismaClient';
import { toMatchKey } from './matchKey';
import { buildPurchaseDateFilter } from './purchaseDateFilter';

type ProgressState = 'none' | 'partial' | 'completed';
type PrismaWhere = Prisma.ContentWhereInput | undefined;

/** `tag=12,34` 形式のクエリ値を ID 配列にする（list ルートが TagRedirect 解決で再利用する） */
export const parseIds = (v: unknown): number[] =>
  typeof v === 'string' ? v.split(',').map(Number).filter(Boolean) : [];
const parseStrings = (v: unknown): string[] =>
  typeof v === 'string' ? v.split(',').filter(Boolean) : [];

export function buildContentTypeFilter(contentTypes: string[]): PrismaWhere {
  if (!contentTypes.length) return undefined;
  return { contentTypeId: { in: contentTypes } };
}

export function buildMaturityRatingFilter(maturityRatings: string[]): PrismaWhere {
  if (!maturityRatings.length) return undefined;
  return { maturityRatingId: { in: maturityRatings } };
}

/**
 * 作品の種類（購入 / サブスク / SNS）は Platform.type でなく詳細行の有無で決まる。
 * サブスク系サイトで買い切りを買った作品も「購入」として出すため。未知の種類は何にも一致しない
 */
const KIND_CLAUSES: Record<string, Prisma.ContentWhereInput> = {
  purchase: { contentPurchase: { isNot: null } },
  subscription: { contentSubscription: { isNot: null } },
  social_media: { contentSocialMedia: { isNot: null } }
};

export function buildPlatformFilter(platformTypes: string[], platformIds: number[]): PrismaWhere {
  if (!platformTypes.length && !platformIds.length) return undefined;

  const parts: Prisma.ContentWhereInput[] = [];
  if (platformTypes.length) {
    const kinds = platformTypes.flatMap((t) => KIND_CLAUSES[t] ?? []);
    parts.push(kinds.length === 1 ? kinds[0] : { OR: kinds });
  }
  if (platformIds.length) parts.push({ platformId: { in: platformIds } });

  if (parts.length === 1) return parts[0];
  return { AND: parts };
}

/**
 * 付与の条件。成人向けタグを見られない人（hideAdult）には `tag: { adult: false }` を重ねる。
 * 見えないタグは「存在しないタグ」と同じ扱い: 含める条件は 0 件、除外は効かない（none に当たらない）
 */
const tagAssignment = (
  where: Prisma.ContentTagAssignmentWhereInput,
  hideAdult: boolean
): Prisma.ContentTagAssignmentWhereInput =>
  hideAdult ? { ...where, tag: { adult: false } } : where;

const hasTag = (id: number, hideAdult: boolean): Prisma.ContentWhereInput => ({
  contentTagAssignments: { some: tagAssignment({ tagId: id }, hideAdult) }
});
const hasAnyTag = (ids: number[], hideAdult: boolean): Prisma.ContentWhereInput => ({
  contentTagAssignments: { some: tagAssignment({ tagId: { in: ids } }, hideAdult) }
});
const uniq = (ids: number[]): number[] => [...new Set(ids)];

/** グループ内は常に AND（TagRedirect の 1→N 展開は「分割前の両方を満たす」意味を保つ） */
function includeGroupClause(group: number[], hideAdult: boolean): Prisma.ContentWhereInput {
  if (group.length === 1) return hasTag(group[0], hideAdult);
  return { AND: group.map((id) => hasTag(id, hideAdult)) };
}

function buildIncludeClauses(
  groups: number[][],
  tagMode: 'or' | 'and',
  hideAdult: boolean
): Prisma.ContentWhereInput[] {
  const valid = groups.filter((g) => g.length);
  if (!valid.length) return [];

  // AND の中ではグループ構造は意味を持たない（全 ID を満たす必要がある）
  if (tagMode === 'and') return uniq(valid.flat()).map((id) => hasTag(id, hideAdult));

  // 展開が無い通常経路（全て単一 ID）は従来どおり 1 節の IN に畳む
  if (valid.every((g) => g.length === 1)) return [hasAnyTag(uniq(valid.flat()), hideAdult)];
  // グループが 1 つだけなら OR で包む意味がない
  if (valid.length === 1) return [includeGroupClause(valid[0], hideAdult)];

  return [{ OR: valid.map((g) => includeGroupClause(g, hideAdult)) }];
}

/**
 * exclude も include と対称に「グループ内 AND」。notag=12 で 12→[34,56] なら
 * 「34 と 56 の**両方**を持つ作品」だけを除外する（どちらか片方で除外すると
 * 元から 34 だけだった作品まで巻き添えで消えるため、狭く効く側に倒す）。
 *
 * ¬(has34 ∧ has56) ≡ ¬has34 ∨ ¬has56 を De Morgan で OR + none に展開する。
 * `NOT` を使わないのは Prisma の NOT + 配列の解釈に依存しないため。
 * 単一 ID グループは ¬a ∧ ¬b ≡ ¬(a ∨ b) で 1 節の none に畳める。
 */
function buildExcludeClauses(groups: number[][], hideAdult: boolean): Prisma.ContentWhereInput[] {
  const valid = groups.filter((g) => g.length);
  if (!valid.length) return [];

  const singles = uniq(valid.filter((g) => g.length === 1).flat());
  const clauses: Prisma.ContentWhereInput[] = [];
  if (singles.length) {
    clauses.push({
      contentTagAssignments: { none: tagAssignment({ tagId: { in: singles } }, hideAdult) }
    });
  }
  for (const group of valid.filter((g) => g.length > 1)) {
    clauses.push({
      OR: uniq(group).map((id) => ({
        contentTagAssignments: { none: tagAssignment({ tagId: id }, hideAdult) }
      }))
    });
  }
  return clauses;
}

/**
 * タグ絞り込み。ID は「AND で結ぶべき ID 群」の配列で受け取る。
 * 生きているタグは `[[12],[34]]`、TagRedirect で展開されたタグは `[[34,56]]` のように入る。
 */
export function buildTagFilter(
  includeGroups: number[][],
  excludeGroups: number[][],
  tagMode: 'or' | 'and',
  /** 成人向けタグを見られない人か。見えないタグでの絞り込みを「存在しないタグ」と同じにする */
  hideAdult = false
): PrismaWhere {
  const parts = [
    ...buildIncludeClauses(includeGroups, tagMode, hideAdult),
    ...buildExcludeClauses(excludeGroups, hideAdult)
  ];

  if (!parts.length) return undefined;
  if (parts.length === 1) return parts[0];
  return { AND: parts };
}

/**
 * 進捗フィルタ。**every を使ってはいけない**。
 * Prisma の `every` はリレーションの全行（他ユーザーの進捗行を含む）を評価するため、
 * `every: { userId, isFinished: true }` は他人の行が条件を満たさず常に false になる。
 * 「自分の未読了行が1件も無い」を `none` で表現する。
 */
function buildProgressClause(state: ProgressState, userId: string): PrismaWhere {
  switch (state) {
    case 'none':
      return { contentProgress: { none: { userId } } };
    case 'completed':
      return {
        AND: [
          { contentProgress: { some: { userId } } },
          { contentProgress: { none: { userId, isFinished: false } } }
        ]
      };
    case 'partial':
      return {
        AND: [
          { contentProgress: { some: { userId } } },
          { contentProgress: { some: { userId, isFinished: false } } }
        ]
      };
  }
}

export function buildProgressFilter(progress: ProgressState[], userId: string): PrismaWhere {
  if (!progress.length) return undefined;
  return {
    OR: progress
      .map((state) => buildProgressClause(state, userId))
      .filter((f): f is Prisma.ContentWhereInput => f !== undefined)
  };
}

export function buildScoreFilter(
  min: number | null,
  max: number | null,
  unset: boolean
): PrismaWhere {
  const hasRange = min != null || max != null;
  if (!hasRange && !unset) return undefined;

  if (!hasRange && unset) return { score: null };

  const range: Record<string, number> = {};
  if (min != null) range.gte = min;
  if (max != null) range.lte = max;

  if (!unset) return { score: range };
  return { OR: [{ score: range }, { score: null }] };
}

export function buildPriceFilter(min: number | null, max: number | null): PrismaWhere {
  if (min == null && max == null) return undefined;

  const range: Record<string, number> = {};
  if (min != null) range.gte = min;
  if (max != null) range.lte = max;

  // price は PriceRecord へ移行済み。paid レコードを対象にフィルター
  return { priceRecords: { some: { priceType: 'paid', price: range } } };
}

export function buildDeletedFilter(trash: boolean): PrismaWhere {
  return trash ? { deletedAt: { not: null } } : { deletedAt: null };
}

export function buildSearchFilter(searchQuery: string, hideAdult = false): PrismaWhere {
  if (!searchQuery.trim()) return undefined;

  // 各語は照合キー列（toMatchKey: NFC → 小文字 → カタカナをひらがなへ、を保存した影の列）に当てる。
  // NFD 入力（macOS ファイル名由来の結合文字濁点等）も、かなの表記揺れも、ここで保存側と揃う
  const adultOff = hideAdult ? { adult: false } : {};
  const keywords = toMatchKey(searchQuery)
    .split(/\s+/)
    .filter((k) => k);
  return {
    AND: keywords.map((kw) => {
      const has = { contains: kw };
      const aliasHas = { aliases: { some: { nameKey: has } } };
      return {
        OR: [
          { titleKey: has },
          { contentPurchase: { publisher: { nameKey: has } } },
          // 読み（nameReading）の照合キーでも当てる
          { contentPurchase: { publisher: { nameReadingKey: has } } },
          // 出版社・シリーズ・タグ・クリエイターは統合・改名で消えた旧名（別名）でもヒットさせる
          { contentPurchase: { publisher: aliasHas } },
          { series: { titleKey: has } },
          { series: aliasHas },
          { platform: { nameKey: has } },
          // 見えない（R18 の）タグ名では当てない
          { contentTagAssignments: { some: { tag: { titleKey: has, ...adultOff } } } },
          { contentTagAssignments: { some: { tag: { ...aliasHas, ...adultOff } } } },
          { contentCreatorAssignments: { some: { creator: { nameKey: has } } } },
          { contentCreatorAssignments: { some: { creator: aliasHas } } },
          // サブスク・SNS・購入の作者は付与ではなく authorId で持つ（buildCreatorScope と同じ 3 系統）
          { contentPurchase: { author: { nameKey: has } } },
          { contentPurchase: { author: aliasHas } },
          { contentSubscription: { author: { nameKey: has } } },
          { contentSubscription: { author: aliasHas } },
          { contentSocialMedia: { author: { nameKey: has } } },
          { contentSocialMedia: { author: aliasHas } }
        ]
      };
    })
  };
}

// サブスク/SNS 作品（ContentSubscription.authorId / ContentSocialMedia.authorId）は
// creatorTypeId を持たず「作者」相当のクリエイター参照のため、ロール未指定または
// role==='author' のときだけ OR に含める。イラスト等の役割はこの2系統に対応概念がない
function buildCreatorScope(id: number, role: string | null): Prisma.ContentWhereInput {
  const assignmentWhere: Record<string, unknown> = { creatorId: id };
  if (role) assignmentWhere.creatorTypeId = role;
  const assignmentClause = { contentCreatorAssignments: { some: assignmentWhere } };

  if (role && role !== 'author') return assignmentClause;

  return {
    OR: [
      assignmentClause,
      { contentSubscription: { authorId: id } },
      { contentSocialMedia: { authorId: id } },
      { contentPurchase: { authorId: id } }
    ]
  };
}

export function buildScopeFilter(
  publisherId: unknown,
  creatorId: unknown,
  creatorRole?: unknown,
  seriesId?: unknown
): PrismaWhere {
  if (publisherId == null && creatorId == null && seriesId == null) return undefined;

  const result: Prisma.ContentWhereInput = {};
  if (publisherId != null) result.contentPurchase = { publisherId: Number(publisherId) };
  // シリーズは publisher と違い Content 直下の外部キーのため単純代入でよい
  if (seriesId != null) result.seriesId = Number(seriesId);
  if (creatorId != null) {
    const role = creatorRole != null ? String(creatorRole) : null;
    Object.assign(result, buildCreatorScope(Number(creatorId), role));
  }
  return result;
}

/**
 * ネスト指定の1段目が to-many リレーションであるものの集合。
 *
 * Prisma は to-many に対して `some` / `every` / `none` を要求し、直下にフィールドを書くと
 * 「Unknown argument」で実行時に落ちる（= 一覧 API が 500）。逆に to-one へ `some` を付けても
 * 落ちるため、機械的にどちらかへ倒すことはできず、リレーションの多重度で分ける必要がある。
 */
const TO_MANY_RELATIONS = new Set(['priceRecords']);

export function buildDateRangeFilter(
  field: string,
  from: string | null,
  to: string | null
): PrismaWhere {
  if (!from && !to) return undefined;

  const range: Record<string, Date> = {};
  if (from) range.gte = new Date(from);
  if (to) range.lte = new Date(to);

  // ネストされたフィールド (例: "contentPurchase.purchaseDate")
  const parts = field.split('.');
  if (parts.length === 1) return { [field]: range };

  // 2段階ネストまで対応。to-many は「範囲内の行が1件でもあるか」なので some で包む。
  // from/to を別々の some に分けると別レコード同士で条件を満たしてしまうため、
  // range ごと1つの some に入れる
  if (TO_MANY_RELATIONS.has(parts[0])) {
    return { [parts[0]]: { some: { [parts[1]]: range } } };
  }
  return { [parts[0]]: { [parts[1]]: range } };
}

/**
 * マイリスト絞り込み。
 *
 * **userId で絞ってはいけない**。共有リストを他ユーザーが開いたときは owner が入れた項目を
 * 見せる必要があるため。リスト自体の閲覧可否（自分のもの or isShared）は
 * helpers/contentListAccess.ts の requireReadableList がルート側で先に判定している。
 *
 * buildProgressClause の「every を使うな」の罠はここでは無関係。
 * 「そのリストに入っている行が1件でもあるか」なので some が正しい。
 */
export function buildListFilter(listId: number | null): PrismaWhere {
  if (listId == null) return undefined;
  return { contentListItems: { some: { listId } } };
}

const numOrNull = (v: unknown): number | null => (v != null ? Number(v) : null);

export function buildContentsWhere(
  query: Record<string, unknown>,
  userId: string,
  /**
   * 購入額の絞り込みを許可するか（admin のみ true）。
   * 金額そのものを返さなくても pmin/pmax・pdfrom/pdto で二分探索すれば購入額を
   * 推測できるため、非 admin では条件自体を無視する
   */
  canSeePurchase = true,
  /**
   * TagRedirect 解決済みのタググループ。
   *
   * DB アクセスを内側に持ち込むとこの純粋変換（17 個のフィルタキー）が async に汚染され、
   * 単体テストが全てモック必須になるため、解決はルート側で行って結果だけ受け取る。
   * 未指定なら query の ID を 1 件ずつのグループへフォールバックする。
   */
  resolved?: {
    tagGroups?: number[][];
    notagGroups?: number[][];
    platformIds?: number[];
    /** 成人向けタグを見られない人。resolveSavedFilterRefs が scope から決める */
    hideAdultTags?: boolean;
  }
): Prisma.ContentWhereInput {
  const isTrash = query.trash === 'true' || query.trash === true;
  const where: Prisma.ContentWhereInput = { parentContentId: null, ...buildDeletedFilter(isTrash) };

  const scope = buildScopeFilter(
    query.publisherId,
    query.creatorId,
    query.creatorRole,
    query.seriesId
  );
  if (scope) Object.assign(where, scope);

  // 単一キー代入系（where にマージ）
  const mergeFilters = [
    buildContentTypeFilter(parseStrings(query.ct)),
    buildMaturityRatingFilter(parseStrings(query.mr))
  ];
  for (const f of mergeFilters) if (f) Object.assign(where, f);

  // AND 配列系
  const searchResult = buildSearchFilter(
    String(query.searchQuery ?? ''),
    resolved?.hideAdultTags ?? false
  );
  const andClauses = [
    buildPlatformFilter(parseStrings(query.pt), resolved?.platformIds ?? parseIds(query.pid)),
    buildTagFilter(
      resolved?.tagGroups ?? parseIds(query.tag).map((id) => [id]),
      resolved?.notagGroups ?? parseIds(query.notag).map((id) => [id]),
      (query.tagMode ?? 'or') as 'or' | 'and',
      resolved?.hideAdultTags ?? false
    ),
    buildProgressFilter(parseStrings(query.progress) as ProgressState[], userId),
    canSeePurchase
      ? buildPurchaseDateFilter({
          from: (query.pdfrom as string) ?? null,
          to: (query.pdto as string) ?? null,
          fromAt: (query.pdfromAt as string) ?? null,
          toAt: (query.pdtoAt as string) ?? null
        })
      : undefined,
    buildDateRangeFilter(
      'releaseDate',
      (query.rdfrom as string) ?? null,
      (query.rdto as string) ?? null
    ),
    buildScoreFilter(numOrNull(query.smin), numOrNull(query.smax), query.sunset === '1'),
    buildListFilter(numOrNull(query.list)),
    canSeePurchase ? buildPriceFilter(numOrNull(query.pmin), numOrNull(query.pmax)) : undefined,
    ...(Array.isArray(searchResult?.AND) ? (searchResult.AND as Prisma.ContentWhereInput[]) : [])
  ].filter((f): f is Prisma.ContentWhereInput => Boolean(f));

  if (andClauses.length) where.AND = andClauses;
  return where;
}
