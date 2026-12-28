// @vitest-environment node
/**
 * finalize が成功したら、staging へ置かれた採録の作品ファイル（束）を取り込み済みにし、
 * 実体（`data/.inbox/files/<setId>/`）を片付けることの結合テスト（C7）。
 *
 * 束の行・実ファイルの用意と staging への配置は、実際の C5 ヘルパー `stageFileSet` を
 * そのまま呼ぶ（宣言→転送→完了の一連は declareFileSet.test.ts / acceptCollectedFile.test.ts が
 * 別途カバーするので、ここでは「既に完了済みの束がある」ところから始める）。
 *
 * finalize 本体の既存テスト（`finalize.test.ts` 等）と組み立て方を合わせる。
 * platform / collectedMetadata / collectedFileSet を作る・消すため専用 numbered DB を使う。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../test/createTestApp';
import { createContentsFinalizeRouter } from './finalize';
import { createContentsPageRouter } from './page';
import { rewriteCollectedArticlesRefs } from '../../helpers/contentArticle/collectedArticleRefs';
import {
  createChildArticle,
  saveArticleBody
} from '../../helpers/contentArticle/articleVariantService';
import { markCollectedFileSetsImported } from './finalize/importCollectedFileSets';
import { applyCollectedOriginalNames } from '../../helpers/inbox/files/originalNames';
import { serverEvents } from '../../helpers/serverEvents/serverEventHub';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { stageFileSet } from '../../helpers/inbox/files/stageFileSet';
import { fileSetDir } from '../../helpers/inbox/files/fileSetPaths';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

// 実処理はそのまま通しつつ、呼び出し回数を確かめられるようにする
vi.mock('../../helpers/contentArticle/collectedArticleRefs', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../helpers/contentArticle/collectedArticleRefs')>();
  return {
    ...actual,
    rewriteCollectedArticlesRefs: vi.fn(actual.rewriteCollectedArticlesRefs)
  };
});

// 名前の適用も実処理を通しつつ、失敗させる場面で差し替えられるようにする
vi.mock('../../helpers/inbox/files/originalNames', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../helpers/inbox/files/originalNames')>();
  return { ...actual, applyCollectedOriginalNames: vi.fn(actual.applyCollectedOriginalNames) };
});

const db = createTestDb('test177.db');

let dataDir: string;
let app: express.Application;

const makeImage = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

function parseNdjson(text: string): FinalizeEvent[] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as FinalizeEvent);
}

function lastEvent(events: FinalizeEvent[]): FinalizeEvent {
  return events[events.length - 1];
}

let platformId = 0;
let collectedSeq = 0;

async function createCollected(): Promise<number> {
  collectedSeq += 1;
  const externalId = `FIN-${collectedSeq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: `採録-${externalId}`, creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-23T00:00:00.000Z')
    },
    select: { id: true }
  });
  return row.id;
}

/** 完了済みの画像束を DB とディスクの両方に用意する（acceptCollectedFile と同じ保存名規則） */
async function createCompleteImageSet(collectedId: number, images: Buffer[]): Promise<number> {
  const items = images.map((buf) => ({ bytes: buf.length, sha256: 'a'.repeat(64) }));
  const set = await db.collectedFileSet.create({
    data: {
      collectedId,
      state: 'complete',
      kind: 'images',
      manifest: JSON.stringify(items),
      fileCount: images.length,
      totalBytes: BigInt(images.reduce((sum, b) => sum + b.length, 0)),
      collectedAt: new Date('2026-09-23T00:00:00.000Z'),
      completedAt: new Date('2026-09-23T00:00:00.000Z')
    },
    select: { id: true }
  });
  const dir = fileSetDir(dataDir, set.id);
  fs.mkdirSync(dir, { recursive: true });
  images.forEach((buf, i) => {
    fs.writeFileSync(path.join(dir, `${String(i + 1).padStart(4, '0')}.png`), buf);
  });
  return set.id;
}

