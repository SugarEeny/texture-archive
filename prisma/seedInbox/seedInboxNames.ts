/**
 * 取り込み（inbox）の seed 用の名前表。
 *
 * `prisma/seed.ts` を import するとモジュール副作用で seed が走るので、必要な名前だけをここに写す。
 * 写しがずれたら `collectedEnvelopes.test.ts` が seed.ts のソースを読んで落ちる（名前が seed.ts に無い場合）。
 */

/** サンプルの購入プラットフォーム（seed.ts の SEED_PLATFORMS 0〜3） */
export const SEED_STORES = [
  'サンプルストアA',
  'サンプルストアB',
  'サンプルストアC',
  'サンプルストアD'
] as const;

/** サンプルのサブスクプラットフォーム（seed.ts の SEED_PLATFORMS 4〜6） */
export const SEED_SUBSCRIPTIONS = [
  'サンプルサブスクA',
  'サンプルサブスクB',
  'サンプルサブスクC'
] as const;

/** サンプルの SNS プラットフォーム（seed.ts の SEED_PLATFORMS 7 番） */
export const SEED_SNS = ['サンプルSNSA'] as const;

/** Platform マスタに無い名前（仮登録が作られる。§1-1）。購入系・サブスク系・SNS を 1 つずつ */
export const UNREGISTERED_STORE = 'サンプル新着ストア';
export const UNREGISTERED_SUBSCRIPTION = 'サンプル新着サブスク';
export const UNREGISTERED_SNS = 'サンプル新着SNS';

/** 封筒の `platformType`（サイトの種別の申告）。seed のプラットフォームの種別どおり */
export type SeedPlatformType = 'purchase' | 'subscription' | 'social_media';
export const PLATFORM_TYPE: Record<string, SeedPlatformType> = {
  サンプルストアA: 'purchase',
  サンプルストアB: 'purchase',
  サンプルストアC: 'purchase',
  サンプルストアD: 'purchase',
  サンプルサブスクA: 'subscription',
  サンプルサブスクB: 'subscription',
  サンプルサブスクC: 'subscription',
  サンプルSNSA: 'social_media',
  [UNREGISTERED_STORE]: 'purchase',
  [UNREGISTERED_SUBSCRIPTION]: 'subscription',
  [UNREGISTERED_SNS]: 'social_media'
};

/** 投函 URL のホスト名に使う短い呼び名 */
export const PLATFORM_SLUG: Record<string, string> = {
  サンプルストアA: 'store-a',
  サンプルストアB: 'store-b',
  サンプルストアC: 'store-c',
  サンプルストアD: 'store-d',
  サンプルサブスクA: 'sub-a',
  サンプルサブスクB: 'sub-b',
  サンプルサブスクC: 'sub-c',
  サンプルSNSA: 'sns-a',
  [UNREGISTERED_SNS]: 'sns-new',
  [UNREGISTERED_STORE]: 'store-new',
  [UNREGISTERED_SUBSCRIPTION]: 'sub-new'
};

/** seed.ts が作るマスタの名前（候補の解決が「見つかる」側になる） */
export const SEED_MASTER_NAMES = {
  creators: ['山田太郎', '佐藤花子', '鈴木一郎', '高橋美咲', '田中健太', '渡辺凛'],
  publishers: ['星空工房', 'ゲームラボ東京', '月夜の音楽堂', 'ピクセルスタジオ', 'サクラ出版'],
  series: ['ファンタジー冒険記', '学園ラブコメ！', 'サイバーパンク2099'],
  tags: ['ファンタジー', 'ラブコメ', 'ASMR', 'RPG', '日常', 'ケモノ', 'SF']
} as const;

/** seed.ts に無い名前（候補の解決が「見つからない」側になる） */
export const NEW_NAMES = {
  creators: ['霧島ユウ', '月影すみれ', '天城ミナト', '白石ことは'],
  publishers: ['ひだまり堂', 'Circle Moon'],
  series: ['はじまりの森', '星屑メモリーズ'],
  tags: ['ゆるふわ', '百合', '雨の日', '夏祭り']
} as const;
