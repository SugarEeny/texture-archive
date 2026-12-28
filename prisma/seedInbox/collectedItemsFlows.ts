import { jstDay, jstIso } from './seedInboxDates';
import {
  SEED_SNS,
  SEED_STORES,
  SEED_SUBSCRIPTIONS,
  UNREGISTERED_SNS,
  UNREGISTERED_STORE,
  UNREGISTERED_SUBSCRIPTION
} from './seedInboxNames';
import type { Adder } from './collectedItemBuilder';

/** 同じ鍵の再投函（updated / kept）・attach 候補・記事・未登録サイト・定額支援 */
export function addFlowItems({ base, add, timed }: Adder): void {
  const [A, B, C] = SEED_STORES;
  const [SA, SB] = SEED_SUBSCRIPTIONS;
  const [SNS_A] = SEED_SNS;

  // updated になる組: 2 回目の collectedAt が新しく、中身も更新される（購入は無条件に後勝ち）
  add(A, 'SI-0009', ['updatedFirst', 'noPurchase'], 'created', 10, {
    title: '準備中のタイトル',
    primaryCreator: '佐藤花子',
    creators: [{ name: '佐藤花子', sourceRole: 'イラスト' }],
    price: 990,
    currency: 'JPY'
  });
  add(
    A,
    'SI-0009',
    ['updatedSecond', 'purchaseTimed'],
    'updated',
    2,
    {
      title: '朝焼けのあとで（完成版）',
      primaryCreator: '佐藤花子',
      creators: [{ name: '佐藤花子', sourceRole: 'イラスト' }],
      tagNames: ['ラブコメ'],
      price: 880,
      currency: 'JPY'
    },
    { purchase: timed(2, 880) }
  );

  // kept その 1: 2 回目の collectedAt が既存より古い（§4-1）
  add(B, 'SI-0010', ['keptOlderFirst', 'new'], 'created', 3, {
    title: '最新の姿のタイトル',
    primaryCreator: '山田太郎',
    creators: [{ name: '山田太郎', sourceRole: '漫画' }],
    price: 770,
    currency: 'JPY'
  });
  add(B, 'SI-0010', ['keptOlderSecond'], 'kept', 8, {
    title: '古い姿のタイトル（据え置かれる）',
    primaryCreator: '山田太郎',
    price: 660,
    currency: 'JPY'
  });

  // kept その 2: 新しいが missing 非空。既存が成功しているので壊れた姿では上書きしない（§4-2）
  add(C, 'SI-0011', ['keptBrokenFirst', 'new'], 'created', 5, {
    title: '改装前に取れた作品',
    primaryCreator: '鈴木一郎',
    creators: [{ name: '鈴木一郎', sourceRole: '作者' }],
    tagNames: ['SF'],
    price: 1210,
    currency: 'JPY'
  });
  add(
    C,
    'SI-0011',
    ['keptBrokenSecond', 'broken'],
    'kept',
    1,
    {},
    {
      missing: ['title', 'primaryCreator']
    }
  );

  // 後段で既存の作品へ attach する候補（タイトルは seed の作品と突き合わせて選ぶ）
  add(A, 'SI-0012', ['attachCandidate', 'new', 'noPurchase'], 'created', 9, {
    title: '取り込み済みにする作品その1',
    primaryCreator: '田中健太',
    creators: [{ name: '田中健太', sourceRole: '作者' }],
    tagNames: ['ファンタジー'],
    releaseDate: jstDay(base, 100),
    price: 1100,
    currency: 'JPY'
  });
  add(
    B,
    'SI-0013',
    ['attachCandidate', 'purchaseTimed'],
    'created',
    9,
    {
      title: '取り込み済みにする作品その2',
      primaryCreator: '渡辺凛',
      creators: [{ name: '渡辺凛', sourceRole: 'イラスト' }],
      releaseDate: jstDay(base, 110),
      price: 1540,
      currency: 'JPY'
    },
    { purchase: timed(9, 1400) }
  );

  // 記事本文: ファイル無しで記事の作品にする（§17）
  add(B, 'SI-0014', ['article', 'articleWork', 'noPurchase'], 'created', 4, {
    title: '制作の裏話と近況',
    primaryCreator: '霧島ユウ',
    creators: [{ name: '霧島ユウ', sourceRole: '著者' }],
    tagNames: ['日常'],
    releaseDate: jstDay(base, 6),
    articleBody:
      '## 近況\n\n今月は新作の制作に集中していました。\n\n- ネームが終わった\n- 彩色に入った\n\n詳しくは [公式ページ](https://example.com/news) へ。\n'
  });
  // 記事本文: 画像の束を参照する（束は後段で足す。§15）
  add(
    A,
    'SI-0015',
    ['article', 'noPurchase'],
    'created',
    4,
    {
      title: '設定資料ノート',
      primaryCreator: '月影すみれ',
      creators: [{ name: '月影すみれ', sourceRole: 'イラスト' }],
      description: 'キャラクター設定のメモ。',
      articleBody:
        '## キャラクター設定\n\n主人公の初期デザインです。\n\n![](ta:images/1)\n\n没になった案はこちら。\n\n![](ta:images/2)\n'
    },
    { filesLater: 'images' }
  );

  // Platform マスタに無いサイト（仮登録が作られる）
  add(
    UNREGISTERED_STORE,
    'NEW-0001',
    ['unregisteredSite', 'new', 'purchaseTimed'],
    'created',
    2,
    {
      title: '新しいサイトで見つけた作品',
      primaryCreator: '天城ミナト',
      creators: [{ name: '天城ミナト', sourceRole: '作者' }],
      tagNames: ['ゆるふわ'],
      price: 440,
      currency: 'JPY'
    },
    { purchase: timed(2, 440) }
  );
  add(
    UNREGISTERED_SUBSCRIPTION,
    'NEW-0002',
    ['unregisteredSite', 'requiredFee', 'noPurchase'],
    'created',
    2,
    {
      title: '未登録サブスクの限定イラスト',
      primaryCreator: '白石ことは',
      creators: [{ name: '白石ことは', sourceRole: 'イラスト' }],
      requiredFee: { amount: 500, currency: 'JPY' }
    }
  );

  // SNS の投稿。登録済みの SNS と、未登録の SNS サイト（仮登録の種別は申告の social_media）
  add(SNS_A, 'SNS-0001', ['new', 'noPurchase'], 'created', 2, {
    title: '今週のラフ絵まとめ',
    primaryCreator: '月影すみれ',
    creators: [{ name: '月影すみれ', sourceRole: 'イラスト' }],
    tagNames: ['日常', '雨の日'],
    releaseDate: jstDay(base, 2)
  });
  add(UNREGISTERED_SNS, 'NEW-0003', ['unregisteredSite', 'new', 'noPurchase'], 'created', 2, {
    title: '新しい SNS の投稿',
    primaryCreator: '霧島ユウ',
    creators: [{ name: '霧島ユウ', sourceRole: 'イラスト' }],
    tagNames: ['ゆるふわ']
  });

  // 定額支援の作品（登録済みのサブスク。限定公開の額で既定のプランが決まる）
  add(SA, 'SUB-0001', ['requiredFee', 'noPurchase', 'releasedAtTimed'], 'created', 3, {
    title: '今月の差分イラスト（500円プラン）',
    primaryCreator: '山田太郎',
    creators: [{ name: '山田太郎', sourceRole: 'イラスト' }],
    releaseDate: jstDay(base, 3),
    releasedAt: jstIso(base, 3, 20, 15),
    requiredFee: { amount: 500, currency: 'JPY' }
  });
  add(SB, 'SUB-0002', ['requiredFee', 'noPurchase'], 'created', 3, {
    title: '限定ボイスドラマ（1000円プラン）',
    primaryCreator: '佐藤花子',
    creators: [{ name: '佐藤花子', sourceRole: '声優' }],
    tagNames: ['ASMR'],
    requiredFee: { amount: 1000, currency: 'JPY' }
  });

  // サブスク種別のサイトで購入あり・サークル無し・代表者あり（購入の持ち主は作者になる）
  add(
    SA,
    'SUB-0003',
    ['subscriptionSitePurchase', 'purchaseTimed'],
    'created',
    2,
    {
      title: '単品購入の差分イラスト集',
      primaryCreator: '月影すみれ',
      creators: [{ name: '月影すみれ', sourceRole: 'イラスト' }],
      tagNames: ['日常'],
      releaseDate: jstDay(base, 12),
      price: 770,
      currency: 'JPY'
    },
    { purchase: timed(2, 770) }
  );
}