beforeEach(async () => {
  await ensureTestUser(db);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-collected-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));
  app.use('/api', createContentsPageRouter(db, dataDir));

  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();

  const platform = await db.platform.create({ data: { name: 'finalize-collected-test' } });
  platformId = platform.id;

  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG'],
    ['image', '画像'],
    ['article', '記事']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();

  if (fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

describe('finalize → 採録の作品ファイルの取り込み済み印付け', () => {
  it('stageFileSet で置いた画像束は finalize 成功で取り込み済みになり、置き場が片付く', async () => {
    const collectedId = await createCollected();
    const images = await Promise.all([makeImage(255, 0, 0), makeImage(0, 255, 0)]);
    const setId = await createCompleteImageSet(collectedId, images);
    const content = await db.content.create({
      data: { title: 'stage先の作品', contentTypeId: 'manga' }
    });

    const staged = await stageFileSet(db, dataDir, {
      collectedId,
      setId,
      contentId: content.id,
      slotIndex: 0
    });
    expect(staged).toEqual({ staged: 2, alreadyImported: false });

    const publish = vi.spyOn(serverEvents, 'publish');
    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'manga' }], contentTypeId: 'manga' });

    expect(res.status).toBe(200);
    // 束を取り込み済みにしたので採録の件数が動く → 合図は 1 回
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('inbox');
    publish.mockRestore();

    const updatedSet = await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } });
    expect(updatedSet.importedAt).not.toBeNull();
    expect(updatedSet.importedContentId).toBe(content.id);
    // 置き場（data/.inbox/files/<setId>/）は片付いている
    expect(fs.existsSync(fileSetDir(dataDir, setId))).toBe(false);

    // 作品としても普通に finalize されている（cbz 化されて ImageMeta ができる）
    const hashes = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(hashes).toHaveLength(2);
  });

  it('印ファイルがあっても finalize が全体として失敗したら束は未取り込みのまま・置き場も残る', async () => {
    const collectedId = await createCollected();
    const images = await Promise.all([makeImage(10, 20, 30)]);
    const setId = await createCompleteImageSet(collectedId, images);
    const content = await db.content.create({
      data: { title: '失敗する作品', contentTypeId: 'manga' }
    });

    await stageFileSet(db, dataDir, { collectedId, setId, contentId: content.id, slotIndex: 0 });

    // slot_1 に検証で弾かれる内容（PDF を 2 つ）を直接置き、finalize 全体を失敗させる
    // （validateSlotFiles の「PDFファイルは1スロットに1つのみ登録できます」に当てる）
    const brokenSlotDir = path.join(dataDir, '.staging', String(content.id), 'slot_1');
    fs.mkdirSync(brokenSlotDir, { recursive: true });
    fs.writeFileSync(path.join(brokenSlotDir, 'a.pdf'), 'dummy');
    fs.writeFileSync(path.join(brokenSlotDir, 'b.pdf'), 'dummy');

    const publish = vi.spyOn(serverEvents, 'publish');
    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'manga' }],
        contentTypeId: 'manga'
      });

    // ストリーム自体は 200 のまま、最後のイベントが失敗を示す（headersSent 後のエラー）
    expect(res.status).toBe(200);
    const events = parseNdjson(res.text);
    expect(lastEvent(events)).toMatchObject({ type: 'result', success: false });
    expect(publish).not.toHaveBeenCalled();
    publish.mockRestore();

    const untouchedSet = await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } });
    expect(untouchedSet.importedAt).toBeNull();
    expect(untouchedSet.importedContentId).toBeNull();
    expect(fs.existsSync(fileSetDir(dataDir, setId))).toBe(true);
  });

  it('印ファイルが無い通常の finalize は束に一切触れない（既存動作のまま）', async () => {
    // このテストの content の staging には一切登場しない、無関係な完了済み束
    const collectedId = await createCollected();
    const [unrelatedImage] = await Promise.all([makeImage(1, 2, 3)]);
    const setId = await createCompleteImageSet(collectedId, [unrelatedImage]);

    const content = await db.content.create({
      data: { title: '通常の finalize', contentTypeId: 'manga' }
    });
    const slotDir = path.join(dataDir, '.staging', String(content.id), 'slot_0');
    fs.mkdirSync(slotDir, { recursive: true });
    fs.writeFileSync(path.join(slotDir, 'p001.png'), await makeImage(4, 5, 6));

    const publish = vi.spyOn(serverEvents, 'publish');
    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'manga' }], contentTypeId: 'manga' });

    expect(res.status).toBe(200);
    // 普段のアップロードでは合図を出さない
    expect(publish).not.toHaveBeenCalled();
    publish.mockRestore();

    const hashes = await db.imageMeta.findMany({ where: { contentId: content.id } });
    expect(hashes).toHaveLength(1);

    const untouchedSet = await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } });
    expect(untouchedSet.importedAt).toBeNull();
  });
});

