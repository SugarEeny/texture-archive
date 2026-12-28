import type { z } from 'zod';
import type { creatorProfileEnvelopeSchema } from '../../server/helpers/inbox/creatorProfiles/creatorProfilesSchema';
import type { paymentsEnvelopeSchema } from '../../server/helpers/inbox/payments/paymentsSchema';
import type { plansEnvelopeSchema } from '../../server/helpers/inbox/plans/plansSchema';
import { SEED_PAYEES, type SeedPayee } from './creatorPayees';
import { jstMonthIso } from './seedInboxDates';
import { PLATFORM_SLUG } from './seedInboxNames';

export type PaymentsEnvelopeInput = z.input<typeof paymentsEnvelopeSchema>;
export type PlansEnvelopeInput = z.input<typeof plansEnvelopeSchema>;
export type CreatorProfileEnvelopeInput = z.input<typeof creatorProfileEnvelopeSchema>;

export interface SeedCreatorEnvelopes {
  /** 支払先の一覧（どれを Creator に対応付けるかは `mapToCreatorName`） */
  payees: SeedPayee[];
  /** プラットフォームごとの決済（§16） */
  payments: PaymentsEnvelopeInput[];
  /** 支払先ごとのプラン一覧（§18）。バナー画像（`plans[].image`）は後段が externalId を鍵に足す */
  plans: PlansEnvelopeInput[];
  /** 支払先ごとのプロフィール（§20）。`icon` / `cover` は後段が creator.externalId を鍵に足す */
  profiles: CreatorProfileEnvelopeInput[];
}

type PaymentInput = PaymentsEnvelopeInput['payments'][number];

/**
 * 決済の組み立て。`monthsAgo` の月の 1 日（日本時間）に 1 回ずつ。
 * - 山田太郎: 500 円が 6 か月連続（1 つの期間に畳まれる）
 * - 霧島ユウ: 1,000 円が 4 か月 → 額が 1,500 円に変わって 2 か月（期間が 2 つ）
 * - 佐藤花子: 800 円が 5 か月、途中 1 か月空く（期間が 2 つ）
 * - 月影すみれ: 300 円が 3 か月、うち 1 か月は同じ月に 2 回（畳めない → 単発）
 * - 天城ミナト: 1,200 円が 3 か月（当月まで継続）
 * - Rin Watanabe: 7 ドルが 3 か月（当月まで継続。日本円以外 §25）
 */
function paymentsFor(payee: SeedPayee, base: Date): PaymentInput[] {
  const slug = PLATFORM_SLUG[payee.platform];
  const pay = (monthsAgo: number, amount: number, day = 1, suffix = ''): PaymentInput => ({
    paymentId: `${slug}-pay-${payee.externalId}-${monthsAgo}${suffix}`,
    paidAt: jstMonthIso(base, monthsAgo, day, 9 + (monthsAgo % 12), 5),
    amount,
    currency: payee.currency,
    payee: { externalId: payee.externalId, name: payee.name },
    extra: { method: monthsAgo % 2 === 0 ? 'クレジットカード' : 'ポイント' }
  });
  switch (payee.externalId) {
    case 'u-1001':
      return [5, 4, 3, 2, 1, 0].map((m) => pay(m, 500));
    case 'u-1002':
      return [7, 6, 5, 4].map((m) => pay(m, 1000)).concat([3, 2].map((m) => pay(m, 1500)));
    case 'u-2001':
      return [6, 5, 4, 2, 1].map((m) => pay(m, 800));
    case 'u-2002':
      return [pay(3, 300), pay(2, 300), pay(2, 300, 20, 'b'), pay(1, 300)];
    default:
      return [2, 1, 0].map((m) => pay(m, payee.monthlyFee));
  }
}

function paymentsEnvelopes(base: Date): PaymentsEnvelopeInput[] {
  const platforms = [...new Set(SEED_PAYEES.map((p) => p.platform))];
  return platforms.map((platform) => ({
    platform,
    platformType: 'subscription',
    payments: SEED_PAYEES.filter((p) => p.platform === platform).flatMap((p) =>
      paymentsFor(p, base)
    )
  }));
}

