// 価格記録の削除まわりの純関数。API 呼び出しも state も持たない
// （`src/utils/collected/collectedDeletion.ts` と同じ流儀）。

import type { ContentDetailPriceRecord } from '../types/ui';
import { formatPriceWithCurrency } from './formatPrice';
import { formatAcquiredAt } from './releaseDateTime';

const TYPE_LABELS: Record<ContentDetailPriceRecord['priceType'], string> = {
  paid: '購入',
  list: '定価'
};

/** 一覧の1行に出す表示値 */
export interface PriceRecordRow {
  typeLabel: string;
  /** 金額（通貨つき）。price が無ければ '—' */
  amount: string;
  /** YYYY/MM/DD（時刻ありなら HH:mm[:ss[.SSS]] まで） */
  acquiredAt: string;
  /** 採録からの取り込みか手入力か */
  origin: string;
}

export function buildPriceRecordRow(record: ContentDetailPriceRecord): PriceRecordRow {
  return {
    typeLabel: TYPE_LABELS[record.priceType],
    amount: formatPriceWithCurrency(record.price, record.currency) ?? '—',
    acquiredAt: formatAcquiredAt(record.acquiredAt, record.acquiredTimeKnown) ?? '—',
    origin: record.collected ? '採録から取り込み' : '手入力'
  };
}

/** 削除確認ダイアログの文面。見出し・本文（複数行）・警告（複数行、常に1件以上） */
export interface PriceRecordDeleteMessage {
  heading: string;
  body: string[];
  warning: string[];
}

/**
 * 削除確認の文面を組む。
 *
 * **警告は null にしない。** 価格記録の削除は必ず「この作品の支出から消える」
 * 「元に戻せない」の2点が付いて回るので、`CollectedDeleteDialog` と違って
 * 警告なしパターンを持たない（あちらは紐付け・購入のどちらも無ければ警告を出さない）。
 *
 * 採録から取り込んだ記録だけ、削除で「取り込み済み」の印が外れる旨を警告の先頭に足す
 * （`CollectedMetadata.priceRecordId` が `onDelete: SetNull` で自動的に外れるため）。
 */
export function buildPriceRecordDeleteMessage(
  record: ContentDetailPriceRecord
): PriceRecordDeleteMessage {
  const row = buildPriceRecordRow(record);
  const warning: string[] = [];
  if (record.collected) {
    warning.push(
      `採録「${record.collected.title}」の「取り込み済み」の印が外れ、未取り込みに戻ります（取り込み直せます）。`
    );
  }
  warning.push('この作品の支出として集計されなくなります。');
  warning.push('この操作は元に戻せません。');

  return {
    heading: '価格記録を削除しますか？',
    body: [`${row.typeLabel} ${row.amount} · ${row.acquiredAt} の記録を削除します。`],
    warning
  };
}
