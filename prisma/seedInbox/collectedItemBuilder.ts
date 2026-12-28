import type { z } from 'zod';
import type { collectedEnvelopeSchema } from '../../server/helpers/inbox/collectedSchema';
import { jstDay, jstIso } from './seedInboxDates';
import { PLATFORM_SLUG, PLATFORM_TYPE } from './seedInboxNames';

/** 投函前の封筒（`missing` / `creators` / `tagNames` は省略可） */
export type CollectedEnvelopeInput = z.input<typeof collectedEnvelopeSchema>;

/** この採録が確かめる状態 */
export type CollectedScenario =
  | 'new' // 新着の普通の採録
  | 'purchaseTimed' // 購入あり（時刻付き）
  | 'purchaseDateOnly' // 購入あり（日付だけ。§23）
  | 'noPurchase' // 購入なし
  | 'broken' // 壊れた採録（missing あり）
  | 'updatedFirst' // 同じ (platform, externalId) の 1 回目（updated になる組）
  | 'updatedSecond' // 2 回目。新しい collectedAt で上書きされる
  | 'keptOlderFirst' // kept になる組その 1（古い collectedAt で届く）の 1 回目
  | 'keptOlderSecond' // 2 回目。既存より古いので kept
  | 'keptBrokenFirst' // kept になる組その 2（壊れた採録が成功を潰さない）の 1 回目
  | 'keptBrokenSecond' // 2 回目。新しいが missing 非空なので kept
  | 'attachCandidate' // 後段で既存の作品へ attach して「取り込み済み」にする
  | 'article' // 記事本文あり（§15）
  | 'articleWork' // ファイル無しの「記事」の作品にする（§17）
  | 'releasedAtTimed' // 時刻付きの世に出た日時（§22）
  | 'unregisteredSite' // Platform マスタに無いサイト名（仮登録。§1-1）
  | 'subscriptionSitePurchase' // サブスク種別のサイトで購入があり、サークルが無い（作者買い）
  | 'requiredFee'; // 定額支援の作品（閲覧に必要な額）

export interface SeedCollectedItem {
  /** `platform/externalId`。後段が画像・束（files）を付け足す鍵 */
  key: string;
  scenarios: CollectedScenario[];
  /** この投函の `saveCollected` の期待結果（投函順に流したとき） */
  expectOutcome: 'created' | 'updated' | 'kept';
  /**
   * 後段が作品ファイルの束を足す必要があるときの種類（`files` はここでは入れない）。
   * 例: 記事本文が `ta:images/1` を指す採録は images の束が要る
   */
  filesLater?: 'images';
  envelope: CollectedEnvelopeInput;
}

export const collectedKey = (platform: string, externalId: string): string =>
  `${platform}/${externalId}`;

export type Payload = CollectedEnvelopeInput['payload'];

/** 採録を `items` へ積むための道具一式。`items` の並びが投函順 */
export function createAdder(base: Date) {
  const items: SeedCollectedItem[] = [];

  function add(
    platform: string,
    externalId: string,
    scenarios: CollectedScenario[],
    expectOutcome: SeedCollectedItem['expectOutcome'],
    collectedDaysAgo: number,
    payload: Payload,
    over: {
      missing?: string[];
      purchase?: CollectedEnvelopeInput['purchase'];
      filesLater?: 'images';
    } = {}
  ): void {
    const slug = PLATFORM_SLUG[platform];
    items.push({
      key: collectedKey(platform, externalId),
      scenarios,
      expectOutcome,
      ...(over.filesLater ? { filesLater: over.filesLater } : {}),
      envelope: {
        platform,
        platformType: PLATFORM_TYPE[platform],
        externalId,
        url: `https://${slug}.example.com/items/${externalId}`,
        moduleVersion: 3,
        collectedAt: jstIso(base, collectedDaysAgo, 10, 30),
        ...(over.missing ? { missing: over.missing } : {}),
        payload,
        ...(over.purchase ? { purchase: over.purchase } : {})
      }
    });
  }

  const timed = (daysAgo: number, price: number) => ({
    purchasedAt: jstIso(base, daysAgo, 21, 14),
    price,
    currency: 'JPY'
  });
  const dateOnly = (daysAgo: number, price: number) => ({
    purchasedAt: jstDay(base, daysAgo),
    price,
    currency: 'JPY'
  });

  return { base, items, add, timed, dateOnly };
}

export type Adder = ReturnType<typeof createAdder>;
