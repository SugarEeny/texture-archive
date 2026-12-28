/**
 * 購入の作品の持ち主（サークル / 作者）。サーバーは「どちらか片方だけ」を必須にしている
 * （server/helpers/contents/purchaseOwner.ts）。フォームは種類ごとに値を覚え、
 * 送るのは選んでいる種類の値だけ。
 */
export type PurchaseOwnerKind = 'publisher' | 'author';

export interface OwnerEntityValue {
  name: string;
  id: number | null;
}

export interface PurchaseOwnerValue {
  kind: PurchaseOwnerKind;
  publisher: OwnerEntityValue;
  author: OwnerEntityValue;
}

export type PurchaseOwnerPayload =
  | { publisher: { id: number | null; name: string } }
  | { author: { id: number | null; name: string } };

/** 作成・更新 API の `purchase` へ入れる値。選んでいる種類の値だけを送る */
export function purchaseOwnerPayload(v: PurchaseOwnerValue): PurchaseOwnerPayload {
  const side = v[v.kind];
  const ref = { id: side.id, name: side.name.trim() };
  return v.kind === 'publisher' ? { publisher: ref } : { author: ref };
}

export const PURCHASE_OWNER_REQUIRED_MESSAGE = 'パブリッシャーか作者のどちらかを入れてください';

/** 必須の検証。選んでいる種類の名前が空ならエラー文言（もう片方の値は送られないので数えない） */
export function purchaseOwnerError(v: PurchaseOwnerValue): string | null {
  return v[v.kind].name.trim() ? null : PURCHASE_OWNER_REQUIRED_MESSAGE;
}

const OTHER_KIND: Record<PurchaseOwnerKind, PurchaseOwnerKind> = {
  publisher: 'author',
  author: 'publisher'
};

/**
 * 種類を切り替えた直後に出す「サークル『X』に戻す」の対象。
 * 今の種類が空で、もう片方に値が残っているときだけ返す
 */
export function purchaseOwnerRestoreTarget(
  v: PurchaseOwnerValue
): { kind: PurchaseOwnerKind; name: string } | null {
  if (v[v.kind].name.trim()) return null;
  const other = OTHER_KIND[v.kind];
  const name = v[other].name.trim();
  return name ? { kind: other, name } : null;
}

/** 初期値の持ち主（編集画面）。持ち主は片方だけなので種類と 1 組の値で表す */
export interface PurchaseOwnerInitial {
  kind: PurchaseOwnerKind;
  name: string;
  id: number | null;
}

/**
 * 編集画面の「変更あり」。種類と値を 1 単位で見る。
 * 送られない側（選んでいない種類）に残った値は数えない
 */
export function isPurchaseOwnerModified(
  v: PurchaseOwnerValue,
  initial: PurchaseOwnerInitial
): boolean {
  if (v.kind !== initial.kind) return true;
  const side = v[v.kind];
  return side.name !== initial.name || side.id !== initial.id;
}

export const PURCHASE_OWNER_LABEL: Record<PurchaseOwnerKind, string> = {
  publisher: 'パブリッシャー',
  author: '作者'
};

/** 種類つきの表記。確認モーダルの差分・「元:」・取り込みの行で使う */
export function formatPurchaseOwner(kind: PurchaseOwnerKind, name: string): string {
  return `${PURCHASE_OWNER_LABEL[kind]}「${name}」`;
}

/** 持ち主の側が入れ替わるときの注記 */
export function ownerSwitchNote(from: PurchaseOwnerKind, to: PurchaseOwnerKind): string {
  return `${PURCHASE_OWNER_LABEL[from]}を外して${PURCHASE_OWNER_LABEL[to]}にします`;
}
