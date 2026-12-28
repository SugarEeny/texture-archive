import { createDb } from '../server/helpers/prismaClient';
import { getConfig } from '../server/config/appConfig';
import { seedChildArticle, seedArticleSamples } from './seedArticles';
import { seedRelations } from './seedRelations';
import { createSeedFileSession } from './seedFiles/seedFileSession';
import { findFfmpeg } from './seedFiles/avGenerate';
import { clearInboxFiles, seedInbox, type SeedInboxSummary } from './seedInbox/runSeedInbox';
import { markArticleDirs } from './seedFiles/articleMarkers';
import {
  buildDocumentSpec,
  buildSeedFileSpec,
  buildVariantSpec,
  type SeedFileSpec
} from './seedFiles/seedFileSpec';
import { toAbsoluteContentPath } from '../server/helpers/storage/contentStorage';
import {
  CONTENT_TYPES,
  ARCHIVE_TYPES,
  archiveTypeAssignmentRows,
  MATURITY_RATINGS,
  CREATOR_TYPES,
  TAG_CATEGORIES
} from '../server/config/masterData';

const { dataDir, databasePath } = getConfig();
const prisma = createDb(`file:${databasePath}`);

/**
 * 開発用シード専用のダミープラットフォーム。
 *
 * Platform は新規インストール時に配らない（`server/config/masterData.ts` 参照）ので、
 * ここだけが定義の出所。**要素数・並び順・type は変えないこと** — 以降のデータ定義が
 * `platforms[0]` / `platformIdx` のように**添字で参照している**（約70箇所）。
 */
const SEED_PLATFORMS: { name: string; type: string }[] = [
  { name: 'サンプルストアA', type: 'purchase' }, // 0
  { name: 'サンプルストアB', type: 'purchase' }, // 1
  { name: 'サンプルストアC', type: 'purchase' }, // 2
  { name: 'サンプルストアD', type: 'purchase' }, // 3
  { name: 'サンプルサブスクA', type: 'subscription' }, // 4
  { name: 'サンプルサブスクB', type: 'subscription' }, // 5
  { name: 'サンプルサブスクC', type: 'subscription' }, // 6
  { name: 'サンプルSNSA', type: 'social_media' }, // 7
  { name: 'サンプルSNSB', type: 'social_media' }, // 8
  { name: 'サンプルSNSC', type: 'social_media' }, // 9
  { name: 'サンプルSNSD', type: 'social_media' } // 10
];

// ─── ヘルパー ──────────────────────────────────────────────
const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const randDate = (start: Date, end: Date) =>
  new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
const maybe = <T>(val: T, probability = 0.5): T | null =>
  Math.random() < probability ? val : null;

