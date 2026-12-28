/**
 * 本体の入れ替え（promote）の確認ダイアログに出す「入れ替え前 / 入れ替え後」の並びを作る（純関数）。
 *
 * サーバーの promotePlan と同じ規則を写す:
 * - 題名は本体と新本体で交換される（新しい本体の題名 = 今の本体の題名）
 * - 今の本体はバリアントになり、ラベルは「空のときだけ旧題名」
 * - 並びは 新本体 → 旧本体（差分 1）→ 他は元の順
 */

/** 家族の 1 作品（本体 or バリアント）。ダイアログの 1 行の材料 */
export interface PromoteFamilyItem {
  id: number;
  isMain: boolean;
  title: string;
  label: string | null;
  /** 作品形式の名前（例: 漫画 / 記事） */
  typeName: string;
  /** 補足（例: 120 ページ）。無ければ空文字 */
  summary: string;
}

export interface PromotePreviewRow {
  id: number;
  /** 「本体」「差分 1」… */
  role: string;
  name: string;
  /** 「漫画 · 120 ページ」 */
  detail: string;
  /** 新しい本体の行 */
  isNew: boolean;
}

export interface PromotePreview {
  before: PromotePreviewRow[];
  after: PromotePreviewRow[];
  /** ダイアログの見出し用: 今バリアントとして見えている名前 */
  newMainName: string;
  /** 今の本体の題名（差分 1 になる） */
  oldMainName: string;
}

const variantName = (item: PromoteFamilyItem): string => item.label?.trim() || item.title;
const detailOf = (item: PromoteFamilyItem): string =>
  item.summary ? `${item.typeName} · ${item.summary}` : item.typeName;
const roleOf = (index: number): string => (index === 0 ? '本体' : `差分 ${index}`);

function toRow(item: PromoteFamilyItem, index: number, name: string, isNew: boolean) {
  return { id: item.id, role: roleOf(index), name, detail: detailOf(item), isNew };
}

/** 対象が家族の中に無い、または本体 / 本体が無いときは null */
export function buildPromotePreview(
  items: readonly PromoteFamilyItem[],
  targetId: number
): PromotePreview | null {
  const oldMain = items.find((i) => i.isMain);
  const target = items.find((i) => i.id === targetId);
  if (!oldMain || !target || target.isMain) return null;
  const others = items.filter((i) => !i.isMain && i.id !== targetId);

  const before = [oldMain, ...items.filter((i) => !i.isMain)].map((item, i) =>
    toRow(item, i, item.isMain ? item.title : variantName(item), false)
  );
  // 入れ替え後: 新本体は旧本体の題名を持ち、旧本体は（ラベル or 旧題名）の差分 1
  const afterItems: { item: PromoteFamilyItem; name: string; isNew: boolean }[] = [
    { item: target, name: oldMain.title, isNew: true },
    { item: oldMain, name: oldMain.label?.trim() || oldMain.title, isNew: false },
    ...others.map((item) => ({ item, name: variantName(item), isNew: false }))
  ];
  return {
    before,
    after: afterItems.map((a, i) => toRow(a.item, i, a.name, a.isNew)),
    newMainName: variantName(target),
    oldMainName: oldMain.title
  };
}
