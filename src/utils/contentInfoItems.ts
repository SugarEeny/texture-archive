import type { ContentDetail, ContentDetailPriceRecord } from '../types/ui';
import { formatPriceWithCurrency } from './formatPrice';
import { formatAcquiredAt } from './releaseDateTime';

export interface DetailInfoItem {
  label: string;
  value: string;
  /** 値に添える小さい補足（定価など）。null なら出さない */
  note: string | null;
  /** アプリ内リンク先のパス。null なら素のテキスト */
  to: string | null;
  /** 外部リンク。null なら素のテキスト */
  href: string | null;
  /** 切り詰めずに語の切れ目で折り返す（日付と時刻のように、狭い列で全部見せたい値） */
  wrap: boolean;
}

/** 出し分けに要るものだけ narrow して受ける（テストに全 fixture が要らなくなる） */
export type InfoItemSource = Pick<
  ContentDetail,
  | 'seriesTitle'
  | 'seriesId'
  | 'platformName'
  | 'externalId'
  | 'url'
  | 'priceRecords'
  | 'subscriptionPlanName'
>;

export function formatInfoDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

/** 一番新しい取得日の paid / list を1組だけ拾う */
function latestPricePair(records: ContentDetailPriceRecord[]) {
  const paid = records
    .filter((r) => r.priceType === 'paid')
    .sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt))[0];
  if (!paid) return null;
  // 定価は同じ取得日のものだけを対になったものとみなす（別の日の定価は別の記録）
  const day = paid.acquiredAt.slice(0, 10);
  const list = records.find((r) => r.priceType === 'list' && r.acquiredAt.slice(0, 10) === day);
  return { paid, list };
}

/**
 * 情報タブの基本情報グリッドに並べる項目を組み立てる（リファレンス DetailB の3列グリッド）。
 *
 * **価格をここへ畳む。** 以前は4列のテーブル（取得日 / 購入価格 / 定価 / ステータス）を
 * 別に出していたが、実データは1作品あたり最大2レコード（paid と、同じ日の list）しかなく、
 * 1行のためだけに見出し行を持つテーブルが立っていた。定価は購入価格の補足へ、
 * 取得日は「購入日」の1セルへ落とすと、他の項目と同じ eyebrow + 値の形で揃う。
 *
 * **発売日・レーベル・巻数・種別・年齢区分・最終アクセスはここに入れない。**
 * それらは見出し側（チップ / タイトル下の1行 / 右上）が持つ。同じ値を2か所に出さない。
 *
 * 値の無い項目は落とすので、呼び出し側は返ってきた配列をそのまま並べればよい。
 */
/** 組み立て途中の形。value が null の項目は最後に落とす */
interface DraftItem {
  label: string;
  value: string | null;
  note?: string | null;
  to?: string | null;
  href?: string | null;
  wrap?: boolean;
}

export function buildInfoItems(content: InfoItemSource): DetailInfoItem[] {
  const items: DraftItem[] = [];

  items.push({
    label: 'シリーズ',
    value: content.seriesTitle || null,
    to: content.seriesId != null ? `/series/${content.seriesId}` : null
  });
  items.push({ label: 'プラットフォーム', value: content.platformName || null });

  const pair = latestPricePair(content.priceRecords);
  if (pair) {
    items.push({
      label: '購入日',
      value: formatAcquiredAt(pair.paid.acquiredAt, pair.paid.acquiredTimeKnown),
      wrap: true
    });
    const paidLabel = formatPriceWithCurrency(pair.paid.price, pair.paid.currency);
    const listLabel = pair.list
      ? formatPriceWithCurrency(pair.list.price, pair.list.currency)
      : null;
    items.push({
      label: '購入価格',
      value: paidLabel,
      note: listLabel ? `定価 ${listLabel}` : null
    });
  }

  if (content.subscriptionPlanName) {
    items.push({ label: 'プラン', value: content.subscriptionPlanName });
  }

  items.push({ label: '外部作品ID', value: content.externalId || null });
  items.push({ label: '商品ページ', value: content.url || null, href: content.url || null });

  return items
    .filter((item): item is DraftItem & { value: string } => !!item.value)
    .map((item) => ({
      label: item.label,
      value: item.value,
      note: item.note ?? null,
      to: item.to ?? null,
      href: item.href ?? null,
      wrap: item.wrap ?? false
    }));
}