async function main() {
  console.log('Seeding database...');

  // 作品ファイル（prisma/seedFiles）。前回の seed が置いたフォルダ（目印付き）だけを先に片付ける。
  // SEED_FILES=0 なら DB の行だけを作る
  const seedFiles = createSeedFileSession();
  await seedFiles.cleanup(dataDir);

  // ── クリア（依存順） ──────────────────────────────────────
  // 取り込みの受け皿。Platform / Creator / Publisher の Cascade でも消えるが、順序に頼らず先に消す
  await prisma.collectedFileSet.deleteMany();
  await prisma.collectedPayeeCreator.deleteMany();
  await prisma.collectedSitePublisher.deleteMany();
  await prisma.collectedPayment.deleteMany();
  await prisma.collectedPlan.deleteMany();
  await prisma.collectedCreatorProfile.deleteMany();
  await prisma.collectedPublisherProfile.deleteMany();
  await prisma.collectedMetadata.deleteMany();
  await prisma.uploadTask.deleteMany();
  await prisma.contentBookmark.deleteMany();
  await prisma.contentProgress.deleteMany();
  await prisma.contentFile.deleteMany();
  await prisma.priceRecord.deleteMany();
  await prisma.contentRelation.deleteMany();
  await prisma.contentCreatorAssignment.deleteMany();
  await prisma.contentTagAssignment.deleteMany();
  await prisma.archiveTypeAssignment.deleteMany();
  await prisma.contentSocialMedia.deleteMany();
  await prisma.contentSubscription.deleteMany();
  await prisma.contentPurchase.deleteMany();
  await prisma.content.deleteMany();
  // 契約は plan / platform を FK: Restrict で参照するので、両者より先に消す
  await prisma.subscriptionContract.deleteMany();
  await prisma.subscriptionPlan.deleteMany();
  await prisma.tagRelation.deleteMany();
  await prisma.tag.deleteMany();
  await prisma.tagCategory.deleteMany();
  await prisma.publisher.deleteMany();
  await prisma.series.deleteMany();
  await prisma.creator.deleteMany();
  await prisma.platform.deleteMany();
  await prisma.maturityRating.deleteMany();
  await prisma.contentType.deleteMany();
  await prisma.archiveType.deleteMany();
  await prisma.creatorType.deleteMany();

  // ══════════════════════════════════════════════════════════
  // 1. マスターデータ
  // ══════════════════════════════════════════════════════════

  // マスタデータの定義は server/config/masterData.ts が唯一の出所。
  // 起動時ブートストラップ（masterDataBootstrap）と同じ値を使うことで、
  // 開発 DB と新規インストールで中身がずれないようにする
  await prisma.contentType.createMany({ data: CONTENT_TYPES });

  await prisma.archiveType.createMany({ data: ARCHIVE_TYPES });

  await prisma.archiveTypeAssignment.createMany({ data: archiveTypeAssignmentRows() });

  await prisma.maturityRating.createMany({ data: MATURITY_RATINGS });

  await prisma.creatorType.createMany({ data: CREATOR_TYPES });

  // 添字で参照するため定義順に作る（SEED_PLATFORMS のコメント参照）
  const platforms = [];
  for (const p of SEED_PLATFORMS) platforms.push(await prisma.platform.create({ data: p }));

  // Publishers
  const publishers = await Promise.all([
    prisma.publisher.create({ data: { name: '星空工房' } }),
    prisma.publisher.create({ data: { name: 'ゲームラボ東京' } }),
    prisma.publisher.create({ data: { name: '月夜の音楽堂' } }),
    prisma.publisher.create({ data: { name: 'ピクセルスタジオ' } }),
    prisma.publisher.create({ data: { name: '虹色エンタテインメント' } }),
    prisma.publisher.create({ data: { name: 'サクラ出版' } }),
    prisma.publisher.create({ data: { name: 'アクアマリン' } }),
    prisma.publisher.create({ data: { name: 'フォックスゲームス' } }),
    prisma.publisher.create({ data: { name: 'シルバーウィング' } }),
    prisma.publisher.create({ data: { name: 'クリムゾンサークル' } }),
    prisma.publisher.create({ data: { name: 'ブルースカイ制作' } }),
    prisma.publisher.create({ data: { name: 'ネオ・アトリエ' } })
  ]);

  // Series
  const seriesList = await Promise.all([
    prisma.series.create({ data: { title: 'ファンタジー冒険記' } }),
    prisma.series.create({ data: { title: '学園ラブコメ！' } }),
    prisma.series.create({ data: { title: 'ダークミステリー' } }),
    prisma.series.create({ data: { title: '異世界転生物語' } }),
    prisma.series.create({ data: { title: '魔法少女シリーズ' } }),
    prisma.series.create({ data: { title: '幽霊探偵クロノス' } }),
    prisma.series.create({ data: { title: 'サイバーパンク2099' } }),
    prisma.series.create({ data: { title: '聖戦士の詩' } }),
    prisma.series.create({ data: { title: '日常系ほのぼの' } }),
    prisma.series.create({ data: { title: '神話のかけら' } })
  ]);

  // Creators（成人向け: 佐藤花子・井上リリカ = あり / 坂本光 = なし / 他は未設定。
  // 取り込みの受け皿は佐藤花子へ adult: false を届けるので、比較表の「マスタに値あり」を確かめられる）
  const creators = await Promise.all([
    prisma.creator.create({ data: { name: '山田太郎' } }),
    prisma.creator.create({ data: { name: '佐藤花子', adult: true } }),
    prisma.creator.create({ data: { name: '鈴木一郎' } }),
    prisma.creator.create({ data: { name: '高橋美咲' } }),
    prisma.creator.create({ data: { name: '田中健太' } }),
    prisma.creator.create({ data: { name: '渡辺凛' } }),
    prisma.creator.create({ data: { name: '中村悠斗' } }),
    prisma.creator.create({ data: { name: '小林あかり' } }),
    prisma.creator.create({ data: { name: '加藤誠' } }),
    prisma.creator.create({ data: { name: '吉田夏音' } }),
    prisma.creator.create({ data: { name: '松本翔太' } }),
    prisma.creator.create({ data: { name: '井上リリカ', adult: true } }),
    prisma.creator.create({ data: { name: '木村竜也' } }),
    prisma.creator.create({ data: { name: '橋本はな' } }),
    prisma.creator.create({ data: { name: '山本素晴', distinguishingText: '作曲家' } }),
    prisma.creator.create({ data: { name: '山本素晴', distinguishingText: 'イラストレーター' } }),
    prisma.creator.create({ data: { name: '清水雅' } }),
    prisma.creator.create({ data: { name: '藤原遥' } }),
    prisma.creator.create({ data: { name: '岡田玲奈' } }),
    prisma.creator.create({ data: { name: '坂本光', adult: false } })
  ]);

  // ── TagCategories ──────────────────────────────────────────
  const tagCategories = [];
  for (const c of TAG_CATEGORIES) tagCategories.push(await prisma.tagCategory.create({ data: c }));
  const [catGenre, catAttr, catChar, catOther] = tagCategories;

  // ── Tags ──────────────────────────────────────────────────
  // ジャンル親タグ
  const tagFantasy = await prisma.tag.create({
    data: { title: 'ファンタジー', categoryId: catGenre.id }
  });
  const tagRomance = await prisma.tag.create({
    data: { title: 'ラブコメ', categoryId: catGenre.id }
  });
  const tagAction = await prisma.tag.create({
    data: { title: 'アクション', categoryId: catGenre.id }
  });
  const tagMystery = await prisma.tag.create({
    data: { title: 'ミステリー', categoryId: catGenre.id }
  });
  const tagSF = await prisma.tag.create({ data: { title: 'SF', categoryId: catGenre.id } });
  const tagHorror = await prisma.tag.create({ data: { title: 'ホラー', categoryId: catGenre.id } });
  const tagComedy = await prisma.tag.create({
    data: { title: 'コメディ', categoryId: catGenre.id }
  });
  const tagSliceLife = await prisma.tag.create({
    data: { title: '日常', categoryId: catGenre.id }
  });
  const tagIsekei = await prisma.tag.create({ data: { title: '異世界', categoryId: catGenre.id } });
  const tagSchool = await prisma.tag.create({ data: { title: '学園', categoryId: catGenre.id } });
  const tagAdventure = await prisma.tag.create({
    data: { title: '冒険', categoryId: catGenre.id }
  });
  const tagDrama = await prisma.tag.create({ data: { title: 'ドラマ', categoryId: catGenre.id } });

  // ファンタジーの子タグ（primaryParentId 付き）
  const tagDarkFantasy = await prisma.tag.create({
    data: { title: 'ダークファンタジー', categoryId: catGenre.id, primaryParentId: tagFantasy.id }
  });
  const tagHighFantasy = await prisma.tag.create({
    data: { title: 'ハイファンタジー', categoryId: catGenre.id, primaryParentId: tagFantasy.id }
  });
  // SFの子タグ
  const tagCyberpunk = await prisma.tag.create({
    data: { title: 'サイバーパンク', categoryId: catGenre.id, primaryParentId: tagSF.id }
  });
  const tagSpaceOpera = await prisma.tag.create({
    data: { title: 'スペースオペラ', categoryId: catGenre.id, primaryParentId: tagSF.id }
  });

  // TagRelations（ファンタジー ← ダークファンタジー）
  await prisma.tagRelation.createMany({
    data: [
      { parentId: tagFantasy.id, childId: tagDarkFantasy.id },
      { parentId: tagFantasy.id, childId: tagHighFantasy.id },
      { parentId: tagSF.id, childId: tagCyberpunk.id },
      { parentId: tagSF.id, childId: tagSpaceOpera.id }
    ]
  });

  // 属性タグ
  const tagASMR = await prisma.tag.create({ data: { title: 'ASMR', categoryId: catAttr.id } });
  const tagBL = await prisma.tag.create({ data: { title: 'BL', categoryId: catAttr.id } });
  const tagGL = await prisma.tag.create({ data: { title: 'GL', categoryId: catAttr.id } });
  const tagMoe = await prisma.tag.create({ data: { title: '萌え', categoryId: catAttr.id } });
  // 成人向けタグ（R18 の作品を見られない利用者には返らない）
  const tagEcchi = await prisma.tag.create({
    data: { title: 'えっち', categoryId: catAttr.id, adult: true }
  });
  const tagKemono = await prisma.tag.create({ data: { title: 'ケモノ', categoryId: catAttr.id } });
  const tagRPG = await prisma.tag.create({ data: { title: 'RPG', categoryId: catAttr.id } });
  const tagNovel = await prisma.tag.create({ data: { title: 'ノベル', categoryId: catAttr.id } });
  const tagSimul = await prisma.tag.create({
    data: { title: 'シミュレーション', categoryId: catAttr.id }
  });
  const tagPuzzle = await prisma.tag.create({ data: { title: 'パズル', categoryId: catAttr.id } });

  // キャラクタータグ
  const tagMahou = await prisma.tag.create({ data: { title: '魔法使い', categoryId: catChar.id } });
  const tagKishi = await prisma.tag.create({ data: { title: '騎士', categoryId: catChar.id } });
  const tagShinkan = await prisma.tag.create({ data: { title: '神官', categoryId: catChar.id } });
  const tagMaid = await prisma.tag.create({ data: { title: 'メイド', categoryId: catChar.id } });
  const tagNinja = await prisma.tag.create({ data: { title: '忍者', categoryId: catChar.id } });
  const tagShota = await prisma.tag.create({
    data: { title: 'ショタ', categoryId: catChar.id, adult: true }
  });

  // その他タグ
  const tagFree = await prisma.tag.create({ data: { title: '無料配布', categoryId: catOther.id } });
  const tagSale = await prisma.tag.create({ data: { title: 'セール', categoryId: catOther.id } });
  const tagComplete = await prisma.tag.create({ data: { title: '完結', categoryId: catOther.id } });
  const tagOngoing = await prisma.tag.create({
    data: { title: '連載中', categoryId: catOther.id }
  });
  // 成人向けの親を持つ、成人向けでない子。制限のある利用者には親の名前だけが伏せられる
  const tagIchaLove = await prisma.tag.create({
    data: { title: 'いちゃらぶ', categoryId: catAttr.id, primaryParentId: tagEcchi.id }
  });

  const allTags = [
    tagFantasy,
    tagRomance,
    tagAction,
    tagMystery,
    tagSF,
    tagHorror,
    tagComedy,
    tagSliceLife,
    tagIsekei,
    tagSchool,
    tagAdventure,
    tagDrama,
    tagDarkFantasy,
    tagHighFantasy,
    tagCyberpunk,
    tagSpaceOpera,
    tagASMR,
    tagBL,
    tagGL,
    tagMoe,
    tagEcchi,
    tagKemono,
    tagRPG,
    tagNovel,
    tagSimul,
    tagPuzzle,
    tagMahou,
    tagKishi,
    tagShinkan,
    tagMaid,
    tagNinja,
    tagShota,
    tagFree,
    tagSale,
    tagComplete,
    tagOngoing,
    tagIchaLove // 36
  ];

  // ── SubscriptionPlans ──────────────────────────────────────
  const subPlans = await Promise.all([
    prisma.subscriptionPlan.create({
      data: { name: 'アーリーアクセス', tier: 1, authorId: creators[18].id }
    }),
    prisma.subscriptionPlan.create({
      data: { name: 'プレミアム', tier: 2, authorId: creators[7].id }
    }),
    prisma.subscriptionPlan.create({
      data: { name: 'スタンダード', tier: 3, authorId: creators[10].id }
    }),
    prisma.subscriptionPlan.create({
      data: { name: 'ライトプラン', tier: 4, authorId: creators[4].id }
    })
  ]);

  // ── SubscriptionContracts（サブスクの支払い） ────────────────
  // 金額は作品ではなく契約が持つ（按分しない）。日付は **UTC 00:00 固定のカレンダー日**。
  // 時刻を持たせると統計の日境界（既定 JST 04:00）で課金日が前日へ落ち、
  // 課金月がまるごと 1 ヶ月ずれる（schema.prisma の SubscriptionContract の JSDoc 参照）
  const calendarDay = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  await Promise.all([
    // 継続中の月額
    prisma.subscriptionContract.create({
      data: {
        planId: subPlans[2].id,
        amount: 500,
        baseAmount: 500,
        cycle: 'monthly',
        startedAt: calendarDay('2026-01-15')
      }
    }),
    // 解約 → 間を空けて同じプランを再契約。planId に unique を張っていない理由がこれ
    prisma.subscriptionContract.create({
      data: {
        planId: subPlans[0].id,
        amount: 300,
        baseAmount: 300,
        cycle: 'monthly',
        startedAt: calendarDay('2025-03-01'),
        endedAt: calendarDay('2025-07-31'),
        note: '一度解約'
      }
    }),
    prisma.subscriptionContract.create({
      data: {
        planId: subPlans[0].id,
        amount: 500,
        baseAmount: 500,
        cycle: 'monthly',
        startedAt: calendarDay('2026-02-01'),
        note: '値上げ後に再契約'
      }
    }),
    // 年払い。月次グラフでは契約月に満額の棘が立つ（現金主義）
    prisma.subscriptionContract.create({
      data: {
        planId: subPlans[1].id,
        amount: 12000,
        baseAmount: 12000,
        cycle: 'yearly',
        startedAt: calendarDay('2026-03-01')
      }
    }),
    // プラットフォーム定額。planId ではなく platformId に付く
    prisma.subscriptionContract.create({
      data: {
        platformId: platforms[4].id,
        amount: 1000,
        baseAmount: 1000,
        cycle: 'monthly',
        startedAt: calendarDay('2026-04-01'),
        note: '見放題'
      }
    }),
    // 単発（バックナンバー一括購入）。期間を持たないので重複チェックの対象外
    prisma.subscriptionContract.create({
      data: {
        planId: subPlans[3].id,
        amount: 3000,
        baseAmount: 3000,
        cycle: 'once',
        startedAt: calendarDay('2026-05-10'),
        note: 'バックナンバー一括'
      }
    }),
    // 払い続けているのに新規取得も閲覧も無い想定（放置サブスク検知に出る）
    prisma.subscriptionContract.create({
      data: {
        planId: subPlans[3].id,
        amount: 800,
        baseAmount: 800,
        cycle: 'monthly',
        startedAt: calendarDay('2025-06-01'),
        note: '見直し候補'
      }
    })
  ]);

  // ══════════════════════════════════════════════════════════
  // 2. コンテンツデータ定義
  // ══════════════════════════════════════════════════════════

  type PurchaseContentDef = {
    title: string;
    platformIdx: number;
    contentTypeId: string;
    maturityRatingId: 'all' | 'r18';
    releaseDate: Date;
    score: number | null;
    /** 購入の持ち主。サークルか作者のどちらか 1 つ（排他） */
    publisherIdx?: number;
    authorIdx?: number;
    seriesIdx: number | null;
    volNumber?: number | null;
    paidPrice: number;
    listPrice?: number;
    currency?: string;
    paidAt: Date;
    tagIdxs: number[];
    creatorIdxs: Array<{ idx: number; typeId: string }>;
    fileCount?: number;
  };

  const D = (y: number, m: number, d: number) =>
    new Date(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);

  const purchaseDefs: PurchaseContentDef[] = [
    // ── 漫画 (manga) ──────────────────────────────────────
    {
      title: '冒険者の物語 Vol.1',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2023, 12, 1),
      score: 4,
      publisherIdx: 0,
      seriesIdx: 0,
      volNumber: 1,
      paidPrice: 880,
      paidAt: D(2024, 1, 15),
      // 全年齢の作品に成人向けタグ（20）とその子（36）を付け、伏せ方を確かめられるようにする
      tagIdxs: [0, 12, 26, 20, 36],
      creatorIdxs: [{ idx: 0, typeId: 'author' }],
      fileCount: 120
    },
    {
      title: '冒険者の物語 Vol.2',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 3, 1),
      score: 4,
      publisherIdx: 0,
      seriesIdx: 0,
      volNumber: 2,
      paidPrice: 880,
      paidAt: D(2024, 3, 10),
      tagIdxs: [0, 10, 34],
      creatorIdxs: [{ idx: 0, typeId: 'author' }],
      fileCount: 132
    },
    {
      title: '冒険者の物語 Vol.3',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 6, 1),
      score: 5,
      publisherIdx: 0,
      seriesIdx: 0,
      volNumber: 3,
      paidPrice: 880,
      paidAt: D(2024, 6, 5),
      tagIdxs: [0, 10, 34],
      creatorIdxs: [{ idx: 0, typeId: 'author' }],
      fileCount: 145
    },
    {
      title: '学園ラブコメ！第1巻',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 1, 20),
      score: 3,
      publisherIdx: 5,
      seriesIdx: 1,
      paidPrice: 660,
      paidAt: D(2024, 2, 1),
      tagIdxs: [1, 9, 19],
      creatorIdxs: [{ idx: 1, typeId: 'author' }],
      fileCount: 180
    },
    {
      title: '学園ラブコメ！第2巻',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 4, 20),
      score: 3,
      publisherIdx: 5,
      seriesIdx: 1,
      paidPrice: 660,
      paidAt: D(2024, 5, 1),
      tagIdxs: [1, 9, 19],
      creatorIdxs: [{ idx: 1, typeId: 'author' }],
      fileCount: 192
    },
    {
      title: '幽霊探偵クロノス 第1話',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2023, 11, 5),
      score: 5,
      publisherIdx: 9,
      seriesIdx: 5,
      paidPrice: 550,
      paidAt: D(2023, 11, 10),
      tagIdxs: [3, 5, 35],
      creatorIdxs: [
        { idx: 6, typeId: 'author' },
        { idx: 7, typeId: 'illust' }
      ],
      fileCount: 60
    },
    {
      title: '幽霊探偵クロノス 第2話',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 1, 5),
      score: 5,
      publisherIdx: 9,
      seriesIdx: 5,
      paidPrice: 550,
      paidAt: D(2024, 1, 8),
      tagIdxs: [3, 5, 35],
      creatorIdxs: [
        { idx: 6, typeId: 'author' },
        { idx: 7, typeId: 'illust' }
      ],
      fileCount: 64
    },
    {
      title: 'ダークファンタジー絵巻',
      platformIdx: 1,
      contentTypeId: 'manga',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 2, 14),
      score: 4,
      publisherIdx: 9,
      seriesIdx: null,
      paidPrice: 1100,
      paidAt: D(2024, 2, 20),
      tagIdxs: [12, 20, 27],
      creatorIdxs: [{ idx: 12, typeId: 'author' }],
      fileCount: 88
    },
    {
      title: '異世界転生物語 序章',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 10),
      score: 2,
      publisherIdx: 5,
      seriesIdx: 3,
      paidPrice: 770,
      paidAt: D(2024, 5, 15),
      tagIdxs: [8, 10, 35],
      creatorIdxs: [{ idx: 2, typeId: 'author' }],
      fileCount: 96
    },
    {
      title: '魔法少女マジカルスター',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 7, 1),
      score: null,
      publisherIdx: 4,
      seriesIdx: 4,
      paidPrice: 550,
      paidAt: D(2024, 7, 5),
      tagIdxs: [26, 19, 35],
      creatorIdxs: [{ idx: 3, typeId: 'author' }],
      fileCount: 75
    },
    {
      title: 'サイバーパンク2099: 序',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2023, 9, 15),
      score: 4,
      publisherIdx: 10,
      seriesIdx: 6,
      paidPrice: 990,
      paidAt: D(2023, 9, 20),
      tagIdxs: [4, 14, 11],
      creatorIdxs: [
        { idx: 11, typeId: 'author' },
        { idx: 14, typeId: 'music' }
      ],
      fileCount: 110
    },
    {
      title: '忍者伝説：影の一族',
      platformIdx: 1,
      contentTypeId: 'manga',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 8, 1),
      score: 3,
      publisherIdx: 8,
      seriesIdx: null,
      paidPrice: 1320,
      paidAt: D(2024, 8, 10),
      tagIdxs: [2, 29, 20],
      creatorIdxs: [{ idx: 13, typeId: 'author' }],
      fileCount: 102
    },
    // ── ゲーム風（その他ファイル: files）。zip を 1 つ持つ ─────────────
    {
      title: 'ダンジョン探索RPG：深淵の迷宮',
      platformIdx: 2,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2024, 1, 10),
      score: 5,
      publisherIdx: 1,
      seriesIdx: null,
      paidPrice: 2980,
      paidAt: D(2024, 2, 20),
      tagIdxs: [22, 0, 10],
      creatorIdxs: [
        { idx: 4, typeId: 'scenario' },
        { idx: 14, typeId: 'music' }
      ]
    },
    {
      title: '学園恋愛シミュレーター2024',
      platformIdx: 0,
      contentTypeId: 'files',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 4, 1),
      score: 4,
      publisherIdx: 1,
      seriesIdx: 1,
      paidPrice: 3300,
      paidAt: D(2024, 4, 5),
      tagIdxs: [1, 9, 23],
      creatorIdxs: [
        { idx: 5, typeId: 'scenario' },
        { idx: 8, typeId: 'illust' },
        { idx: 16, typeId: 'music' }
      ]
    },
    {
      title: '魔王城シミュレーション',
      platformIdx: 2,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2023, 11, 1),
      score: 3,
      publisherIdx: 7,
      seriesIdx: null,
      paidPrice: 1980,
      paidAt: D(2023, 12, 1),
      tagIdxs: [0, 24, 6],
      creatorIdxs: [
        { idx: 9, typeId: 'scenario' },
        { idx: 15, typeId: 'illust' }
      ]
    },
    {
      title: 'ミステリーノベル：消えた探偵',
      platformIdx: 0,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2024, 3, 20),
      score: 5,
      publisherIdx: 6,
      seriesIdx: 2,
      paidPrice: 1540,
      paidAt: D(2024, 4, 1),
      tagIdxs: [3, 23, 11],
      creatorIdxs: [
        { idx: 17, typeId: 'scenario' },
        { idx: 7, typeId: 'illust' }
      ]
    },
    {
      title: 'パズルアドベンチャー：星の迷宮',
      platformIdx: 2,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2024, 6, 15),
      score: 4,
      publisherIdx: 1,
      seriesIdx: null,
      paidPrice: 1280,
      paidAt: D(2024, 7, 1),
      tagIdxs: [25, 10, 6],
      creatorIdxs: [{ idx: 18, typeId: 'scenario' }]
    },
    {
      title: '神話の戦士 ～聖戦士の詩～',
      platformIdx: 0,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2023, 8, 10),
      score: null,
      publisherIdx: 11,
      seriesIdx: 7,
      paidPrice: 4400,
      paidAt: D(2023, 9, 1),
      tagIdxs: [0, 2, 27],
      creatorIdxs: [
        { idx: 0, typeId: 'scenario' },
        { idx: 14, typeId: 'music' }
      ]
    },
    {
      title: '恋するAI少女',
      platformIdx: 0,
      contentTypeId: 'files',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 9, 1),
      score: 4,
      publisherIdx: 4,
      seriesIdx: null,
      paidPrice: 2640,
      paidAt: D(2024, 9, 5),
      tagIdxs: [4, 19, 20],
      creatorIdxs: [
        { idx: 1, typeId: 'scenario' },
        { idx: 3, typeId: 'illust' }
      ]
    },
    {
      title: 'ホラー脱出ゲーム：廃病院',
      platformIdx: 2,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2024, 10, 31),
      score: 3,
      publisherIdx: 6,
      seriesIdx: null,
      paidPrice: 880,
      paidAt: D(2024, 11, 1),
      tagIdxs: [5, 3, 11],
      creatorIdxs: [{ idx: 12, typeId: 'scenario' }]
    },
    // ── 音声作品 (voice) ──────────────────────────────────────
    {
      title: '癒しのASMR音声パック',
      platformIdx: 0,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2024, 2, 14),
      score: 3,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 1320,
      paidAt: D(2024, 3, 5),
      tagIdxs: [16, 19, 7],
      creatorIdxs: [{ idx: 10, typeId: 'voice' }],
      fileCount: 5
    },
    {
      title: 'ヒーリングボイス：森の囁き',
      platformIdx: 0,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 5),
      score: 4,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 990,
      paidAt: D(2024, 5, 10),
      tagIdxs: [16, 7],
      creatorIdxs: [
        { idx: 10, typeId: 'voice' },
        { idx: 11, typeId: 'voice' }
      ],
      fileCount: 3
    },
    {
      title: '魔法少女ラジオドラマ Vol.1',
      platformIdx: 0,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2023, 12, 25),
      score: 5,
      publisherIdx: 4,
      seriesIdx: 4,
      paidPrice: 1650,
      paidAt: D(2024, 1, 5),
      tagIdxs: [0, 26, 16],
      creatorIdxs: [
        { idx: 11, typeId: 'voice' },
        { idx: 9, typeId: 'voice' }
      ],
      fileCount: 4
    },
    {
      title: '耳かきASMR ～妹のお世話～',
      platformIdx: 0,
      contentTypeId: 'voice',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 8, 15),
      score: 4,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 1980,
      paidAt: D(2024, 8, 20),
      tagIdxs: [16, 20, 27],
      creatorIdxs: [{ idx: 10, typeId: 'voice' }],
      fileCount: 6
    },
    {
      title: 'ホラーボイスドラマ：呪われた館',
      platformIdx: 0,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2024, 10, 15),
      score: 2,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 880,
      paidAt: D(2024, 10, 20),
      tagIdxs: [5, 3, 16],
      creatorIdxs: [{ idx: 11, typeId: 'voice' }],
      fileCount: 3
    },
    {
      title: 'バイノーラル音声：夏の夜',
      platformIdx: 3,
      contentTypeId: 'voice',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 7, 20),
      score: null,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 1100,
      paidAt: D(2024, 7, 25),
      tagIdxs: [16, 20],
      creatorIdxs: [{ idx: 3, typeId: 'voice' }],
      fileCount: 2
    },
    // ── 動画 (video) ──────────────────────────────────────────
    {
      title: '魔法少女アニメ OVA Vol.1',
      platformIdx: 1,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 3, 3),
      score: 4,
      publisherIdx: 4,
      seriesIdx: 4,
      paidPrice: 1980,
      paidAt: D(2024, 3, 5),
      tagIdxs: [0, 26, 2],
      creatorIdxs: [{ idx: 3, typeId: 'author' }],
      fileCount: 2
    },
    {
      title: 'サイバーパンク短編映画',
      platformIdx: 1,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 6, 1),
      score: 5,
      publisherIdx: 10,
      seriesIdx: 6,
      paidPrice: 1540,
      paidAt: D(2024, 6, 5),
      tagIdxs: [4, 14, 11],
      creatorIdxs: [
        { idx: 16, typeId: 'author' },
        { idx: 14, typeId: 'music' }
      ],
      fileCount: 1
    },
    {
      title: 'ホラー実写動画集 ～廃墟探訪～',
      platformIdx: 1,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 10, 20),
      score: 3,
      publisherIdx: 10,
      seriesIdx: null,
      paidPrice: 1100,
      paidAt: D(2024, 10, 25),
      tagIdxs: [5, 11],
      creatorIdxs: [{ idx: 19, typeId: 'author' }],
      fileCount: 3
    },
    {
      title: '料理チュートリアル動画 全20回',
      platformIdx: 3,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 1, 1),
      score: null,
      publisherIdx: 10,
      seriesIdx: null,
      paidPrice: 2200,
      paidAt: D(2024, 1, 15),
      tagIdxs: [7, 33],
      creatorIdxs: [{ idx: 17, typeId: 'author' }],
      fileCount: 20
    },
    // 動作確認用。HEVC / mkv で必ず変換（HLS）を通る（seedFileSpec の HEVC_VIDEO_TITLE）
    {
      title: 'HEVC変換確認用 動画',
      platformIdx: 1,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 11, 1),
      score: null,
      publisherIdx: 10,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2024, 11, 1),
      tagIdxs: [],
      creatorIdxs: [{ idx: 17, typeId: 'author' }],
      fileCount: 1
    },
    // 動作確認用。1080p / 4K・2 分・実際の作品に近いビットレート（seedFileSpec の HIRES_VIDEO）。
    // iPhone の quota・メモリと、区間ループの重さを見る
    {
      title: '1080p確認用 動画',
      platformIdx: 1,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 11, 2),
      score: null,
      publisherIdx: 10,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2024, 11, 2),
      tagIdxs: [],
      creatorIdxs: [{ idx: 17, typeId: 'author' }],
      fileCount: 1
    },
    {
      title: '4K確認用 動画',
      platformIdx: 1,
      contentTypeId: 'video',
      maturityRatingId: 'all',
      releaseDate: D(2024, 11, 3),
      score: null,
      publisherIdx: 10,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2024, 11, 3),
      tagIdxs: [],
      creatorIdxs: [{ idx: 17, typeId: 'author' }],
      fileCount: 1
    },
    // ── CG集 (cg) ────────────────────────────────────────────
    {
      title: '美少女CG集 ～春の庭～',
      platformIdx: 1,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 3, 1),
      score: null,
      publisherIdx: 3,
      seriesIdx: null,
      paidPrice: 990,
      paidAt: D(2024, 3, 10),
      tagIdxs: [19, 20, 27],
      creatorIdxs: [{ idx: 7, typeId: 'illust' }],
      fileCount: 80
    },
    {
      title: 'ファンタジーCG集 聖騎士の戦い',
      platformIdx: 1,
      contentTypeId: 'cg',
      maturityRatingId: 'all',
      releaseDate: D(2023, 10, 15),
      score: 4,
      publisherIdx: 3,
      seriesIdx: null,
      paidPrice: 1320,
      paidAt: D(2023, 11, 1),
      tagIdxs: [0, 27, 2],
      creatorIdxs: [
        { idx: 7, typeId: 'illust' },
        { idx: 8, typeId: 'illust' }
      ],
      fileCount: 56
    },
    {
      title: 'ケモノCG集 ～もふもふの楽園～',
      platformIdx: 0,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 9, 10),
      score: 3,
      publisherIdx: 3,
      seriesIdx: null,
      paidPrice: 1100,
      paidAt: D(2024, 9, 15),
      tagIdxs: [21, 20, 19],
      creatorIdxs: [{ idx: 8, typeId: 'illust' }],
      fileCount: 68
    },
    {
      title: '日常系CG集 ～メイドのいる生活～',
      platformIdx: 1,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 5, 20),
      score: 5,
      publisherIdx: 3,
      seriesIdx: null,
      paidPrice: 1650,
      paidAt: D(2024, 5, 25),
      tagIdxs: [7, 28, 20],
      creatorIdxs: [{ idx: 13, typeId: 'illust' }],
      fileCount: 95
    },
    {
      title: '魔法少女CG集 完全版',
      platformIdx: 1,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 11, 1),
      score: null,
      publisherIdx: 3,
      seriesIdx: 4,
      paidPrice: 2200,
      paidAt: D(2024, 11, 5),
      tagIdxs: [0, 26, 20],
      creatorIdxs: [
        { idx: 7, typeId: 'illust' },
        { idx: 15, typeId: 'illust' }
      ],
      fileCount: 120
    },
    // ── オーディオ (audio) ───────────────────────────────────
    {
      title: 'BGMパック：RPG冒険編 Vol.1',
      platformIdx: 3,
      contentTypeId: 'audio',
      maturityRatingId: 'all',
      releaseDate: D(2023, 7, 1),
      score: 5,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 1980,
      paidAt: D(2023, 8, 1),
      tagIdxs: [22, 0, 33],
      creatorIdxs: [{ idx: 14, typeId: 'music' }],
      fileCount: 15
    },
    {
      title: 'BGMパック：ホラー恐怖の音 Vol.1',
      platformIdx: 3,
      contentTypeId: 'audio',
      maturityRatingId: 'all',
      releaseDate: D(2024, 10, 1),
      score: 4,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 1320,
      paidAt: D(2024, 10, 5),
      tagIdxs: [5, 33],
      creatorIdxs: [{ idx: 16, typeId: 'music' }],
      fileCount: 12
    },
    {
      title: 'アンビエントBGM：宇宙の彼方',
      platformIdx: 3,
      contentTypeId: 'audio',
      maturityRatingId: 'all',
      releaseDate: D(2024, 4, 10),
      score: null,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 880,
      paidAt: D(2024, 4, 15),
      tagIdxs: [4, 33],
      creatorIdxs: [{ idx: 19, typeId: 'music' }],
      fileCount: 8
    },
    // ── サンプルストアD購入 ──────────────────────────────────
    {
      title: 'ドット絵素材集 ファンタジー',
      platformIdx: 3,
      contentTypeId: 'image',
      maturityRatingId: 'all',
      releaseDate: D(2024, 2, 1),
      score: 4,
      publisherIdx: 11,
      seriesIdx: null,
      paidPrice: 1100,
      paidAt: D(2024, 2, 10),
      tagIdxs: [0, 22, 33],
      creatorIdxs: [{ idx: 18, typeId: 'illust' }],
      fileCount: 50
    },
    {
      title: 'ゲームUI素材パック',
      platformIdx: 3,
      contentTypeId: 'image',
      maturityRatingId: 'all',
      releaseDate: D(2024, 6, 10),
      score: 3,
      publisherIdx: 11,
      seriesIdx: null,
      paidPrice: 660,
      paidAt: D(2024, 6, 15),
      tagIdxs: [22, 33],
      creatorIdxs: [{ idx: 18, typeId: 'illust' }],
      fileCount: 30
    },
    // 確認用: BMP のページを持つ「画像」作品（拡張子 .bmp の表示・変換の確認）
    {
      title: 'BMP形式ページ確認用 画像集',
      platformIdx: 3,
      contentTypeId: 'image',
      maturityRatingId: 'all',
      releaseDate: D(2024, 7, 1),
      score: null,
      publisherIdx: 11,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2024, 7, 5),
      tagIdxs: [33],
      creatorIdxs: [{ idx: 18, typeId: 'illust' }],
      fileCount: 6
    },
    // 確認用: zip を 2 つ持つ「その他ファイル」（中は画像以外。files だけが書庫を複数持てる）
    {
      title: '配布ツール詰め合わせ（zip 2 つ）',
      platformIdx: 3,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2024, 7, 2),
      score: null,
      publisherIdx: 11,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2024, 7, 6),
      tagIdxs: [33],
      creatorIdxs: [{ idx: 18, typeId: 'illust' }],
      fileCount: 2
    },
    // ── 削除済みコンテンツ（ゴミ箱テスト用） ──────────────────
    {
      title: '削除済み漫画：試し読み版',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2023, 6, 1),
      score: null,
      publisherIdx: 5,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2023, 6, 5),
      tagIdxs: [35],
      creatorIdxs: [{ idx: 2, typeId: 'author' }],
      fileCount: 30
    },
    {
      title: '削除済みゲーム：デモ版',
      platformIdx: 2,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2023, 5, 1),
      score: 1,
      publisherIdx: 1,
      seriesIdx: null,
      paidPrice: 0,
      paidAt: D(2023, 5, 5),
      tagIdxs: [35],
      creatorIdxs: [{ idx: 4, typeId: 'scenario' }]
    },
    {
      title: '削除済み音声：旧バージョン',
      platformIdx: 0,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2023, 4, 1),
      score: 2,
      publisherIdx: 2,
      seriesIdx: null,
      paidPrice: 550,
      paidAt: D(2023, 4, 5),
      tagIdxs: [16],
      creatorIdxs: [{ idx: 10, typeId: 'voice' }],
      fileCount: 2
    },
    // ── 作者から買った単品（サークルではなく作者が持ち主） ──────────
    {
      title: '雨の日のスケッチ集',
      platformIdx: 0,
      contentTypeId: 'cg',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 10),
      score: 4,
      authorIdx: 3,
      seriesIdx: null,
      paidPrice: 660,
      paidAt: D(2024, 5, 12),
      tagIdxs: [0],
      creatorIdxs: [],
      fileCount: 24
    },
    {
      title: 'ほのぼの日記 Vol.1',
      platformIdx: 0,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 8, 20),
      score: 3,
      authorIdx: 5,
      seriesIdx: 8,
      volNumber: 1,
      paidPrice: 550,
      paidAt: D(2024, 8, 22),
      tagIdxs: [0],
      creatorIdxs: [],
      fileCount: 40
    }
  ];

  // ── 購入コンテンツ作成 ──────────────────────────────────────
  const purchaseContentIds: number[] = [];
  const deletedTitles = new Set([
    '削除済み漫画：試し読み版',
    '削除済みゲーム：デモ版',
    '削除済み音声：旧バージョン'
  ]);
  const deletedAt = new Date('2024-01-01T00:00:00Z');

  for (const def of purchaseDefs) {
    const isDeleted = deletedTitles.has(def.title);
    const content = await prisma.content.create({
      data: {
        title: def.title,
        platformId: platforms[def.platformIdx].id,
        contentTypeId: def.contentTypeId,
        maturityRatingId: def.maturityRatingId,
        releaseDate: def.releaseDate,
        score: def.score,
        volNumber: def.volNumber ?? null,
        seriesId: def.seriesIdx !== null ? seriesList[def.seriesIdx].id : null,
        createdAt: randDate(def.releaseDate, new Date()),
        deletedAt: isDeleted ? deletedAt : null,
        accessedAt: maybe(randDate(def.paidAt, new Date()), 0.6)
      }
    });
    purchaseContentIds.push(content.id);

    // ContentPurchase
    await prisma.contentPurchase.create({
      data: {
        contentId: content.id,
        // 排他: サークルか作者のどちらか（purchaseOwner.ts と同じ規則）
        publisherId: def.publisherIdx != null ? publishers[def.publisherIdx].id : null,
        authorId: def.authorIdx != null ? creators[def.authorIdx].id : null
      }
    });

    // PriceRecord: paid
    if (def.paidPrice > 0) {
      await prisma.priceRecord.create({
        data: {
          contentId: content.id,
          priceType: 'paid',
          price: def.paidPrice,
          currency: def.currency ?? 'JPY',
          acquiredAt: def.paidAt
        }
      });
    }
    // PriceRecord: list（定価）を半数程度で追加
    if (def.listPrice) {
      await prisma.priceRecord.create({
        data: {
          contentId: content.id,
          priceType: 'list',
          price: def.listPrice,
          currency: def.currency ?? 'JPY',
          acquiredAt: def.paidAt
        }
      });
    } else if (Math.random() < 0.4 && def.paidPrice > 0) {
      await prisma.priceRecord.create({
        data: {
          contentId: content.id,
          priceType: 'list',
          price: def.paidPrice + randInt(100, 500),
          currency: 'JPY',
          acquiredAt: def.paidAt
        }
      });
    }

    // CreatorAssignments
    const usedPairs = new Set<string>();
    // 購入の作者は author ロールでクレジットにも入る（作成 API と同じ）
    const credits =
      def.authorIdx != null
        ? [...def.creatorIdxs, { idx: def.authorIdx, typeId: 'author' }]
        : def.creatorIdxs;
    for (const c of credits) {
      const key = `${creators[c.idx].id}:${c.typeId}`;
      if (!usedPairs.has(key)) {
        usedPairs.add(key);
        await prisma.contentCreatorAssignment.create({
          data: {
            contentId: content.id,
            creatorId: creators[c.idx].id,
            creatorTypeId: c.typeId
          }
        });
      }
    }

    // TagAssignments
    const usedTagIds = new Set<number>();
    for (const ti of def.tagIdxs) {
      const tag = allTags[ti];
      if (tag && !usedTagIds.has(tag.id)) {
        usedTagIds.add(tag.id);
        await prisma.contentTagAssignment.create({
          data: { contentId: content.id, tagId: tag.id }
        });
      }
    }

    // 作品ファイル（実ファイルと ContentFile 行は下の flush でまとめて作る）
    const fileSpec = buildSeedFileSpec(def);
    if (fileSpec) seedFiles.add(content.id, fileSpec);

    // 紹介文（Content.description）。段落は空行で区切られ、強調やリンクも使える Markdown
    const hasPages = ['manga', 'cg', 'image'].includes(def.contentTypeId) && !!def.fileCount;
    const descCover = hasPages ? '\n\n![表紙](ta:page/1)\n' : '';
    await prisma.content.update({
      where: { id: content.id },
      data: {
        description: `## あらすじ\n\n${def.title} の紹介文サンプルです。段落は空行で区切られ、**強調**や[リンク](https://example.com)も使えます。${descCover}\n### 収録内容\n\n- 本編\n- おまけ\n`
      }
    });
  }

  // 購入の作品のファイルを置く。下の進捗は実ファイルの長さ（ContentFile.length）を読む
  await seedFiles.flush(prisma, dataDir);

  // ── ContentProgress（進捗パターン） ───────────────────────

  // 進捗・ブックマークはユーザー単位のデータなので所有者が要る。
  // seed でこのユーザーを作ると users が1件以上になるため、起動時の runAuthBootstrap は
  // セットアップトークンを発行しない（= web の /setup は開かない）。パスワードは
  // プレースホルダのままログインできないので `npm run auth:reset` で設定すること
  const seedAdmin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: 'seed-placeholder-run-auth-reset',
      role: 'admin'
    }
  });
  const seedUserId = seedAdmin.id;

  // 漫画「冒険者の物語 Vol.1」: 45% 進行中
  const mangaVol1Id = purchaseContentIds[0];
  await prisma.contentProgress.upsert({
    where: {
      userId_contentId_fileIndex: { userId: seedUserId, contentId: mangaVol1Id, fileIndex: 0 }
    },
    update: { position: 54, isFinished: false },
    create: {
      userId: seedUserId,
      contentId: mangaVol1Id,
      fileIndex: 0,
      position: 54,
      isFinished: false,
      comment: '面白い展開！'
    }
  });

  // 漫画「冒険者の物語 Vol.2」: 完了
  const mangaVol2Id = purchaseContentIds[1];
  await prisma.contentProgress.upsert({
    where: {
      userId_contentId_fileIndex: { userId: seedUserId, contentId: mangaVol2Id, fileIndex: 0 }
    },
    update: { position: 132, isFinished: true },
    create: {
      userId: seedUserId,
      contentId: mangaVol2Id,
      fileIndex: 0,
      position: 132,
      isFinished: true
    }
  });

  // 音声「癒しのASMR音声パック」: 2/5完了、3トラック目途中
  const voiceIdx = purchaseDefs.findIndex((d) => d.title === '癒しのASMR音声パック');
  if (voiceIdx >= 0) {
    const voiceId = purchaseContentIds[voiceIdx];
    const voiceFiles = await prisma.contentFile.findMany({
      where: { contentId: voiceId },
      orderBy: { fileIndex: 'asc' }
    });
    for (let i = 0; i < voiceFiles.length; i++) {
      const f = voiceFiles[i];
      if (i < 2) {
        await prisma.contentProgress.create({
          data: {
            userId: seedUserId,
            contentId: voiceId,
            fileIndex: i,
            position: f.length ?? 0,
            isFinished: true
          }
        });
      } else if (i === 2) {
        await prisma.contentProgress.create({
          data: {
            userId: seedUserId,
            contentId: voiceId,
            fileIndex: i,
            position: Math.floor((f.length ?? 0) * 0.4),
            isFinished: false
          }
        });
        break;
      }
    }
  }

  // CG集「美少女CG集 ～春の庭～」: 全ページ完了
  const cgIdx = purchaseDefs.findIndex((d) => d.title === '美少女CG集 ～春の庭～');
  if (cgIdx >= 0) {
    const cgId = purchaseContentIds[cgIdx];
    const cgFile = await prisma.contentFile.findFirst({ where: { contentId: cgId } });
    if (cgFile) {
      await prisma.contentProgress.create({
        data: {
          userId: seedUserId,
          contentId: cgId,
          fileIndex: 0,
          position: cgFile.length ?? 80,
          isFinished: true
        }
      });
    }
  }

  // 漫画「幽霊探偵クロノス」: ページ途中
  const kronosIdx = purchaseDefs.findIndex((d) => d.title === '幽霊探偵クロノス 第1話');
  if (kronosIdx >= 0) {
    const kronosId = purchaseContentIds[kronosIdx];
    await prisma.contentProgress.upsert({
      where: {
        userId_contentId_fileIndex: { userId: seedUserId, contentId: kronosId, fileIndex: 0 }
      },
      update: { position: 23, isFinished: false },
      create: {
        userId: seedUserId,
        contentId: kronosId,
        fileIndex: 0,
        position: 23,
        isFinished: false,
        comment: '謎が深まる'
      }
    });
  }

  // ── ContentBookmarks ──────────────────────────────────────
  await prisma.contentBookmark.create({
    data: {
      userId: seedUserId,
      contentId: mangaVol1Id,
      fileIndex: 0,
      positionStart: 30,
      positionEnd: 35,
      comment: '神シーン！ここは保存したい'
    }
  });
  await prisma.contentBookmark.create({
    data: {
      userId: seedUserId,
      contentId: mangaVol1Id,
      fileIndex: 0,
      positionStart: 80,
      positionEnd: null,
      comment: '読み返す'
    }
  });
  if (voiceIdx >= 0) {
    const voiceId = purchaseContentIds[voiceIdx];
    await prisma.contentBookmark.create({
      data: {
        userId: seedUserId,
        contentId: voiceId,
        fileIndex: 0,
        positionStart: 45000,
        positionEnd: 90000,
        comment: 'お気に入りパート'
      }
    });
  }

  // ══════════════════════════════════════════════════════════
  // 3. サブスクリプションコンテンツ
  // ══════════════════════════════════════════════════════════

  type SubContentDef = {
    title: string;
    platformIdx: number;
    contentTypeId: string;
    maturityRatingId: 'all' | 'r18';
    releaseDate: Date;
    score: number | null;
    authorIdx: number;
    planIdx: number;
    tagIdxs: number[];
    fileCount?: number;
    seriesIdx?: number | null;
    volNumber?: number | null;
  };

  const subDefs: SubContentDef[] = [
    {
      title: 'サブスク限定イラスト月報 2024年1月',
      platformIdx: 4,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 1, 31),
      score: 4,
      authorIdx: 7,
      planIdx: 1,
      tagIdxs: [19, 20],
      fileCount: 12
    },
    {
      title: 'サブスク限定イラスト月報 2024年2月',
      platformIdx: 4,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 2, 29),
      score: 4,
      authorIdx: 7,
      planIdx: 1,
      tagIdxs: [19, 20],
      fileCount: 14
    },
    {
      title: 'サブスク限定イラスト月報 2024年3月',
      platformIdx: 4,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2024, 3, 31),
      score: 5,
      authorIdx: 7,
      planIdx: 1,
      tagIdxs: [19, 20, 26],
      fileCount: 16
    },
    {
      title: 'サブスク限定ボイスドラマ 第1話',
      platformIdx: 5,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2024, 4, 5),
      score: null,
      authorIdx: 10,
      planIdx: 2,
      tagIdxs: [16, 23],
      fileCount: 1
    },
    {
      title: 'サブスク限定ボイスドラマ 第2話',
      platformIdx: 5,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 5),
      score: 3,
      authorIdx: 10,
      planIdx: 2,
      tagIdxs: [16, 23],
      fileCount: 1
    },
    {
      title: 'サブスク限定ボイスドラマ 第3話',
      platformIdx: 5,
      contentTypeId: 'voice',
      maturityRatingId: 'all',
      releaseDate: D(2024, 6, 5),
      score: 4,
      authorIdx: 10,
      planIdx: 2,
      tagIdxs: [16, 23, 7],
      fileCount: 1
    },
    {
      title: '開発日誌まとめ Vol.1',
      platformIdx: 6,
      contentTypeId: 'image',
      maturityRatingId: 'all',
      releaseDate: D(2024, 2, 1),
      score: null,
      authorIdx: 18,
      planIdx: 0,
      tagIdxs: [22, 33],
      fileCount: 20
    },
    {
      title: '開発日誌まとめ Vol.2',
      platformIdx: 6,
      contentTypeId: 'image',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 1),
      score: null,
      authorIdx: 18,
      planIdx: 0,
      tagIdxs: [22, 33],
      fileCount: 22
    },
    {
      title: 'サブスク限定マンガ連載 第1話',
      platformIdx: 4,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 3, 15),
      score: 5,
      authorIdx: 1,
      planIdx: 1,
      tagIdxs: [1, 9, 34],
      fileCount: 24,
      seriesIdx: 8,
      volNumber: 1
    },
    {
      title: 'サブスク限定マンガ連載 第2話',
      platformIdx: 4,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 4, 15),
      score: 5,
      authorIdx: 1,
      planIdx: 1,
      tagIdxs: [1, 9, 34],
      fileCount: 26,
      seriesIdx: 8,
      volNumber: 2
    },
    {
      title: 'サブスク限定マンガ連載 第3話',
      platformIdx: 4,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 15),
      score: 4,
      authorIdx: 1,
      planIdx: 1,
      tagIdxs: [1, 9, 34],
      seriesIdx: 8,
      volNumber: 3
    },
    {
      title: 'サブスク限定アーリーアクセスゲーム β版',
      platformIdx: 5,
      contentTypeId: 'files',
      maturityRatingId: 'all',
      releaseDate: D(2024, 7, 1),
      score: null,
      authorIdx: 4,
      planIdx: 3,
      tagIdxs: [22, 0, 23]
    },
    {
      title: 'BGM素材 サブスク配信',
      platformIdx: 6,
      contentTypeId: 'audio',
      maturityRatingId: 'all',
      releaseDate: D(2024, 8, 1),
      score: 4,
      authorIdx: 14,
      planIdx: 1,
      tagIdxs: [33, 4],
      fileCount: 10
    },
    // 削除済みサブスクコンテンツ
    {
      title: '削除済みサブスク旧版イラスト',
      platformIdx: 4,
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      releaseDate: D(2023, 10, 1),
      score: null,
      authorIdx: 7,
      planIdx: 0,
      tagIdxs: [19, 20],
      fileCount: 8
    }
  ];

  for (const def of subDefs) {
    const isDeleted = def.title.startsWith('削除済み');
    const content = await prisma.content.create({
      data: {
        title: def.title,
        platformId: platforms[def.platformIdx].id,
        contentTypeId: def.contentTypeId,
        maturityRatingId: def.maturityRatingId,
        releaseDate: def.releaseDate,
        score: def.score,
        volNumber: def.volNumber ?? null,
        seriesId: def.seriesIdx != null ? seriesList[def.seriesIdx].id : null,
        createdAt: randDate(def.releaseDate, new Date()),
        deletedAt: isDeleted ? deletedAt : null,
        accessedAt: maybe(randDate(def.releaseDate, new Date()), 0.4)
      }
    });

    await prisma.contentSubscription.create({
      data: {
        contentId: content.id,
        authorId: creators[def.authorIdx].id,
        planId: subPlans[def.planIdx].id
      }
    });

    // PriceRecord（サブスク取得記録）。
    // **金額は入れない**。サブスクの支払いは作品ではなく SubscriptionContract が持つ。
    // ここに月額を入れると「月額1,000円で10作品取得 → 10,000円」と誤集計され、
    // 契約側の金額と二重計上になる。price が null なら resolveRecordAmount が
    // null を返すので、集計側に除外ロジックを書かなくても自然に落ちる。
    await prisma.priceRecord.create({
      data: {
        contentId: content.id,
        priceType: 'paid',
        acquiredAt: def.releaseDate,
        subscriptionPlanId: subPlans[def.planIdx].id
      }
    });

    // TagAssignments
    const usedTagIds = new Set<number>();
    for (const ti of def.tagIdxs) {
      const tag = allTags[ti];
      if (tag && !usedTagIds.has(tag.id)) {
        usedTagIds.add(tag.id);
        await prisma.contentTagAssignment.create({
          data: { contentId: content.id, tagId: tag.id }
        });
      }
    }

    // 作品ファイル（最後の flush でまとめて置く）
    const fileSpec = buildSeedFileSpec(def);
    if (fileSpec) seedFiles.add(content.id, fileSpec);

    // 子の記事（掲載記事）。連載なので記事ごとに出所 URL と公開日時を持つ
    // 削除済みの作品には作らない（子の記事は削除されていない親にだけ付けられる）
    const hasPages = ['manga', 'cg', 'image'].includes(def.contentTypeId) && !!def.fileCount;
    if (!isDeleted) {
      await seedChildArticle(prisma, dataDir, content.id, 'article', `${def.title} 掲載記事`, {
        hasPages,
        publishedAt: def.releaseDate,
        url: `https://example.com/posts/${content.id}`
      });
    }
  }

  // ══════════════════════════════════════════════════════════
  // 4. ソーシャルメディアコンテンツ
  // ══════════════════════════════════════════════════════════

  type SocialMediaContentDef = {
    title: string;
    platformIdx: number;
    contentTypeId: string;
    maturityRatingId: 'all' | 'r18';
    releaseDate: Date;
    score: number | null;
    authorIdx: number;
    tagIdxs: number[];
    fileCount?: number;
    seriesIdx?: number | null;
    volNumber?: number | null;
    /** novel の作品ファイル（txt / epub）。無ければファイル無しの作品 */
    document?: 'txt' | 'epub';
  };

  const socialDefs: SocialMediaContentDef[] = [
    {
      title: 'SNS連載漫画「日常系ほのぼの」第1話',
      platformIdx: 7,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 1, 10),
      score: 4,
      authorIdx: 3,
      tagIdxs: [1, 9],
      fileCount: 18,
      seriesIdx: 8,
      volNumber: 1
    },
    {
      title: 'SNS連載漫画「日常系ほのぼの」第2話',
      platformIdx: 7,
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      releaseDate: D(2024, 2, 10),
      score: 5,
      authorIdx: 3,
      tagIdxs: [1, 9],
      fileCount: 20,
      seriesIdx: 8,
      volNumber: 2
    },
    {
      title: 'Web小説「神話のかけら」第1部',
      platformIdx: 8,
      contentTypeId: 'novel',
      maturityRatingId: 'all',
      releaseDate: D(2023, 11, 1),
      score: 5,
      authorIdx: 6,
      tagIdxs: [0, 2],
      seriesIdx: 9,
      volNumber: 1
    },
    {
      title: 'Web小説「神話のかけら」第2部',
      platformIdx: 8,
      contentTypeId: 'novel',
      maturityRatingId: 'all',
      releaseDate: D(2024, 2, 1),
      score: 5,
      authorIdx: 6,
      tagIdxs: [0, 2],
      seriesIdx: 9,
      volNumber: 2
    },
    {
      title: 'Web小説「神話のかけら」外伝（青空文庫 txt）',
      platformIdx: 8,
      contentTypeId: 'novel',
      maturityRatingId: 'all',
      releaseDate: D(2024, 4, 1),
      score: 4,
      authorIdx: 6,
      tagIdxs: [0, 2],
      document: 'txt'
    },
    {
      title: 'Web小説「神話のかけら」短編集（epub）',
      platformIdx: 8,
      contentTypeId: 'novel',
      maturityRatingId: 'all',
      releaseDate: D(2024, 5, 1),
      score: 4,
      authorIdx: 6,
      tagIdxs: [0, 2],
      document: 'epub'
    },
    {
      title: 'SNSイラスト集',
      platformIdx: 10,
      contentTypeId: 'cg',
      maturityRatingId: 'all',
      releaseDate: D(2024, 3, 1),
      score: 3,
      authorIdx: 11,
      tagIdxs: [19, 26],
      fileCount: 15
    }
  ];

  for (const def of socialDefs) {
    const content = await prisma.content.create({
      data: {
        title: def.title,
        platformId: platforms[def.platformIdx].id,
        contentTypeId: def.contentTypeId,
        maturityRatingId: def.maturityRatingId,
        releaseDate: def.releaseDate,
        score: def.score,
        volNumber: def.volNumber ?? null,
        seriesId: def.seriesIdx != null ? seriesList[def.seriesIdx].id : null,
        createdAt: randDate(def.releaseDate, new Date())
      }
    });

    await prisma.contentSocialMedia.create({
      data: {
        contentId: content.id,
        authorId: creators[def.authorIdx].id
      }
    });

    const usedTagIds = new Set<number>();
    for (const ti of def.tagIdxs) {
      const tag = allTags[ti];
      if (tag && !usedTagIds.has(tag.id)) {
        usedTagIds.add(tag.id);
        await prisma.contentTagAssignment.create({
          data: { contentId: content.id, tagId: tag.id }
        });
      }
    }

    // 作品ファイル（最後の flush でまとめて置く）
    const fileSpec = def.document
      ? buildDocumentSpec(def.title, def.document)
      : buildSeedFileSpec(def);
    if (fileSpec) seedFiles.add(content.id, fileSpec);

    // 子の記事（投稿文）
    const hasPages = ['manga', 'cg', 'image'].includes(def.contentTypeId) && !!def.fileCount;
    await seedChildArticle(prisma, dataDir, content.id, 'post', def.title, {
      hasPages,
      publishedAt: def.releaseDate,
      url: `https://example.com/status/${content.id}`
    });
  }

  // 記事だけの作品と、バリアントの参照（ta:content/<id>/page/N）を確かめられる記事のサンプル
  await seedArticleSamples(prisma, dataDir, platforms[0].id, publishers[0].id, seedFiles);

  // ══════════════════════════════════════════════════════════
  // 5. ContentVariants（DLC / 差分）
  // ══════════════════════════════════════════════════════════

  // 「ダンジョン探索RPG」に追加DLCを2件紐付け
  const dungeonRPGIdx = purchaseDefs.findIndex((d) => d.title === 'ダンジョン探索RPG：深淵の迷宮');
  if (dungeonRPGIdx >= 0) {
    const parentId = purchaseContentIds[dungeonRPGIdx];
    const dlc1 = await prisma.content.create({
      data: {
        title: 'ダンジョン探索RPG 拡張パック：氷の神殿',
        platformId: platforms[2].id,
        contentTypeId: 'files',
        maturityRatingId: 'all',
        parentContentId: parentId,
        releaseDate: D(2024, 6, 1),
        score: 4,
        createdAt: D(2024, 6, 5)
      }
    });
    await prisma.contentPurchase.create({
      data: { contentId: dlc1.id, publisherId: publishers[1].id }
    });
    addSpec(seedFiles, dlc1.id, buildSeedFileSpec({ title: dlc1.title, contentTypeId: 'files' }));
    await prisma.priceRecord.create({
      data: {
        contentId: dlc1.id,
        priceType: 'paid',
        price: 980,
        currency: 'JPY',
        acquiredAt: D(2024, 6, 5)
      }
    });

    const dlc2 = await prisma.content.create({
      data: {
        title: 'ダンジョン探索RPG 拡張パック：闇の大陸',
        platformId: platforms[2].id,
        contentTypeId: 'files',
        maturityRatingId: 'all',
        parentContentId: parentId,
        releaseDate: D(2024, 10, 1),
        score: null,
        createdAt: D(2024, 10, 5)
      }
    });
    await prisma.contentPurchase.create({
      data: { contentId: dlc2.id, publisherId: publishers[1].id }
    });
    addSpec(seedFiles, dlc2.id, buildSeedFileSpec({ title: dlc2.title, contentTypeId: 'files' }));
    await prisma.priceRecord.create({
      data: {
        contentId: dlc2.id,
        priceType: 'paid',
        price: 980,
        currency: 'JPY',
        acquiredAt: D(2024, 10, 5)
      }
    });
  }

  // 「魔法少女CG集 完全版」に差分追加
  const mahouCGIdx = purchaseDefs.findIndex((d) => d.title === '魔法少女CG集 完全版');
  if (mahouCGIdx >= 0) {
    const parentId = purchaseContentIds[mahouCGIdx];
    const variant = await prisma.content.create({
      data: {
        title: '魔法少女CG集 完全版 ～追加差分CG20枚～',
        platformId: platforms[1].id,
        contentTypeId: 'cg',
        maturityRatingId: 'r18',
        parentContentId: parentId,
        releaseDate: D(2024, 12, 1),
        score: null,
        createdAt: D(2024, 12, 2)
      }
    });
    await prisma.contentPurchase.create({
      data: { contentId: variant.id, publisherId: publishers[3].id }
    });
    await prisma.priceRecord.create({
      data: {
        contentId: variant.id,
        priceType: 'paid',
        price: 550,
        currency: 'JPY',
        acquiredAt: D(2024, 12, 2)
      }
    });
    // 差分は親のページに印を重ねた絵にする（差分グループが組まれる）
    const parentSpec = buildSeedFileSpec(purchaseDefs[mahouCGIdx]);
    if (parentSpec) {
      seedFiles.add(variant.id, buildVariantSpec(parentSpec, { title: variant.title, pages: 20 }));
    }
  }

  // 残りの作品（サブスク・SNS・記事のサンプル・バリアント）のファイルを置く
  await seedFiles.flush(prisma, dataDir);
  // 記事の .md は記事のサービスが書いたので、目印だけ付ける（次の seed で片付けられるように）
  const articleRows = await prisma.content.findMany({
    where: { contentTypeId: 'article', path: { not: null } },
    select: { id: true, path: true }
  });
  await markArticleDirs(
    articleRows.map((r) => ({
      contentId: r.id,
      absDir: toAbsoluteContentPath(dataDir, r.path ?? '')
    }))
  );
  await seedFiles.finish();

  // 作品の関連付け（相手の作品がそろってから）
  await seedRelations(prisma);

  // ブラウザ拡張の取り込みの受け皿（SEED_INBOX=0 で飛ばす）
  const inboxSummary: SeedInboxSummary | null =
    process.env.SEED_INBOX === '0'
      ? await clearInboxFiles(dataDir).then(() => null)
      : await seedInbox(prisma, dataDir, { base: new Date(), ffmpeg: await findFfmpeg() });

  // ── 統計表示 ───────────────────────────────────────────────
  const [
    totalContents,
    totalPurchase,
    totalSub,
    totalWeb,
    totalDeleted,
    totalTags,
    totalFiles,
    totalProgress,
    totalBookmarks
  ] = await Promise.all([
    prisma.content.count(),
    prisma.contentPurchase.count(),
    prisma.contentSubscription.count(),
    prisma.contentSocialMedia.count(),
    prisma.content.count({ where: { deletedAt: { not: null } } }),
    prisma.tag.count(),
    prisma.contentFile.count(),
    prisma.contentProgress.count(),
    prisma.contentBookmark.count()
  ]);

  console.log('✅ Seeding completed!');
  console.log(
    `  Contents     : ${totalContents} (purchase: ${totalPurchase}, subscription: ${totalSub}, web: ${totalWeb}, deleted: ${totalDeleted})`
  );
  console.log(`  Tags         : ${totalTags}`);
  console.log(`  ContentFiles : ${totalFiles}`);
  console.log(`  Progress     : ${totalProgress}`);
  console.log(`  Bookmarks    : ${totalBookmarks}`);
  if (inboxSummary) {
    const i = inboxSummary;
    console.log(
      `  Inbox        : 採録 ${i.collected} (取り込み済み ${i.attached}, 仮登録PF ${i.provisionalPlatforms}), 束 complete ${i.fileSetsComplete} / pending ${i.fileSetsPending}`
    );
    console.log(
      `                 決済 ${i.payments}, プラン ${i.plans}, プロフィール 作者 ${i.creatorProfiles} / パブリッシャー ${i.publisherProfiles}`
    );
  }
}

function addSpec(
  session: ReturnType<typeof createSeedFileSession>,
  contentId: number,
  spec: SeedFileSpec | null
): void {
  if (spec) session.add(contentId, spec);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