/** 日本円以外のプラン（§25）。小数の月額（3.5 ドル）を 1 つ含め、表示の桁そろえを見られるようにする */
function usdPlansFor(payee: SeedPayee, id: (n: number) => string): PlansEnvelopeInput {
  const plans: PlansEnvelopeInput['plans'] = [
    { externalId: id(1), name: 'Free', fee: 0, currency: 'USD' },
    { externalId: id(2), name: 'Supporter', fee: 3.5, currency: 'USD' },
    {
      externalId: id(3),
      name: 'Early Access',
      fee: payee.monthlyFee,
      currency: 'USD',
      description: 'Early access to every post and monthly high-res downloads.',
      supporting: true
    },
    { externalId: id(4), name: 'Patron', fee: 22, currency: 'USD' }
  ];
  return {
    platform: payee.platform,
    platformType: 'subscription',
    creator: { externalId: payee.externalId, name: payee.name },
    plans
  };
}

/** プラン名・説明。月額は支払先の `monthlyFee` と同じプランを必ず 1 つ含める（候補の先頭に出る） */
function plansFor(payee: SeedPayee): PlansEnvelopeInput {
  const slug = PLATFORM_SLUG[payee.platform];
  const id = (n: number) => `${slug}-plan-${payee.externalId}-${n}`;
  const fee = payee.monthlyFee;
  const plans: PlansEnvelopeInput['plans'] = [
    {
      externalId: id(1),
      name: '応援プラン',
      fee: 0,
      currency: 'JPY',
      description: '無料で投稿を読めます。'
    },
    {
      externalId: id(2),
      name: 'スタンダード',
      fee,
      currency: 'JPY',
      description: `月 ${fee} 円。毎月の差分イラストと制作メモが読めます。\n過去の投稿も遡れます。`,
      adult: payee.adult,
      supporting: true
    },
    {
      externalId: id(3),
      name: 'プレミアム',
      fee: fee * 3,
      currency: 'JPY',
      description: '高解像度の原画と限定のおまけが付きます。',
      adult: payee.adult
    }
  ];
  if (payee.currency === 'USD') return usdPlansFor(payee, id);
  // 4 プランにするのは 1 人だけ（個数の違いを見るため）
  if (payee.externalId === 'u-1002') {
    plans.push({ externalId: id(4), name: 'パトロン', fee: fee * 10, currency: 'JPY' });
  }
  // 説明の無い 2 プランにするのも 1 人だけ
  if (payee.externalId === 'u-2002') plans.splice(2, 1);
  return {
    platform: payee.platform,
    platformType: 'subscription',
    creator: { externalId: payee.externalId, name: payee.name },
    plans
  };
}

/** プロフィール。説明・リンクの有無をばらけさせる（画像は後段） */
function profileFor(payee: SeedPayee): CreatorProfileEnvelopeInput {
  const base: CreatorProfileEnvelopeInput['creator'] = {
    externalId: payee.externalId,
    name: payee.name,
    userId: `user_${payee.externalId.replace('-', '')}`,
    adult: payee.adult
  };
  const extra: Record<string, CreatorProfileEnvelopeInput['creator']> = {
    'u-1001': {
      ...base,
      category: 'イラスト',
      description: '日常系のイラストと漫画を描いています。\n毎月の差分と制作メモを置いています。',
      links: ['https://example.com/yamada', 'https://social.example.com/yamada_taro']
    },
    'u-1002': {
      ...base,
      category: '漫画',
      description: '成人向けの漫画を連載中です。お仕事の依頼は下のリンクから。',
      links: ['https://example.com/kirishima']
    },
    'u-2001': {
      ...base,
      category: '音声',
      description: 'ボイスドラマと ASMR を制作しています。',
      links: [
        'https://example.com/sato-hanako',
        'https://social.example.com/hanako_voice',
        'https://shop.example.com/hanako'
      ]
    },
    'u-2002': { ...base, category: 'イラスト' },
    'u-3001': {
      ...base,
      description: '小説とゲームのシナリオを書いています。',
      links: []
    }
  };
  return {
    platform: payee.platform,
    platformType: 'subscription',
    creator: extra[payee.externalId] ?? base
  };
}

/** 決済・プラン・クリエイターのプロフィールの封筒。`base` は決済の月を数える基準日 */
export function buildCreatorEnvelopes(base: Date): SeedCreatorEnvelopes {
  return {
    payees: SEED_PAYEES,
    payments: paymentsEnvelopes(base),
    plans: SEED_PAYEES.map(plansFor),
    profiles: SEED_PAYEES.map(profileFor)
  };
}