describe('finalize → 採録の記事の参照の書き換え', () => {
  async function stageAndFinalize(collectedId: number, setId: number, contentTypeId: string) {
    const content = await db.content.create({
      data: { title: `取り込み先-${contentTypeId}`, contentTypeId }
    });
    await stageFileSet(db, dataDir, { collectedId, setId, contentId: content.id, slotIndex: 0 });
    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ slots: [{ contentTypeId }], contentTypeId });
    expect(res.status).toBe(200);
    expect(lastEvent(parseNdjson(res.text))).toMatchObject({ type: 'result', success: true });
    return content.id;
  }

  /** 作品（本体）の子の記事（.md） */
  const articleOf = (contentId: number, collectedId: number | null, body: string) =>
    createChildArticle(db, dataDir, contentId, { body, collectedId });
  const bodyOf = async (id: number) => {
    const row = await db.content.findUniqueOrThrow({ where: { id } });
    return fs.readFileSync(path.join(dataDir, row.path!, 'article.md'), 'utf8');
  };

  it('記事が先にあれば、finalize で取り込み済みになった時に ta:page/n へ書き換わる', async () => {
    const collectedId = await createCollected();
    const otherCollectedId = await createCollected();
    const setId = await createCompleteImageSet(collectedId, [
      await makeImage(1, 1, 1),
      await makeImage(2, 2, 2)
    ]);
    await createCompleteImageSet(otherCollectedId, [await makeImage(3, 3, 3)]);
    const holder = await db.content.create({
      data: { title: '記事の置き場', contentTypeId: 'manga' }
    });
    // 記事は取り込み先の作品に付く。先に取り込み先を作って記事を置く
    const target = await db.content.create({
      data: { title: '取り込み先', contentTypeId: 'manga' }
    });
    const mine = await articleOf(target.id, collectedId, '![](ta:images/1) ![](ta:images/9)');
    // 別の採録を指す記事・採録を持たない記事は触らない
    const theirs = await articleOf(target.id, otherCollectedId, '![](ta:images/1)');
    const plain = await articleOf(target.id, null, '![](ta:images/1)');
    // 別の作品に付いた同じ採録の記事は、取り込み先と違うので触らない
    const elsewhere = await articleOf(holder.id, collectedId, '![](ta:images/1)');

    await stageFileSet(db, dataDir, {
      collectedId,
      setId,
      contentId: target.id,
      slotIndex: 0
    });
    const res = await request(app)
      .post(`/api/contents/${target.id}/finalize`)
      .send({ slots: [{ contentTypeId: 'manga' }], contentTypeId: 'manga' });
    expect(res.status).toBe(200);

    expect(await bodyOf(mine.id)).toBe('![](ta:page/1) ![](ta:images/9)');
    expect(await bodyOf(theirs.id)).toBe('![](ta:images/1)');
    expect(await bodyOf(plain.id)).toBe('![](ta:images/1)');
    expect(await bodyOf(elsewhere.id)).toBe('![](ta:images/1)');
  });

  it('finalize が先で、その後に作った記事も書き換わる', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    const contentId = await stageAndFinalize(collectedId, setId, 'manga');

    const article = await articleOf(contentId, collectedId, '![](ta:images/1)');
    expect(await rewriteCollectedArticlesRefs(db, dataDir, collectedId)).toBe(1);

    expect(await bodyOf(article.id)).toBe('![](ta:page/1)');
  });

  it('本体 images + 差分 audio の 2 束を finalize に通すと、記事の両方の参照が書き換わる', async () => {
    await db.contentType.upsert({
      where: { id: 'voice' },
      create: { id: 'voice', name: 'ボイス' },
      update: {}
    });
    const collectedId = await createCollected();
    const imageSetId = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    const audioSet = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'audio',
        manifest: JSON.stringify([{ bytes: 4, sha256: 'b'.repeat(64) }]),
        fileCount: 1,
        totalBytes: 4n,
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });
    fs.mkdirSync(fileSetDir(dataDir, audioSet.id), { recursive: true });
    fs.writeFileSync(path.join(fileSetDir(dataDir, audioSet.id), '0001.mp3'), 'mp3!');
    const content = await db.content.create({ data: { title: '本体', contentTypeId: 'manga' } });
    const article = await articleOf(content.id, collectedId, '![](ta:images/1) [音](ta:audio/1)');
    await stageFileSet(db, dataDir, {
      collectedId,
      setId: imageSetId,
      contentId: content.id,
      slotIndex: 0
    });
    await stageFileSet(db, dataDir, {
      collectedId,
      setId: audioSet.id,
      contentId: content.id,
      slotIndex: 1,
      contentTypeId: 'voice'
    });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'voice', title: '音声の差分' }],
        contentTypeId: 'manga'
      });
    expect(res.status).toBe(200);
    expect(lastEvent(parseNdjson(res.text))).toMatchObject({ type: 'result', success: true });

    const variant = await db.content.findFirstOrThrow({
      where: { parentContentId: content.id, contentTypeId: 'voice' }
    });
    const files = await db.contentFile.findMany({ where: { contentId: variant.id } });
    expect(files).toHaveLength(1);
    expect(await bodyOf(article.id)).toBe(
      `![](ta:page/1) [音](ta:content/${variant.id}/file/${files[0].fileIndex})`
    );
  });

  // 拡張は作品形式ごとに束を分けて送り、取り込みで束 1 つが作品 1 つ（本体かバリアント）になる。
  // 記事（子の記事 / 本体自身の本文）が、どの束がどこへ入っても自分の取り込み先を指すことを確かめる
  describe('種類ごとの束を本体とバリアントに分けたとき', () => {
    async function ensureTypes() {
      for (const [id, name] of [
        ['voice', 'ボイス'],
        ['video', '動画'],
        ['files', 'その他ファイル']
      ]) {
        await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
      }
    }

    /** 完了済みの非 images の束（保存名は 0001.<ext>〜） */
    async function createCompleteSet(
      collectedId: number,
      kind: 'audio' | 'video' | 'other',
      files: Array<{ ext: string; data: Buffer }>
    ): Promise<number> {
      const set = await db.collectedFileSet.create({
        data: {
          collectedId,
          state: 'complete',
          kind,
          manifest: JSON.stringify(
            files.map((f) => ({ bytes: f.data.length, sha256: 'c'.repeat(64) }))
          ),
          fileCount: files.length,
          totalBytes: BigInt(files.reduce((sum, f) => sum + f.data.length, 0)),
          collectedAt: new Date('2026-09-23T00:00:00.000Z'),
          completedAt: new Date('2026-09-23T00:00:00.000Z')
        },
        select: { id: true }
      });
      const dir = fileSetDir(dataDir, set.id);
      fs.mkdirSync(dir, { recursive: true });
      files.forEach((f, i) => {
        fs.writeFileSync(path.join(dir, `${String(i + 1).padStart(4, '0')}.${f.ext}`), f.data);
      });
      return set.id;
    }

    async function finalize(contentId: number, contentTypeId: string, slots: object[]) {
      const res = await request(app)
        .post(`/api/contents/${contentId}/finalize`)
        .send({ slots, contentTypeId });
      expect(res.status).toBe(200);
      expect(lastEvent(parseNdjson(res.text))).toMatchObject({ type: 'result', success: true });
    }

    const variantOf = (parentContentId: number, contentTypeId: string) =>
      db.content.findFirstOrThrow({ where: { parentContentId, contentTypeId } });
    const fileIndexOf = async (contentId: number, prefix: string) =>
      (
        await db.contentFile.findFirstOrThrow({
          where: { contentId, fileName: { startsWith: prefix } }
        })
      ).fileIndex;

    it('images（本体）+ audio / video / other（差分 3 つ）: 記事の 4 種の参照がそれぞれの取り込み先を指す', async () => {
      await ensureTypes();
      const collectedId = await createCollected();
      const imageSetId = await createCompleteImageSet(collectedId, [
        await makeImage(1, 1, 1),
        await makeImage(2, 2, 2)
      ]);
      const audioSetId = await createCompleteSet(collectedId, 'audio', [
        { ext: 'mp3', data: Buffer.from('mp3-1') },
        { ext: 'mp3', data: Buffer.from('mp3-2') }
      ]);
      const videoSetId = await createCompleteSet(collectedId, 'video', [
        { ext: 'mp4', data: Buffer.from('mp4!') }
      ]);
      const otherSetId = await createCompleteSet(collectedId, 'other', [
        { ext: 'zip', data: Buffer.from('PK-dummy') }
      ]);
      const main = await db.content.create({ data: { title: '本体', contentTypeId: 'manga' } });
      // 記事は取り込みより先に保存される（追加ページの保存順）
      const article = await articleOf(
        main.id,
        collectedId,
        [
          '![](ta:images/2)',
          '[音](ta:audio/2)',
          '![動画](ta:video/1)',
          '![壁紙.zip](ta:other/1)',
          '![](ta:images/3)'
        ].join('\n')
      );
      const sets: Array<[number, number, string | undefined]> = [
        [imageSetId, 0, undefined],
        [audioSetId, 1, 'voice'],
        [videoSetId, 2, 'video'],
        [otherSetId, 3, 'files']
      ];
      for (const [setId, slotIndex, contentTypeId] of sets) {
        await stageFileSet(db, dataDir, {
          collectedId,
          setId,
          contentId: main.id,
          slotIndex,
          ...(contentTypeId ? { contentTypeId } : {})
        });
      }

      await finalize(main.id, 'manga', [
        { contentTypeId: 'manga' },
        { contentTypeId: 'voice', title: '音声' },
        { contentTypeId: 'video', title: '動画' },
        { contentTypeId: 'files', title: 'おまけ' }
      ]);

      const voice = await variantOf(main.id, 'voice');
      const video = await variantOf(main.id, 'video');
      const files = await variantOf(main.id, 'files');
      expect(await bodyOf(article.id)).toBe(
        [
          '![](ta:page/2)',
          `[音](ta:content/${voice.id}/file/${await fileIndexOf(voice.id, '0002')})`,
          `![動画](ta:content/${video.id}/file/${await fileIndexOf(video.id, '0001')})`,
          `![壁紙.zip](ta:content/${files.id}/file/${await fileIndexOf(files.id, '0001')})`,
          // 範囲外（束は 2 枚）は書き換えない
          '![](ta:images/3)'
        ].join('\n')
      );
    });

    it('audio（本体）+ images（差分）で、記事を取り込みの後に作っても、本体は ta:file・差分は ta:content/<id>/page', async () => {
      await ensureTypes();
      const collectedId = await createCollected();
      const audioSetId = await createCompleteSet(collectedId, 'audio', [
        { ext: 'mp3', data: Buffer.from('mp3-a') }
      ]);
      const imageSetId = await createCompleteImageSet(collectedId, [await makeImage(5, 5, 5)]);
      const main = await db.content.create({ data: { title: '音声作品', contentTypeId: 'voice' } });
      await stageFileSet(db, dataDir, {
        collectedId,
        setId: audioSetId,
        contentId: main.id,
        slotIndex: 0
      });
      await stageFileSet(db, dataDir, {
        collectedId,
        setId: imageSetId,
        contentId: main.id,
        slotIndex: 1,
        contentTypeId: 'cg'
      });
      await finalize(main.id, 'voice', [
        { contentTypeId: 'voice' },
        { contentTypeId: 'cg', title: 'イラスト' }
      ]);

      const article = await articleOf(main.id, collectedId, '[音](ta:audio/1) ![](ta:images/1)');
      expect(await rewriteCollectedArticlesRefs(db, dataDir, collectedId)).toBe(1);

      const cg = await variantOf(main.id, 'cg');
      expect(await bodyOf(article.id)).toBe(
        `[音](ta:file/${await fileIndexOf(main.id, '0001')}) ![](ta:content/${cg.id}/page/1)`
      );
    });

    it('本体が記事（本文は本体自身の .md）で束が全部差分なら、どの参照も ta:content/<id>/… になる', async () => {
      await ensureTypes();
      const collectedId = await createCollected();
      const imageSetId = await createCompleteImageSet(collectedId, [await makeImage(7, 7, 7)]);
      const audioSetId = await createCompleteSet(collectedId, 'audio', [
        { ext: 'mp3', data: Buffer.from('mp3-b') }
      ]);
      const main = await db.content.create({
        data: { title: '記事の作品', contentTypeId: 'article', articleCollectedId: collectedId }
      });
      await saveArticleBody(db, dataDir, main.id, '![](ta:images/1) [音](ta:audio/1)');
      await stageFileSet(db, dataDir, {
        collectedId,
        setId: imageSetId,
        contentId: main.id,
        slotIndex: 1,
        contentTypeId: 'cg'
      });
      await stageFileSet(db, dataDir, {
        collectedId,
        setId: audioSetId,
        contentId: main.id,
        slotIndex: 2,
        contentTypeId: 'voice'
      });

      await finalize(main.id, 'article', [
        { contentTypeId: 'article' },
        { contentTypeId: 'cg', title: 'イラスト' },
        { contentTypeId: 'voice', title: '音声' }
      ]);

      const cg = await variantOf(main.id, 'cg');
      const voice = await variantOf(main.id, 'voice');
      expect(await bodyOf(main.id)).toBe(
        `![](ta:content/${cg.id}/page/1) [音](ta:content/${voice.id}/file/${await fileIndexOf(voice.id, '0001')})`
      );
    });
  });

  it('finalize が失敗したら記事は書き換わらない', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    const content = await db.content.create({ data: { title: '失敗', contentTypeId: 'manga' } });
    const article = await articleOf(content.id, collectedId, '![](ta:images/1)');
    await stageFileSet(db, dataDir, { collectedId, setId, contentId: content.id, slotIndex: 0 });
    const brokenSlotDir = path.join(dataDir, '.staging', String(content.id), 'slot_1');
    fs.mkdirSync(brokenSlotDir, { recursive: true });
    fs.writeFileSync(path.join(brokenSlotDir, 'a.pdf'), 'dummy');
    fs.writeFileSync(path.join(brokenSlotDir, 'b.pdf'), 'dummy');

    await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'manga' }],
        contentTypeId: 'manga'
      });

    expect(await bodyOf(article.id)).toBe('![](ta:images/1)');
  });

  // 束の i 番目 = 作品の i ページ目、を作品形式ごとに実際のページ配信で確かめる。
  // 12 枚にしているのは、10 以上で順が崩れる（文字列順 1,10,11,2…）形式を見つけるため
  describe.each(['manga', 'cg', 'image'])(
    '束の i 番目は作品（%s）の i ページ目',
    (contentTypeId) => {
      it('各ページの画像が束の同じ位置の画像になる', async () => {
        const COUNT = 12;
        const reds = Array.from({ length: COUNT }, (_, i) => 20 * i + 10);
        const collectedId = await createCollected();
        const setId = await createCompleteImageSet(
          collectedId,
          await Promise.all(reds.map((r) => makeImage(r, 0, 0)))
        );
        const contentId = await stageAndFinalize(collectedId, setId, contentTypeId);

        for (let n = 1; n <= COUNT; n++) {
          const res = await request(app)
            .get(`/api/contents/${contentId}/page/${n}?q=original`)
            .buffer(true)
            .parse((r, cb) => {
              const chunks: Buffer[] = [];
              r.on('data', (c: Buffer) => chunks.push(c));
              r.on('end', () => cb(null, Buffer.concat(chunks)));
            });
          expect(res.status).toBe(200);
          const { channels } = await sharp(res.body as Buffer).stats();
          expect(Math.abs(channels[0].mean - reds[n - 1])).toBeLessThan(3);
        }
      });
    }
  );
});

