import { SEED_SUBSCRIPTIONS } from './seedInboxNames';

/** 定額支援の支払先（サイト上のクリエイター）。決済・プラン・プロフィールが同じ ID を指す */
export interface SeedPayee {
  platform: string;
  externalId: string;
  name: string;
  /**
   * 後段が `CollectedPayeeCreator`（支払先 → Creator の対応）を覚えさせる相手の seed 上の名前。
   * null = 対応を付けず、取り込み画面で人が選ぶ状態のまま残す
   */
  mapToCreatorName: string | null;
  /** 月額と、決済が続いた月数（0 = 当月が最新）。額は主単位（§25） */
  monthlyFee: number;
  /** 月額・決済の通貨（ISO 4217） */
  currency: 'JPY' | 'USD';
  /** 成人向けのクリエイターか */
  adult: boolean;
}

const [SA, SB, SC] = SEED_SUBSCRIPTIONS;

export const SEED_PAYEES: SeedPayee[] = [
  {
    platform: SA,
    externalId: 'u-1001',
    name: '山田太郎',
    mapToCreatorName: '山田太郎',
    monthlyFee: 500,
    currency: 'JPY',
    adult: false
  },
  {
    platform: SA,
    externalId: 'u-1002',
    name: '霧島ユウ',
    mapToCreatorName: null,
    monthlyFee: 1000,
    currency: 'JPY',
    adult: true
  },
  {
    platform: SB,
    externalId: 'u-2001',
    name: '佐藤花子',
    mapToCreatorName: '佐藤花子',
    monthlyFee: 800,
    currency: 'JPY',
    adult: false
  },
  {
    platform: SB,
    externalId: 'u-2002',
    name: '月影すみれ',
    mapToCreatorName: null,
    monthlyFee: 300,
    currency: 'JPY',
    adult: false
  },
  {
    platform: SC,
    externalId: 'u-3001',
    name: '天城ミナト',
    mapToCreatorName: null,
    monthlyFee: 1200,
    currency: 'JPY',
    adult: true
  },
  // 日本円以外のクリエイター（§25）。額はサイトのセントを主単位にした値（サンプルの実在の額にそろえた）
  {
    platform: SC,
    externalId: 'u-3002',
    name: 'Rin Watanabe',
    mapToCreatorName: '渡辺凛',
    monthlyFee: 7,
    currency: 'USD',
    adult: false
  }
];
