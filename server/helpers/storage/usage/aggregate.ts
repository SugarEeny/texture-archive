/** 集計に必要な Content の最小フィールド */
export interface UsageContentRow {
  id: number;
  title: string;
  /** バリアントの表示名。同一グループはタイトルを共有するため、内訳の識別はこちらで行う */
  label: string | null;
  contentTypeId: string | null;
  parentContentId: number | null;
  deletedAt: Date | null;
  /** 視聴制限の判定用。集計自体には使わないが、追加クエリを避けるため走査結果に載せる */
  maturityRatingId: string | null;
}

export interface VariantUsage {
  id: number;
  title: string;
  label: string | null;
  bytes: number;
}

export interface ContentUsage {
  id: number;
  title: string;
  label: string | null;
  contentTypeId: string | null;
  /** 自身 + バリアントの合計 */
  bytes: number;
  /** 自身のディレクトリのみ */
  ownBytes: number;
  variants: VariantUsage[];
  /**
   * 親が視聴制限で見えないため単独行に昇格したバリアントかどうか。
   *
   * この行の作品ページへ飛ぶと必ず親へリダイレクトされ、その親は見えないので
   * 404 になる。UI 側でリンクを外すための印。
   */
  isVariant: boolean;
}

export interface ContentTypeUsage {
  id: string;
  name: string;
  bytes: number;
  count: number;
}

/**
 * 作品別一覧に出す上限。溢れた分は件数と合計だけ返す。
 *
 * この一覧は「容量を食っている作品を見つけて消す」ための入口で、全作品を引く台帳ではない。
 * 実運用では数千件になり得るため、全件返すとページが延々と伸びるうえペイロードも作品数に比例する。
 */
const MAX_CONTENT_ROWS = 20;

export interface ContentUsageList {
  /** 容量の降順で上位 {@link MAX_CONTENT_ROWS} 件 */
  items: ContentUsage[];
  /** 溢れた作品数 */
  restCount: number;
  /** 溢れた作品の合計容量 */
  restBytes: number;
}

export interface AggregateUsageInput {
  rows: UsageContentRow[];
  /** 視聴制限で見える作品の id。null は制限なし */
  visibleIds: Set<number> | null;
  bytesByContentId: Map<number, number>;
  contentTypes: { id: string; name: string }[];
}

export interface AggregateUsageResult {
  /** 全体値（視聴制限を通さない。タイトルを含まないため漏れない） */
  contentTypes: ContentTypeUsage[];
  /** 視聴制限を適用したうえで上位だけに絞った一覧 */
  contents: ContentUsageList;
  /** 全体値 */
  trash: { bytes: number; count: number };
}

/**
 * 走査結果と DB 行から、種類別・作品別・ゴミ箱の内訳を作る純粋関数。
 *
 * 「合計は全体値・一覧だけ視聴制限で絞る」を rows と visibleIds の引数分離で
 * 構造的に保証する（1 つの配列で兼ねると必ずどちらかに漏れが出る）。
 */
export function aggregateUsage(input: AggregateUsageInput): AggregateUsageResult {
  const { rows, visibleIds, bytesByContentId, contentTypes } = input;
  const bytesOf = (id: number): number => bytesByContentId.get(id) ?? 0;
  const isVisible = (id: number): boolean => visibleIds === null || visibleIds.has(id);

  const byId = new Map<number, UsageContentRow>();
  for (const r of rows) byId.set(r.id, r);

  const live: UsageContentRow[] = [];
  const trash = { bytes: 0, count: 0 };
  for (const r of rows) {
    if (r.deletedAt) {
      trash.bytes += bytesOf(r.id);
      trash.count++;
    } else {
      live.push(r);
    }
  }

  return {
    contentTypes: aggregateTypes(live, contentTypes, bytesOf),
    contents: aggregateContents(live, byId, bytesOf, isVisible),
    trash
  };
}

function aggregateTypes(
  live: UsageContentRow[],
  contentTypes: { id: string; name: string }[],
  bytesOf: (id: number) => number
): ContentTypeUsage[] {
  const acc = new Map<string, { bytes: number; count: number }>();
  for (const r of live) {
    const key = r.contentTypeId ?? '';
    const cur = acc.get(key) ?? { bytes: 0, count: 0 };
    cur.bytes += bytesOf(r.id);
    cur.count++;
    acc.set(key, cur);
  }

  return contentTypes
    .map((t) => ({ id: t.id, name: t.name, ...(acc.get(t.id) ?? { bytes: 0, count: 0 }) }))
    .sort((a, b) => b.bytes - a.bytes);
}

function aggregateContents(
  live: UsageContentRow[],
  byId: Map<number, UsageContentRow>,
  bytesOf: (id: number) => number,
  isVisible: (id: number) => boolean
): ContentUsageList {
  // 親が非表示／別途削除済みでも、見えるバリアントは行として残す（取りこぼし防止）
  const hasLiveParent = (r: UsageContentRow): boolean =>
    r.parentContentId !== null && byId.has(r.parentContentId);

  const heads = live.filter((r) => !hasLiveParent(r) && isVisible(r.id));
  const variantsByParent = new Map<number, UsageContentRow[]>();
  for (const r of live) {
    if (!hasLiveParent(r) || !isVisible(r.id)) continue;
    const list = variantsByParent.get(r.parentContentId!) ?? [];
    list.push(r);
    variantsByParent.set(r.parentContentId!, list);
  }

  // 親が見えないバリアントは、それ自身を行の先頭に昇格させる
  const orphanVariants = live.filter(
    (r) => hasLiveParent(r) && isVisible(r.id) && !isVisible(r.parentContentId!)
  );

  const promotedIds = new Set(orphanVariants.map((r) => r.id));
  const rows: ContentUsage[] = [];
  for (const head of [...heads, ...orphanVariants]) {
    // label 未設定バリアントの表示名は並び順で採番されるため、カード/ビューアーが
    // 使う childVariants（orderBy id asc）と同じ順序に揃えておく
    const variants = (variantsByParent.get(head.id) ?? [])
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((v) => ({
        id: v.id,
        title: v.title,
        label: v.label,
        bytes: bytesOf(v.id)
      }));
    const ownBytes = bytesOf(head.id);
    rows.push({
      id: head.id,
      title: head.title,
      label: head.label,
      contentTypeId: head.contentTypeId,
      ownBytes,
      bytes: variants.reduce((a, v) => a + v.bytes, ownBytes),
      variants,
      isVariant: promotedIds.has(head.id)
    });
  }

  // 視聴制限を通したあとに切る。先に切ると制限ユーザーの一覧が上限に満たなくなる
  rows.sort((a, b) => b.bytes - a.bytes);
  const items = rows.slice(0, MAX_CONTENT_ROWS);
  const rest = rows.slice(MAX_CONTENT_ROWS);

  return {
    items,
    restCount: rest.length,
    restBytes: rest.reduce((sum, r) => sum + r.bytes, 0)
  };
}