describe('markCollectedFileSetsImported — 記事の書き換えは採録ごとに 1 回だけ', () => {
  const rewriteMock = vi.mocked(rewriteCollectedArticlesRefs);

  beforeEach(() => {
    rewriteMock.mockClear();
  });

  async function twoSetsOfSingle(collectedId: number) {
    return { body: await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]) };
  }

  it('同じ採録の束が 2 つ（本体 + 差分）でも rewriteCollectedArticlesRefs は 1 回で、両方に印が付き置き場も片付く', async () => {
    const collectedId = await createCollected();
    // 同じ kind の complete は 1 採録に 1 行なので、2 束目は kind を変えて作る
    const body = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    const variantSet = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'audio',
        manifest: JSON.stringify([{ bytes: 4, sha256: 'b'.repeat(64) }]),
        fileCount: 1,
        totalBytes: 4n,
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });
    fs.mkdirSync(fileSetDir(dataDir, variantSet.id), { recursive: true });
    fs.writeFileSync(path.join(fileSetDir(dataDir, variantSet.id), '0001.wav'), 'wav!');
    const mainContent = await db.content.create({
      data: { title: '本体', contentTypeId: 'manga' }
    });
    const variantContent = await db.content.create({
      data: { title: '差分', contentTypeId: 'manga' }
    });

    await markCollectedFileSetsImported(
      db,
      dataDir,
      [
        { setId: body, collectedId, slotIndex: 0 },
        { setId: variantSet.id, collectedId, slotIndex: 1 }
      ],
      [
        { slotIndex: 0, contentId: mainContent.id },
        { slotIndex: 1, contentId: variantContent.id }
      ]
    );

    expect(rewriteMock).toHaveBeenCalledTimes(1);
    expect(rewriteMock.mock.calls[0][2]).toBe(collectedId);
    const sets = await db.collectedFileSet.findMany({ where: { collectedId } });
    expect(sets.every((set) => set.importedAt !== null)).toBe(true);
    expect(fs.existsSync(fileSetDir(dataDir, body))).toBe(false);
    expect(fs.existsSync(fileSetDir(dataDir, variantSet.id))).toBe(false);
  });

  it('採録が違えばそれぞれ 1 回ずつ呼ぶ', async () => {
    const a = await createCollected();
    const b = await createCollected();
    const { body: setA } = await twoSetsOfSingle(a);
    const { body: setB } = await twoSetsOfSingle(b);
    const content = await db.content.create({ data: { title: '本体', contentTypeId: 'manga' } });

    await markCollectedFileSetsImported(
      db,
      dataDir,
      [
        { setId: setA, collectedId: a, slotIndex: 0 },
        { setId: setB, collectedId: b, slotIndex: 1 }
      ],
      [
        { slotIndex: 0, contentId: content.id },
        { slotIndex: 1, contentId: content.id }
      ]
    );

    expect(rewriteMock).toHaveBeenCalledTimes(2);
    expect(rewriteMock.mock.calls.map((c) => c[2]).sort()).toEqual([a, b].sort());
  });

  it('印付けできた束が無ければ（既に取り込み済み等）記事は書き換えない', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    await db.collectedFileSet.update({
      where: { id: setId },
      data: { importedAt: new Date() }
    });
    const content = await db.content.create({ data: { title: '本体', contentTypeId: 'manga' } });

    const count = await markCollectedFileSetsImported(
      db,
      dataDir,
      [{ setId, collectedId, slotIndex: 0 }],
      [{ slotIndex: 0, contentId: content.id }]
    );

    expect(count).toBe(0);
    expect(rewriteMock).not.toHaveBeenCalled();
  });

  it('記事の書き換えが失敗しても置き場の片付けは行われる（独立に扱う）', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    const content = await db.content.create({ data: { title: '本体', contentTypeId: 'manga' } });
    rewriteMock.mockRejectedValueOnce(new Error('boom'));

    await markCollectedFileSetsImported(
      db,
      dataDir,
      [{ setId, collectedId, slotIndex: 0 }],
      [{ slotIndex: 0, contentId: content.id }]
    );

    expect(fs.existsSync(fileSetDir(dataDir, setId))).toBe(false);
    expect(
      (await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).importedAt
    ).not.toBeNull();
  });
});

