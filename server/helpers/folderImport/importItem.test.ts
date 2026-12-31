// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createDb } from '../prismaClient';
import { listCbzImageEntryNames } from '../cbzReader';
import { resetBusyContentsForTest } from '../uploadTasks/busyContents';
import { groupImportUnits } from './groupImportUnits';
import { unitColumns } from './importItemRows';
import { importItem, StopImportError } from './importItem';
import { createImportUnitFiles } from './importUnitFiles';
import { scanImportFiles } from './scanImportFiles';

// 作品・採録・走査を無条件 deleteMany するため専用 numbered DB（test290）
const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test290.db')}`);
let base: string;
let importDir: string;
let dataDir: string;
let siteId: number;
let png: Buffer;

beforeEach(async () => {
  resetBusyContentsForTest();
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-import-item-')));
  importDir = path.join(base, 'import');
  dataDir = path.join(base, 'data');
  fs.mkdirSync(importDir);
  fs.mkdirSync(dataDir);
  await db.folderImportScan.deleteMany();
  await db.uploadTask.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.subscriptionPlan.deleteMany();
  await db.publisher.deleteMany();
  await db.creator.deleteMany();
  await db.platform.deleteMany();
  for (const id of ['manga', 'image', 'files']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
  await db.creatorType.upsert({
    where: { id: 'author' },
    create: { id: 'author', name: '作者' },
    update: {}
  });
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
  png = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#888' } })
    .png()
    .toBuffer();
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

function put(relPath: string, body: string | Buffer = png) {
  const abs = path.join(importDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
/** 走査した全部の件を入れ、最初の 1 件を本体として待ちに、ほかを `role` でつなぐ */
async function queueWork(role: string, scanOver: object = {}, memberOver: object = {}) {
  const lead = await queue({ targetCollectedId: (await collect()).id }, scanOver);
  const scan = await db.folderImportScan.findUniqueOrThrow({ where: { id: lead.scanId } });
  const { files } = await scanImportFiles(importDir, '');
  const { units } = groupImportUnits(files, {
    unit: scan.unit as 'id' | 'folder',
    contentTypeId: scan.contentTypeId,
    resolveKnownId: () => null
  });
  const members = [];
  for (const unit of units.slice(1)) {
    const data = { scanId: scan.id, ...unitColumns(unit, null), matchKind: 'id' };
    members.push(
      await db.folderImportItem.create({ data: { ...data, leadId: lead.id, role, ...memberOver } })
    );
  }
  return { lead, members };
}
/** いまの移行元を走査し、最初の 1 件を取り込み待ちにする */
async function queue(over: object = {}, scanOver: object = {}) {
  const settings = {
    rootPath: '',
    contentTypeId: 'manga',
    route: 'purchase',
    platformId: siteId,
    unit: 'folder' as const,
    status: 'ready',
    ...scanOver
  };
  const scan = await db.folderImportScan.create({ data: settings });
  const { files } = await scanImportFiles(importDir, '');
  const { units } = groupImportUnits(files, { ...settings, resolveKnownId: () => null });
  return db.folderImportItem.create({
    data: {
      scanId: scan.id,
      ...unitColumns(units[0], null),
      matchKind: 'id',
      decision: 'target',
      state: 'queued',
      ...over
    }
  });
}
const collect = (payload: object = {}) =>
  db.collectedMetadata.create({
    data: {
      platformId: siteId,
      externalId: '100',
      title: '星屑の図書館',
      url: 'https://example.com/works/100',
      payload: JSON.stringify({ title: '星屑の図書館', publisher: '月灯り工房', ...payload }),
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
const run = (itemId: number, over: object = {}) =>
  importItem(
    {
      db,
      dataDir,
      unitFiles: createImportUnitFiles({ rootRealPath: importDir, resolveKnownId: () => null }),
      rootRealPath: importDir,
      selfUserId: '',
      diskReserveBytes: 0,
      ...over
    },
    itemId
  );
const itemOf = (id: number) => db.folderImportItem.findUniqueOrThrow({ where: { id } });
const contentDir = (id: number) => path.join(dataDir, 'contents', String(id));
const stagingEntries = () => {
  const dir = path.join(dataDir, '.staging');
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};
/** 移行元の全ファイルの場所・中身・更新日時 */
function snapshotSource() {
  return fs
    .readdirSync(importDir, { recursive: true, encoding: 'utf8' })
    .filter((p) => fs.statSync(path.join(importDir, p)).isFile())
    .sort()
    .map((p) => {
      const abs = path.join(importDir, p);
      return [p, fs.readFileSync(abs).toString('base64'), fs.statSync(abs).mtimeMs];
    });
}

describe('importItem', () => {
  it('採録から作品を作り、ファイル・表紙・採録の値を入れる。移行元は変えない', async () => {
    const collected = await collect({ releaseDate: '2024-05-06' });
    for (const n of [1, 2, 10]) put(`本/${n}.png`);
    const before = snapshotSource();
    const item = await queue({ targetCollectedId: collected.id });

    expect(await run(item.id)).toMatchObject({ status: 'done', title: '星屑の図書館' });
    const saved = await itemOf(item.id);
    expect(saved).toMatchObject({ state: 'done', errorMessage: null, provisional: null });
    expect(saved.finishedAt).not.toBeNull();
    const content = await db.content.findUniqueOrThrow({
      where: { id: saved.contentId! },
      include: { contentFiles: true, contentPurchase: { include: { publisher: true } } }
    });
    expect(content).toMatchObject({
      title: '星屑の図書館',
      contentTypeId: 'manga',
      externalId: '100',
      path: `contents/${content.id}`
    });
    expect(content.releaseDate?.toISOString().slice(0, 10)).toBe('2024-05-06');
    expect(content.contentPurchase?.publisher?.name).toBe('月灯り工房');
    expect(content.contentFiles).toMatchObject([{ fileName: 'content.cbz', length: 3 }]);
    expect(content.thumbnailPath).not.toBeNull();
    expect(await listCbzImageEntryNames(path.join(contentDir(content.id), 'content.cbz'))).toEqual([
      '1.png',
      '2.png',
      '10.png'
    ]);
    expect(snapshotSource()).toEqual(before);
    expect(stagingEntries()).toEqual([]);
  });

  it('コピー・書庫作り・画像の解析の進みを、作品名を添えて知らせる', async () => {
    const collected = await collect();
    for (const n of [1, 2]) put(`本/${n}.png`);
    const item = await queue({ targetCollectedId: collected.id });
    const details: string[] = [];
    await run(item.id, { onProgress: (detail: string) => details.push(detail) });
    expect(details.slice(0, 4)).toEqual([
      '星屑の図書館: ファイルをコピーしています（0 / 2）',
      '星屑の図書館: ファイルをコピーしています（1 / 2）',
      '星屑の図書館: ファイルをコピーしています（2 / 2）',
      '星屑の図書館: ファイルを検査しています'
    ]);
    expect(details).toContain('星屑の図書館: cbz にまとめています');
    expect(details).toContain('星屑の図書館: 画像を解析しています（2 / 2）');
  });

  it('ファイルの無い作品が相手なら、ファイルだけを付けて値は書き換えない', async () => {
    const collected = await collect({ releaseDate: '2024-05-06' });
    const work = await db.content.create({
      data: {
        title: '自分で付けた題名',
        contentTypeId: 'manga',
        platformId: siteId,
        externalId: '100'
      }
    });
    put('本/1.png');
    const item = await queue({ targetCollectedId: collected.id });
    expect((await run(item.id)).status).toBe('done');
    expect(await db.content.count()).toBe(1);
    const content = await db.content.findUniqueOrThrow({ where: { id: work.id } });
    expect(content).toMatchObject({ title: '自分で付けた題名', releaseDate: null });
    expect(content.path).toBe(`contents/${work.id}`);
  });

  it('採録の無いものは、仮の題名と「不明」で作って印を残す', async () => {
    put('夜空/1.png');
    const item = await queue({ decision: 'new', matchKind: 'none' });
    expect((await run(item.id)).status).toBe('done');
    const saved = await itemOf(item.id);
    expect(JSON.parse(saved.provisional!)).toEqual({ title: '夜空', ownerUnknown: true });
    expect(await db.publisher.findMany({ select: { name: true } })).toEqual([{ name: '不明' }]);
  });

  it.each([
    ['ファイルが増えた', async () => put('本/2.png'), /変わりました/],
    [
      '相手の作品にファイルが付いた',
      async () => {
        await db.content.updateMany({ data: { path: 'contents/999' } });
      },
      /すでにファイル/
    ],
    [
      '相手の作品へアップロード中',
      async () => {
        const { id } = await db.content.findFirstOrThrow();
        await db.uploadTask.create({
          data: {
            id: 'up',
            mode: 'create',
            status: 'uploading',
            usernameSnapshot: 'u',
            titleSnapshot: 't',
            fileCount: 1,
            totalBytes: 1n,
            slotsJson: '[]',
            startedAt: new Date(),
            heartbeatAt: new Date(),
            contentId: id
          }
        });
        resetBusyContentsForTest();
      },
      /アップロード/
    ]
  ])('選んだ後に変わっていたら（%s）、何も変えずに失敗にする', async (_label, change, message) => {
    const work = await db.content.create({ data: { title: 't', contentTypeId: 'manga' } });
    put('本/1.png');
    const item = await queue({ targetContentId: work.id });
    await change();
    const result = await run(item.id);
    expect(result.status).toBe('failed');
    const saved = await itemOf(item.id);
    expect(saved).toMatchObject({ state: 'failed', contentId: null });
    expect(saved.errorMessage).toMatch(message);
    expect(fs.existsSync(contentDir(work.id))).toBe(false);
    expect(stagingEntries()).toEqual([]);
  });

  it('壊れた書庫は、空の作品を作らずに失敗にする', async () => {
    const collected = await collect();
    put('本/作品.cbz', '壊れている');
    const item = await queue({ targetCollectedId: collected.id });
    expect((await run(item.id)).status).toBe('failed');
    expect(await db.content.count()).toBe(0);
    expect(await db.publisher.count()).toBe(0);
    expect(stagingEntries()).toEqual([]);
  });

  it('空きが足りなければ、この件を待ちに戻して全体を止める', async () => {
    const collected = await collect();
    put('本/1.png');
    const item = await queue({ targetCollectedId: collected.id });
    const reserve = { diskReserveBytes: Number.MAX_SAFE_INTEGER };
    await expect(run(item.id, reserve)).rejects.toThrow(StopImportError);
    expect(await itemOf(item.id)).toMatchObject({ state: 'queued', errorMessage: null });
    expect(await db.content.count()).toBe(0);
  });

  it('待ちでない件（取り込み済みなど）は何もしない', async () => {
    put('本/1.png');
    const item = await queue({ state: 'done' });
    expect((await run(item.id)).status).toBe('skipped');
  });
});

describe('importItem - サイトの ID と持ち主の対応', () => {
  const publisherLinks = () =>
    db.collectedSitePublisher.findMany({
      select: {
        platformId: true,
        publisherExternalId: true,
        publisher: { select: { name: true } }
      }
    });
  const creatorLinks = () =>
    db.collectedPayeeCreator.findMany({
      select: { platformId: true, payeeExternalId: true, creator: { select: { name: true } } }
    });
  async function importCollected(payload: object, scanOver: object = {}) {
    put('本/1.png');
    const item = await queue({ targetCollectedId: (await collect(payload)).id }, scanOver);
    expect(await run(item.id)).toMatchObject({ status: 'done' });
  }

  it('サークルを新しく作ったら、サイトの ID との対応を覚える', async () => {
    await importCollected({ publisherExternalId: 'RG1' });
    expect(await publisherLinks()).toEqual([
      { platformId: siteId, publisherExternalId: 'RG1', publisher: { name: '月灯り工房' } }
    ]);
    expect(await creatorLinks()).toEqual([]);
  });

  it.each(['purchase', 'subscription', 'social_media'])(
    '作者を新しく作ったら、サイトの ID との対応を覚える（%s）',
    async (route) => {
      await importCollected(
        { publisher: undefined, primaryCreator: '青野', primaryCreatorExternalId: 'u1' },
        { route }
      );
      expect(await creatorLinks()).toEqual([
        { platformId: siteId, payeeExternalId: 'u1', creator: { name: '青野' } }
      ]);
      expect(await publisherLinks()).toEqual([]);
    }
  );

  describe('名前の末尾にイベントの告知が付いた作者', () => {
    const work = { publisher: undefined, primaryCreator: '青野@C105 土曜東A-01a' };
    const names = () => db.creator.findMany({ select: { name: true } });

    it('いなければ、告知を除いた名前で作る', async () => {
      await importCollected(work, { route: 'social_media' });
      expect(await names()).toEqual([{ name: '青野' }]);
    });

    it('告知の違うだけの人がいれば、その人に付ける', async () => {
      await db.creator.create({ data: { name: '青野＠お仕事募集中' } });
      await importCollected(work, { route: 'social_media' });
      expect(await names()).toEqual([{ name: '青野＠お仕事募集中' }]);
      expect(await db.contentSocialMedia.count()).toBe(1);
    });
  });

  it('同じ名前（別名も）の人やサークルに付けたときは、別人かもしれないので覚えない', async () => {
    await db.publisher.create({
      data: { name: '月灯り工房（新）', aliases: { create: { name: '月灯り工房' } } }
    });
    await importCollected({ publisherExternalId: 'RG1' });
    expect(await db.publisher.count()).toBe(1);
    expect(await publisherLinks()).toEqual([]);
  });

  it('覚えた直後に、待っていたサークルのプロフィールを反映する', async () => {
    await db.collectedPublisherProfile.create({
      data: {
        platformId: siteId,
        publisherExternalId: 'RG1',
        name: '月灯り工房',
        nameReading: 'ツキアカリコウボウ',
        lastSeenAt: new Date()
      }
    });
    await importCollected({ publisherExternalId: 'RG1' });
    expect(await db.publisher.findFirstOrThrow()).toMatchObject({
      nameReading: 'ツキアカリコウボウ'
    });
  });

  /** 作者のプロフィールとプランが、対応を待っている状態 */
  async function waitForCreator() {
    const seen = { platformId: siteId, creatorExternalId: 'u1', lastSeenAt: new Date() };
    await db.collectedCreatorProfile.create({
      data: { ...seen, name: '青野', links: JSON.stringify(['https://example.com/aono']) }
    });
    const plan = { creatorName: '青野', currency: 'JPY', ...seen };
    await db.collectedPlan.createMany({
      data: [
        { ...plan, planExternalId: 'p1', name: '300円プラン', fee: 300, position: 0 },
        { ...plan, planExternalId: 'p2', name: '500円プラン', fee: 500, position: 1 }
      ]
    });
  }
  const supported = {
    publisher: undefined,
    primaryCreator: '青野',
    primaryCreatorExternalId: 'u1',
    requiredFee: { amount: 500, currency: 'JPY' }
  };

  it('待っていた作者のプロフィールとプランを反映し、最初の作品にもプランを付ける', async () => {
    await waitForCreator();
    await importCollected(supported, { route: 'subscription' });
    const creator = await db.creator.findFirstOrThrow({ include: { links: true } });
    expect(creator.links).toMatchObject([{ url: 'https://example.com/aono' }]);
    const subscription = await db.contentSubscription.findFirstOrThrow({
      include: { plan: true }
    });
    expect(subscription.plan).toMatchObject({ name: '500円プラン', authorId: creator.id });
  });

  it('同じ人の別のサイトのアカウントにも、対応を広げる', async () => {
    await waitForCreator();
    const profile = await db.collectedCreatorProfile.findFirstOrThrow();
    const other = await db.platform.create({ data: { name: '同じ人のいる別のサイト' } });
    await db.collectedCreatorAccount.create({
      data: {
        profileId: profile.id,
        platformName: other.name,
        externalId: '100',
        basis: 'site'
      }
    });
    await importCollected(supported, { route: 'subscription' });
    expect(await creatorLinks()).toEqual([
      { platformId: siteId, payeeExternalId: 'u1', creator: { name: '青野' } },
      { platformId: other.id, payeeExternalId: '100', creator: { name: '青野' } }
    ]);
  });

  it('反映に失敗しても、取り込みは成功のままにする', async () => {
    await waitForCreator();
    await db.$executeRawUnsafe(
      `CREATE TRIGGER fail_reflection BEFORE UPDATE ON content_subscriptions
       BEGIN SELECT RAISE(ABORT, 'テスト用の失敗'); END`
    );
    try {
      await importCollected(supported, { route: 'subscription' });
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER fail_reflection');
    }
    expect(await db.contentSubscription.findFirstOrThrow()).toMatchObject({ planId: null });
    expect(await creatorLinks()).toHaveLength(1);
  });

  it('採録に ID が無ければ覚えない', async () => {
    await importCollected({});
    expect(await db.publisher.count()).toBe(1);
    expect(await publisherLinks()).toEqual([]);
  });
});

describe('importItem - 別の場所にある続きのページ', () => {
  const pagesOf = async (contentId: number) =>
    listCbzImageEntryNames(path.join(contentDir(contentId), 'content.cbz'));

  it('番号の順に 1 つの作品へまとめ、続きの件も取り込み済みにする', async () => {
    for (const n of [0, 1, 4]) put(`a/98765432_p${n}.png`);
    for (const n of [2, 3]) put(`b/98765432_p${n}.png`);
    const { lead, members } = await queueWork('page', { unit: 'id' });
    const before = snapshotSource();
    expect((await run(lead.id)).status).toBe('done');
    const { contentId } = await itemOf(lead.id);
    expect(await pagesOf(contentId!)).toEqual([0, 1, 2, 3, 4].map((n) => `98765432_p${n}.png`));
    expect(await itemOf(members[0].id)).toMatchObject({ state: 'done', contentId });
    expect(await db.content.count()).toBe(1);
    expect(snapshotSource()).toEqual(before);
  });

  it('同じ名前のファイルがあっても、どちらも落とさない', async () => {
    put('a/1.png');
    put('b/1.png');
    const { lead } = await queueWork('page');
    expect((await run(lead.id)).status).toBe('done');
    const { contentId } = await itemOf(lead.id);
    expect(await pagesOf(contentId!)).toEqual(['0001_1.png', '0002_1.png']);
  });

  it('続きのファイルが変わっていたら、何も作らずに失敗にする', async () => {
    put('a/98765432_p0.png');
    put('b/98765432_p1.png');
    const { lead, members } = await queueWork('page', { unit: 'id' });
    put('b/98765432_p2.png');
    expect(await run(lead.id)).toMatchObject({
      status: 'failed',
      message: expect.stringMatching(/変わりました/)
    });
    expect(await db.content.count()).toBe(0);
    expect(await itemOf(members[0].id)).toMatchObject({ state: 'idle', contentId: null });
  });

  it('途中で落ちても、続きのページまで含めてやり直す', async () => {
    put('a/98765432_p0.png');
    put('b/98765432_p1.png');
    const { lead } = await queueWork('page', { unit: 'id' });
    await run(lead.id);
    await db.imageMeta.deleteMany();
    await db.contentFile.deleteMany();
    await db.folderImportItem.update({ where: { id: lead.id }, data: { state: 'queued' } });
    expect((await run(lead.id)).status).toBe('done');
    const { contentId } = await itemOf(lead.id);
    expect(await pagesOf(contentId!)).toHaveLength(2);
    expect(await db.content.count()).toBe(1);
  });
});

describe('importItem - バリアント', () => {
  const WAITING = { state: 'queued', variantLabel: '文字なし' };
  /** 本体（2 ページ）を取り込み終え、バリアントが待っている状態 */
  async function variantWaiting() {
    for (const n of [0, 1]) put(`a/98765432_p${n}.png`);
    put('b/98765432_p0.png');
    await db.maturityRating.upsert({
      where: { id: 'r18' },
      create: { id: 'r18', name: 'R18' },
      update: {}
    });
    const over = { unit: 'id', fallbackRatingId: 'r18' };
    const { lead, members } = await queueWork('variant', over, WAITING);
    expect((await run(lead.id)).status).toBe('done');
    return { parentId: (await itemOf(lead.id)).contentId!, lead, variant: members[0] };
  }

  it('本体の作品に、名前を付けたバリアントとして足す。レーティングは本体と同じにする', async () => {
    const { parentId, variant } = await variantWaiting();
    expect(await run(variant.id)).toEqual({ status: 'done', title: '星屑の図書館（文字なし）' });
    const { contentId } = await itemOf(variant.id);
    const child = await db.content.findUniqueOrThrow({
      where: { id: contentId! },
      include: { contentFiles: true, contentPurchase: true }
    });
    expect(child).toMatchObject({
      parentContentId: parentId,
      label: '文字なし',
      title: '星屑の図書館',
      contentTypeId: 'manga',
      maturityRatingId: 'r18',
      externalId: null,
      path: `contents/${contentId}`,
      contentPurchase: null
    });
    expect(child.contentFiles).toMatchObject([{ fileName: 'content.cbz', length: 1 }]);
    expect(child.thumbnailPath).not.toBeNull();
    // 重複の候補に出るのは本体だけなので、指紋はバリアントに要らない
    const parent = await db.content.findUniqueOrThrow({ where: { id: parentId } });
    expect(parent.fingerprintedAt).not.toBeNull();
    expect(child.fingerprintedAt).toBeNull();
    // 本体のページには混ざらない
    expect(await db.imageMeta.count({ where: { contentId: parentId } })).toBe(2);
  });

  it('バリアントを作った後で落ちても、2 つ目を作らずに続きから行う', async () => {
    const { parentId, variant } = await variantWaiting();
    await run(variant.id);
    const { contentId } = await itemOf(variant.id);
    await db.imageMeta.deleteMany({ where: { contentId: contentId! } });
    await db.contentFile.deleteMany({ where: { contentId: contentId! } });
    await db.folderImportItem.update({ where: { id: variant.id }, data: { state: 'queued' } });
    expect((await run(variant.id)).status).toBe('done');
    expect(await db.content.count({ where: { parentContentId: parentId } })).toBe(1);
    expect(await db.contentFile.count({ where: { contentId: contentId! } })).toBe(1);
  });

  it('本体を取り込めていなければ、バリアントだけの作品は作らない', async () => {
    const { lead, variant } = await variantWaiting();
    await db.content.deleteMany();
    const gone = await run(variant.id);
    expect(gone).toMatchObject({ status: 'failed', isSystemError: false });
    await db.folderImportItem.update({ where: { id: lead.id }, data: { state: 'failed' } });
    await db.folderImportItem.update({ where: { id: variant.id }, data: { state: 'queued' } });
    expect((await run(variant.id)).status).toBe('failed');
    expect((await itemOf(variant.id)).errorMessage).toMatch(/本体を取り込めなかった/);
    expect(await db.content.count()).toBe(0);
  });
});

describe('importItem の再開', () => {
  /** 作品を作った直後に落ちた状態 */
  async function interruptedAfterCreate() {
    const collected = await collect({ releaseDate: '2024-05-06' });
    for (const n of [1, 2]) put(`本/${n}.png`);
    const work = await db.content.create({
      data: { title: '星屑の図書館', contentTypeId: 'manga', platformId: siteId, externalId: '100' }
    });
    const item = await queue({ targetCollectedId: collected.id, contentId: work.id });
    return { work, item };
  }

  it('作品を作った後で落ちても、2 つ目を作らずに続きから行う', async () => {
    const { work, item } = await interruptedAfterCreate();
    fs.mkdirSync(path.join(dataDir, `.staging/folder-import-${item.id}`), { recursive: true });
    // cbz を書いている途中で落ちた残り
    fs.mkdirSync(contentDir(work.id), { recursive: true });
    fs.writeFileSync(path.join(contentDir(work.id), 'content.cbz'), '途中');
    expect((await run(item.id)).status).toBe('done');
    expect(await db.content.count()).toBe(1);
    const content = await db.content.findFirstOrThrow({ include: { contentFiles: true } });
    expect(content.contentFiles).toMatchObject([{ fileName: 'content.cbz', length: 2 }]);
    // 採録の値を入れる前に落ちていても、続きで入る
    expect(content.releaseDate).not.toBeNull();
  });

  it('ファイルを置いた後で落ちていたら、ページの情報まで作り直す', async () => {
    const { work, item } = await interruptedAfterCreate();
    expect((await run(item.id)).status).toBe('done');
    // path は入ったが、ページの情報を作る前に落ちた状態へ戻す
    await db.imageMeta.deleteMany();
    await db.contentFile.deleteMany();
    await db.folderImportItem.update({ where: { id: item.id }, data: { state: 'queued' } });
    expect((await run(item.id)).status).toBe('done');
    expect(await db.contentFile.count({ where: { contentId: work.id } })).toBe(1);
    expect(await db.imageMeta.count({ where: { contentId: work.id } })).toBe(2);
  });

  it('全部終わった後で落ちていたら、ファイルに触らず終わりにする', async () => {
    const { work, item } = await interruptedAfterCreate();
    await run(item.id);
    await db.folderImportItem.update({ where: { id: item.id }, data: { state: 'queued' } });
    const cbz = path.join(contentDir(work.id), 'content.cbz');
    const before = fs.statSync(cbz).mtimeMs;
    expect((await run(item.id)).status).toBe('done');
    expect(fs.statSync(cbz).mtimeMs).toBe(before);
  });

  it('止まっている間に人が別のファイルを入れていたら、消さずに失敗にする', async () => {
    const { work, item } = await interruptedAfterCreate();
    fs.mkdirSync(contentDir(work.id), { recursive: true });
    fs.writeFileSync(path.join(contentDir(work.id), '人が入れた.pdf'), 'pdf');
    await db.content.update({
      where: { id: work.id },
      data: { path: `contents/${work.id}` }
    });
    const result = await run(item.id);
    expect(result).toMatchObject({ status: 'failed' });
    expect((await itemOf(item.id)).errorMessage).toMatch(/別のファイル/);
    expect(fs.readdirSync(contentDir(work.id))).toContain('人が入れた.pdf');
  });
});
