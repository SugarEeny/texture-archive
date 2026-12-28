/**
 * 一覧カードのバリアント表示位置（カードがどのバリアントを表示中か）を保持するストア。
 *
 * 保持形式は「本体 content id → 表示中メンバーの content id」。index ではなく id で持つのは、
 * バリアントの追加・削除・並び替えで指す先がずれないようにするため。本体表示（index=0）は
 * エントリを持たない（＝既定値）。
 *
 * 永続先は sessionStorage（スクロール位置 `grid-state:*` と同じ寿命。タブを閉じるまで有効で、
 * リロードしてもスクロール位置と揃って復元される）。private モード等で Storage 自体が例外を
 * 投げ得るため、読み書きは全て try/catch で包む（safeLocalStorage は localStorage 専用のため
 * ここでは自前ガード）。
 *
 * 利用元: CardThumbnail（マウント時の初期 index 解決 + 切替時の保存）/
 *         ContentList（POP 以外の遷移で一覧に入った時のクリア）
 */
import type { Content } from '../types/ui';

/** キー命名は既存規則 `ta:<domain>:<name>` に合わせる */
export const CARD_VARIANT_STORAGE_KEY = 'ta:contents:cardVariant';
/** 肥大防止の保持上限。超過分は挿入順の古い方から捨てる */
const MAX_ENTRIES = 300;

let cache: Map<number, number> | null = null;

/** sessionStorage の内容は外部要因（手動編集・旧形式）で壊れている可能性があるため安全に読む */
function load(): Map<number, number> {
  const map = new Map<number, number>();
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(CARD_VARIANT_STORAGE_KEY);
  } catch {
    return map; // Storage が使えない環境ではメモリのみで動作する
  }
  if (!raw) return map;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return map;
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const productId = Number(key);
      if (Number.isInteger(productId) && typeof value === 'number') map.set(productId, value);
    }
  } catch {
    return new Map(); // 壊れた JSON は空として扱う
  }
  return map;
}

function ensureCache(): Map<number, number> {
  if (!cache) cache = load();
  return cache;
}

function persist(map: Map<number, number>): void {
  try {
    sessionStorage.setItem(CARD_VARIANT_STORAGE_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {
    // 容量超過・private モード等では保存を諦める（メモリ上の値は生きている）
  }
}

/** 表示中メンバーの content id。未保存（＝本体表示）なら undefined */
export function getCardVariantMemberId(productId: number): number | undefined {
  return ensureCache().get(productId);
}

/** memberId=null（本体表示）はエントリ削除。値が変わらない場合は保存もしない */
export function setCardVariantMemberId(productId: number, memberId: number | null): void {
  const map = ensureCache();
  if (memberId === null) {
    if (!map.delete(productId)) return;
  } else {
    if (map.get(productId) === memberId) return;
    // 再挿入で Map の挿入順を最新に更新し、溢れた時は古いものから捨てる
    map.delete(productId);
    map.set(productId, memberId);
    while (map.size > MAX_ENTRIES) {
      const oldest = map.keys().next();
      if (oldest.done) break;
      map.delete(oldest.value);
    }
  }
  persist(map);
}

/** 全作品の表示位置を破棄する（POP 以外の遷移で一覧に入った時） */
export function clearCardVariantMemberIds(): void {
  cache = new Map();
  try {
    sessionStorage.removeItem(CARD_VARIANT_STORAGE_KEY);
  } catch {
    // 消せなくてもメモリ側は破棄済みなので続行する
  }
}

/**
 * カードの初期表示 index を解決する。`resolveActiveItem` の規約に合わせ、
 * 未保存・保存済みメンバーが variantGroup から消えている場合は 0（本体）。
 */
export function resolveInitialVariantIndex(product: Content): number {
  const members = product.variantGroup ?? [];
  if (members.length <= 1) return 0;
  const savedId = getCardVariantMemberId(product.id);
  if (savedId === undefined) return 0;
  const index = members.findIndex((m) => m.id === savedId);
  return index > 0 ? index : 0;
}

/** テスト専用: モジュールキャッシュと sessionStorage の保存内容を破棄する */
export function resetCardVariantStoreForTest(): void {
  cache = null;
  try {
    sessionStorage.removeItem(CARD_VARIANT_STORAGE_KEY);
  } catch {
    // テスト環境で Storage が使えない場合は何もしない
  }
}