describe('finalize → 採録の束の元の名前を作品ファイルへ持ち越す', () => {
  beforeEach(() => {
    vi.mocked(applyCollectedOriginalNames).mockClear();
  });

  async function createAudioSet(collectedId: number, names: (string | null)[]): Promise<number> {
    const set = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'audio',
        manifest: JSON.stringify(names.map(() => ({ bytes: 4, sha256: 'b'.repeat(64) }))),
        names: JSON.stringify(names),
        fileCount: names.length,
        totalBytes: BigInt(4 * names.length),
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });
    fs.mkdirSync(fileSetDir(dataDir, set.id), { recursive: true });
    names.forEach((_, i) => {
      fs.writeFileSync(
        path.join(fileSetDir(dataDir, set.id), `${String(i + 1).padStart(4, '0')}.mp3`),
        'mp3!'
      );
    });
    return set.id;
  }

  async function setup(names: (string | null)[]) {
    await db.contentType.upsert({
      where: { id: 'voice' },
      create: { id: 'voice', name: 'ボイス' },
      update: {}
    });
    const collectedId = await createCollected();
    const imageSetId = await createCompleteImageSet(collectedId, [await makeImage(1, 1, 1)]);
    const audioSetId = await createAudioSet(collectedId, names);
    const content = await db.content.create({ data: { title: '本体', contentTypeId: 'manga' } });
    await stageFileSet(db, dataDir, {
      collectedId,
      setId: imageSetId,
      contentId: content.id,
      slotIndex: 0
    });
    await stageFileSet(db, dataDir, {
      collectedId,
      setId: audioSetId,
      contentId: content.id,
      slotIndex: 1,
      contentTypeId: 'voice'
    });
    return { collectedId, imageSetId, audioSetId, content };
  }

  const finalize = (contentId: number) =>
    request(app)
      .post(`/api/contents/${contentId}/finalize`)
      .send({
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'voice', title: '音声の差分' }],
        contentTypeId: 'manga'
      });

  it('音声の束（names あり）を差分に、画像を本体にすると、差分の ContentFile に元の名前が入り本体は null', async () => {
    const { content } = await setup(['intro.mp3', 'verse.mp3']);

    const res = await finalize(content.id);
    expect(lastEvent(parseNdjson(res.text))).toMatchObject({ type: 'result', success: true });

    const variant = await db.content.findFirstOrThrow({ where: { parentContentId: content.id } });
    const variantFiles = await db.contentFile.findMany({ where: { contentId: variant.id } });
    // 保存名（0001.mp3 / 0002.mp3）に元の名前が付く。fileName は変わらない
    expect(Object.fromEntries(variantFiles.map((f) => [f.fileName, f.originalName]))).toEqual({
      '0001.mp3': 'intro.mp3',
      '0002.mp3': 'verse.mp3'
    });
    const mainFiles = await db.contentFile.findMany({ where: { contentId: content.id } });
    expect(mainFiles.every((f) => f.originalName === null)).toBe(true);
  });

  it('finalize が失敗したら元の名前は書かない', async () => {
    const { content } = await setup(['intro.mp3']);
    const broken = path.join(dataDir, '.staging', String(content.id), 'slot_2');
    fs.mkdirSync(broken, { recursive: true });
    fs.writeFileSync(path.join(broken, 'a.pdf'), 'dummy');
    fs.writeFileSync(path.join(broken, 'b.pdf'), 'dummy');

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        slots: [
          { contentTypeId: 'manga' },
          { contentTypeId: 'voice', title: '音声の差分' },
          { contentTypeId: 'manga' }
        ],
        contentTypeId: 'manga'
      });

    expect(lastEvent(parseNdjson(res.text))).toMatchObject({ type: 'result', success: false });
    expect(vi.mocked(applyCollectedOriginalNames)).not.toHaveBeenCalled();
    expect(await db.contentFile.count({ where: { originalName: { not: null } } })).toBe(0);
  });

  it('名前の適用が失敗しても、印付け・置き場の片付け・記事の書き換えは進む', async () => {
    const { collectedId, imageSetId, audioSetId, content } = await setup(['intro.mp3']);
    const article = await createChildArticle(db, dataDir, content.id, {
      body: '![](ta:images/1)',
      collectedId
    });
    vi.mocked(applyCollectedOriginalNames).mockRejectedValueOnce(new Error('boom'));

    const res = await finalize(content.id);
    expect(lastEvent(parseNdjson(res.text))).toMatchObject({ type: 'result', success: true });

    for (const id of [imageSetId, audioSetId]) {
      expect(
        (await db.collectedFileSet.findUniqueOrThrow({ where: { id } })).importedAt
      ).not.toBeNull();
      expect(fs.existsSync(fileSetDir(dataDir, id))).toBe(false);
    }
    const row = await db.content.findUniqueOrThrow({ where: { id: article.id } });
    expect(fs.readFileSync(path.join(dataDir, row.path!, 'article.md'), 'utf8')).toBe(
      '![](ta:page/1)'
    );
  });
});
