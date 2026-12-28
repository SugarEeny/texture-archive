import { jstDay, jstIso } from './seedInboxDates';
import { SEED_STORES } from './seedInboxNames';
import type { Adder } from './collectedItemBuilder';

/** 作品形式ごとの普通の採録（購入あり / なし・時刻付き / 日付だけ）と壊れた採録 */
export function addWorkItems({ base, add, timed, dateOnly }: Adder): void {
  const [A, B, C, D] = SEED_STORES;

  // 漫画。seed にあるクリエイター・シリーズ・パブリッシャー・タグ。購入は時刻付き。世に出た日時も時刻付き
  add(
    A,
    'SI-0001',
    ['new', 'purchaseTimed', 'releasedAtTimed'],
    'created',
    1,
    {
      title: '星降る街のおしごと 第3巻',
      primaryCreator: '山田太郎',
      creators: [
        { name: '山田太郎', sourceRole: '漫画' },
        { name: '霧島ユウ', sourceRole: '原作' }
      ],
      publisher: '星空工房',
      publisherExternalId: 'pb-001',
      seriesName: 'ファンタジー冒険記',
      volNumber: 3,
      tagNames: ['ファンタジー', '日常', 'ゆるふわ'],
      releaseDate: jstDay(base, 20),
      releasedAt: jstIso(base, 20, 18, 0),
      price: 1320,
      currency: 'JPY',
      description: '星降る街で働く少女たちの日常を描く連作の第3巻。',
      ageRating: '全年齢',
      workFormat: '漫画'
    },
    { purchase: timed(1, 1188) }
  );

  // CG集。名前は全部 seed に無い
  add(
    A,
    'SI-0002',
    ['new', 'purchaseTimed'],
    'created',
    2,
    {
      title: '夏祭りの夜 CG集',
      primaryCreator: '月影すみれ',
      creators: [{ name: '月影すみれ', sourceRole: 'イラスト' }],
      publisher: 'ひだまり堂',
      seriesName: '星屑メモリーズ',
      volNumber: 1,
      tagNames: ['夏祭り', '百合'],
      releaseDate: jstDay(base, 30),
      price: 880,
      currency: 'JPY',
      ageRating: 'R18',
      workFormat: 'CG・イラスト'
    },
    { purchase: timed(2, 880) }
  );

  // 音声。購入なし
  add(B, 'SI-0003', ['new', 'noPurchase'], 'created', 3, {
    title: '雨音と一緒におやすみ',
    primaryCreator: '高橋美咲',
    creators: [
      { name: '高橋美咲', sourceRole: '声優' },
      { name: '天城ミナト', sourceRole: 'シナリオ' }
    ],
    publisher: '月夜の音楽堂',
    tagNames: ['ASMR', '雨の日'],
    releaseDate: jstDay(base, 12),
    price: 1100,
    currency: 'JPY',
    workFormat: 'ボイス・ASMR'
  });

  // 動画。購入は日付だけ（§23）
  add(
    B,
    'SI-0004',
    ['new', 'purchaseDateOnly'],
    'created',
    4,
    {
      title: 'アニメーションPV集 2026',
      primaryCreator: '鈴木一郎',
      creators: [{ name: '鈴木一郎', sourceRole: '監督' }],
      publisher: 'ピクセルスタジオ',
      tagNames: ['SF', 'アクション'],
      releaseDate: jstDay(base, 40),
      price: 2200,
      currency: 'JPY',
      workFormat: '動画'
    },
    { purchase: dateOnly(4, 1980) }
  );

  // 小説。購入は日付だけ。サークル名だけ seed にある
  add(
    D,
    'SI-0005',
    ['new', 'purchaseDateOnly'],
    'created',
    5,
    {
      title: '図書室の幽霊は笑わない',
      primaryCreator: '白石ことは',
      creators: [{ name: '白石ことは', sourceRole: '著者' }],
      publisher: 'サクラ出版',
      publisherExternalId: 'pb-301',
      seriesName: 'はじまりの森',
      volNumber: 1,
      tagNames: ['ミステリー', 'ノベル'],
      releaseDate: jstDay(base, 90),
      price: 660,
      currency: 'JPY',
      description: '放課後の図書室に現れる幽霊の正体を追う、短編ミステリー。',
      workFormat: '小説'
    },
    { purchase: dateOnly(5, 660) }
  );

  // ゲーム。購入なし
  add(C, 'SI-0006', ['new', 'noPurchase'], 'created', 6, {
    title: 'ケモノ農場物語',
    primaryCreator: '田中健太',
    creators: [
      { name: '田中健太', sourceRole: 'プログラム' },
      { name: '渡辺凛', sourceRole: 'イラスト' }
    ],
    publisher: 'ゲームラボ東京',
    tagNames: ['RPG', 'シミュレーション', 'ケモノ'],
    releaseDate: jstDay(base, 60),
    price: 1760,
    currency: 'JPY',
    workFormat: 'ゲーム'
  });

  // 壊れた採録（サイト改装で取れなくなった）
  add(
    D,
    'SI-0007',
    ['broken', 'noPurchase'],
    'created',
    7,
    {},
    {
      missing: ['title', 'creators', 'releaseDate']
    }
  );
  add(
    D,
    'SI-0008',
    ['broken', 'noPurchase'],
    'created',
    7,
    {
      title: 'タイトルだけ取れた作品',
      price: 550,
      currency: 'JPY'
    },
    { missing: ['primaryCreator', 'releaseDate', 'tagNames'] }
  );

  // 購入のみ価格が変わる（元値より安く買った）漫画
  add(
    D,
    'SI-0016',
    ['new', 'purchaseTimed'],
    'created',
    2,
    {
      title: '放課後ラブコメ劇場',
      primaryCreator: '高橋美咲',
      creators: [{ name: '高橋美咲', sourceRole: '漫画' }],
      publisher: 'サクラ出版',
      publisherExternalId: 'pb-301',
      seriesName: '学園ラブコメ！',
      volNumber: 2,
      tagNames: ['ラブコメ', '学園'],
      releaseDate: jstDay(base, 15),
      price: 1100,
      currency: 'JPY',
      workFormat: '漫画'
    },
    { purchase: timed(2, 990) }
  );
}
