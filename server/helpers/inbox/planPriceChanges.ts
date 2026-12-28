// 金額（購入価格・定価）の変更点。定価が 2 件以上ある作品は「どれがこの購入か」を決められないので触らない。

import type { ExtractedMetadata } from '../../../src/utils/fileMetadata/types';
import type { MetadataPatch } from '../../../src/utils/fileMetadata/applyMetadataImport';
import type { ApplyOptions, PlanChange, RowWrite } from './applyPlanTypes';
import type { PriceRecordEntry } from './planChanges';
import { moneyLabel } from './planChangeValues';
import { parseAcquiredAtInput } from '../priceRecordAcquiredAt';

/**
 * 購入価格・定価。**触れるのは 1 件までのときだけ** — 2 件以上あると「どれがこの購入か」を
 * 決められず、推測で選ぶと後から「どの購入がどの支出か」を誰も辿れなくなる。
 * `replaces` は上書きモードかつ既存レコードが 1 件あるときだけ true（新規作成は置き換えではない）
 */
function acquiredOf(purchasedAt: string): { acquiredAt: Date; acquiredTimeKnown: boolean } {
  return (
    parseAcquiredAtInput(purchasedAt) ?? {
      acquiredAt: new Date(purchasedAt),
      acquiredTimeKnown: true
    }
  );
}

export function buildPriceChanges(
  patch: MetadataPatch,
  metadataPurchase: ExtractedMetadata['purchase'],
  content: { priceRecords: PriceRecordEntry[] },
  options: ApplyOptions,
  hasPaidPrice: boolean
): { changes: PlanChange[]; notes: string[]; paid: RowWrite['paid']; list: RowWrite['list'] } {
  const changes: PlanChange[] = [];
  const notes: string[] = [];
  // **金額だけは「入らなかった」ことを言う。** 既定モードは空欄補完なので入らないのが正しいが、
  // 買った事実があるのに支出が付かないのは人から見て一番驚く（今回直したばかりの症状）
  if (
    !patch.purchase &&
    metadataPurchase &&
    options.fields.price &&
    hasPaidPrice &&
    !options.overwrite
  ) {
    notes.push('購入価格が既にあるため触りません（上書きモードで置き換えられます）');
  }
  const paidRecords = content.priceRecords.filter((r) => r.priceType === 'paid');
  const listRecords = content.priceRecords.filter((r) => r.priceType === 'list');
  let paid: RowWrite['paid'] = null;
  if (patch.purchase) {
    if (paidRecords.length <= 1) {
      paid = {
        price: patch.purchase.price,
        currency: patch.purchase.currency,
        // 日付だけの購入日は価格記録でも時刻不明の暦の日付（API の取得日と同じ読み方）
        ...acquiredOf(patch.purchase.purchasedAt),
        recordId: paidRecords[0]?.id ?? null
      };
      const existing = paidRecords[0];
      const replaces = options.overwrite && existing !== undefined;
      changes.push({
        key: 'paid',
        value: `${patch.purchase.price} ${patch.purchase.currency}`,
        replaces,
        ...(replaces && existing?.price != null
          ? { before: moneyLabel(Number(existing.price), existing.currency) }
          : {})
      });
    } else {
      notes.push('購入価格が2件以上あるため触りません');
    }
  }
  let list: RowWrite['list'] = null;
  if (patch.listPrice) {
    if (listRecords.length <= 1) {
      list = {
        price: patch.listPrice.price,
        currency: patch.listPrice.currency,
        recordId: listRecords[0]?.id ?? null
      };
      const existing = listRecords[0];
      const replaces = options.overwrite && existing !== undefined;
      changes.push({
        key: 'list',
        value: `${patch.listPrice.price} ${patch.listPrice.currency}`,
        replaces,
        ...(replaces && existing?.price != null
          ? { before: moneyLabel(Number(existing.price), existing.currency) }
          : {})
      });
    } else {
      notes.push('定価が2件以上あるため触りません');
    }
  }
  return { changes, notes, paid, list };
}
