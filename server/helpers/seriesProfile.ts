// シリーズ詳細の見出し用「作者チップ」の集計（純粋関数。DB は読まない）。
// 作家の 3 経路（assignment / サブスク / SNS）の束ね方は aggregateCreatorRoleBreakdown と同じ:
// サブスク / SNS の authorId は役割 'author' 相当として扱い、同一作品の重複は 1 回だけ数える。

export interface SeriesCreditContent {
  creatorAssignments: readonly { creatorId: number; creatorTypeId: string }[];
  subscriptionAuthorId: number | null;
  socialMediaAuthorId: number | null;
  /** 作者から買った購入作品の作者。省略は null と同じ */
  purchaseAuthorId?: number | null;
  publisherId: number | null;
}

/** 名前の引き当て表。呼び出し側が id を集めて 1 回ずつ findMany して渡す */
export interface SeriesCreditNames {
  creators: ReadonlyMap<number, string>;
  publishers: ReadonlyMap<number, string>;
  /** CreatorType.id → 表示名 */
  roles: ReadonlyMap<string, string>;
}

export type SeriesCredit =
  | { kind: 'creator'; id: number; name: string; role: string | null; count: number }
  | { kind: 'publisher'; id: number; name: string; count: number };

/** クリエイターのチップの上限（出版社は別枠で上限なし） */
export const MAX_CREATOR_CREDITS = 6;

const AUTHOR_ROLE_ID = 'author';

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/** 件数の多い順、同数は名前順（ja）、それでも同じなら id 順で並べる */
function compareCredits(
  a: { count: number; name: string; id: number },
  b: { count: number; name: string; id: number }
): number {
  return b.count - a.count || a.name.localeCompare(b.name, 'ja') || a.id - b.id;
}

/**
 * シリーズの見出しに出すクレジットを返す。並びは「クリエイター（最大 6）→ 出版社」。
 * 名前の引けない id（削除競合など）はチップに出せないので除外する。
 */
export function aggregateSeriesCredits(
  contents: readonly SeriesCreditContent[],
  names: SeriesCreditNames
): SeriesCredit[] {
  // キーは `${creatorId}\t${roleId}`。1 作品内の重複（assignment とミラー等）はここで畳む
  const creatorCounts = new Map<string, number>();
  const publisherCounts = new Map<number, number>();

  for (const c of contents) {
    const keys = new Set<string>();
    for (const a of c.creatorAssignments) keys.add(`${a.creatorId}\t${a.creatorTypeId}`);
    if (c.subscriptionAuthorId != null) keys.add(`${c.subscriptionAuthorId}\t${AUTHOR_ROLE_ID}`);
    if (c.socialMediaAuthorId != null) keys.add(`${c.socialMediaAuthorId}\t${AUTHOR_ROLE_ID}`);
    if (c.purchaseAuthorId != null) keys.add(`${c.purchaseAuthorId}\t${AUTHOR_ROLE_ID}`);
    for (const key of keys) increment(creatorCounts, key);

    if (c.publisherId != null) {
      publisherCounts.set(c.publisherId, (publisherCounts.get(c.publisherId) ?? 0) + 1);
    }
  }

  const creators = [...creatorCounts].flatMap(([key, count]) => {
    const [idText, roleId] = key.split('\t');
    const id = Number(idText);
    const name = names.creators.get(id);
    if (name === undefined) return [];
    return [{ kind: 'creator' as const, id, name, role: names.roles.get(roleId) ?? null, count }];
  });
  creators.sort(compareCredits);

  const publishers = [...publisherCounts].flatMap(([id, count]) => {
    const name = names.publishers.get(id);
    if (name === undefined) return [];
    return [{ kind: 'publisher' as const, id, name, count }];
  });
  publishers.sort(compareCredits);

  return [...creators.slice(0, MAX_CREATOR_CREDITS), ...publishers];
}
