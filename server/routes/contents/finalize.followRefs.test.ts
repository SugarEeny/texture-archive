// @vitest-environment node
/**
 * 作品の作り直し（keep リビルド）で、記事本文の既存の参照（ta:page/N など）の番号が
 * 追従することの結合テスト。消えたページは別の画像を指さず ta:removed/… になる。
 * 記事を作る・消すため専用 numbered DB（test231）を使う。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { createContentsFinalizeRouter } from './finalize';
import { archiveImagesToCbz } from '../../helpers/storage';
import {
  createChildArticle,
  saveArticleBody
} from '../../helpers/contentArticle/articleVariantService';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

const db = createTestDb('test231.db');

let dataDir: string;
let app: express.Application;

const png = (n: number): Promise<Buffer> =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: n, g: n, b: n } } })
    .png()
    .toBuffer();

function lastEvent(text: string): FinalizeEvent {
  const lines = text.split('\n').filter(Boolean);
  return JSON.parse(lines[lines.length - 1]) as FinalizeEvent;
}

/** 実 cbz を作り、ContentFile を 1 行（content.cbz）付けた作品 */
async function createCbzContent(
  names: string[],
  extra: { parentContentId?: number; title?: string } = {}
) {
  const content = await db.content.create({
    data: {
      title: extra.title ?? '作品',
      contentTypeId: 'manga',
      parentContentId: extra.parentContentId
    }
  });
  const dir = path.join(dataDir, 'contents', 'other', String(content.id));
  fs.mkdirSync(dir, { recursive: true });
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-follow-stage-'));
  const tempFiles = [];
  for (let i = 0; i < names.length; i++) {
    const p = path.join(stage, names[i]);
    fs.writeFileSync(p, await png(i * 30));
    tempFiles.push({ path: p, originalName: names[i] });
  }
  await archiveImagesToCbz(dir, tempFiles);
  await db.content.update({
    where: { id: content.id },
    data: { path: `contents/other/${content.id}` }
  });
  await db.contentFile.create({
    data: { contentId: content.id, fileIndex: 0, fileName: 'content.cbz', length: names.length }
  });
  return content;
}

async function stageImages(contentId: number, slot: number, names: string[]): Promise<void> {
  const dir = path.join(dataDir, '.staging', String(contentId), `slot_${slot}`);
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < names.length; i++)
    fs.writeFileSync(path.join(dir, names[i]), await png(200 + i));
}

const keepOf = (...names: string[]) => names.map((entryName) => ({ fileIndex: 0, entryName }));
/** 作品（本体）の子の記事（.md） */
const articleOf = (contentId: number, body: string) =>
  createChildArticle(db, dataDir, contentId, { body });
const bodyOf = async (id: number) => {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFileSync(path.join(dataDir, row.path!, 'article.md'), 'utf8');
};
/** 追従が記事の一覧を引いた（contentTypeId='article' の findMany）直後に差し込む */
function onArticleList(hook: () => Promise<void>): void {
  const real = db.content.findMany.bind(db.content);
  vi.spyOn(db.content, 'findMany').mockImplementation((async (args: {
    where?: { contentTypeId?: string };
  }) => {
    const rows = await real(args as never);
    if (args?.where?.contentTypeId === 'article') await hook();
    return rows;
  }) as never);
}
const finalize = (id: number, slots: object[], contentTypeId = 'manga') =>
  request(app).post(`/api/contents/${id}/finalize`).send({ contentTypeId, slots });

async function cleanup(): Promise<void> {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.content.deleteMany();
}

beforeEach(async () => {
  await ensureTestUser(db);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-follow-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));
  await cleanup();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['video', '動画'],
    ['article', '記事']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const THREE = '![a](ta:page/1) ![b](ta:page/2) ![c](ta:page/3)';

describe('finalize の作り直し → 記事の既存の参照の追従', () => {
  it('途中のページを削除すると後ろが詰まり、消えたページは別の画像を指さない', async () => {
    const content = await createCbzContent(['p1.png', 'p2.png', 'p3.png']);
    const article = await articleOf(content.id, `${THREE} [x](https://e.test/p/2)`);

    const res = await finalize(content.id, [{ keep: keepOf('p1.png', 'p3.png') }]);

    expect(lastEvent(res.text)).toMatchObject({ success: true });
    expect(await bodyOf(article.id)).toBe(
      '![a](ta:page/1) ![b](ta:removed/page/2) ![c](ta:page/2) [x](https://e.test/p/2)'
    );
  });

  it('先頭に新規ページが入ると、既存の参照が後ろへずれる', async () => {
    const content = await createCbzContent(['p1.png', 'p2.png', 'p3.png']);
    const article = await articleOf(content.id, THREE);
    await stageImages(content.id, 0, ['p0.png']);

    await finalize(content.id, [{ keep: keepOf('p1.png', 'p2.png', 'p3.png') }]);

    expect(await bodyOf(article.id)).toBe('![a](ta:page/2) ![b](ta:page/3) ![c](ta:page/4)');
  });

  it('差分の作り直しは、親の記事の ta:content/<差分>/page/N を追従し、短い形は触らない', async () => {
    const parent = await createCbzContent(['a.png', 'b.png'], { title: '親' });
    const variant = await createCbzContent(['p1.png', 'p2.png', 'p3.png'], {
      parentContentId: parent.id,
      title: '親'
    });
    const article = await articleOf(
      parent.id,
      `![](ta:page/2) ![](ta:content/${variant.id}/page/3) ![](ta:content/${variant.id}/page/2)`
    );

    const res = await finalize(parent.id, [
      {},
      { existingContentId: variant.id, keep: keepOf('p1.png', 'p3.png') }
    ]);

    expect(lastEvent(res.text)).toMatchObject({ success: true });
    expect(await bodyOf(article.id)).toBe(
      `![](ta:page/2) ![](ta:content/${variant.id}/page/2) ![](ta:removed/content/${variant.id}/page/2)`
    );
  });

  it('動画の ta:file/N は fileIndex の変化に追従する', async () => {
    const content = await db.content.create({ data: { title: '動画', contentTypeId: 'video' } });
    const dir = path.join(dataDir, 'contents', 'other', String(content.id));
    fs.mkdirSync(dir, { recursive: true });
    for (const n of ['a.mp4', 'b.mp4']) fs.writeFileSync(path.join(dir, n), n);
    await db.content.update({
      where: { id: content.id },
      data: { path: `contents/other/${content.id}` }
    });
    for (const [i, n] of ['a.mp4', 'b.mp4'].entries()) {
      await db.contentFile.create({ data: { contentId: content.id, fileIndex: i, fileName: n } });
    }
    const article = await articleOf(content.id, '![](ta:file/0) ![](ta:file/1)');

    const res = await finalize(
      content.id,
      [{ keep: [{ fileIndex: 1, entryName: null }] }],
      'video'
    );

    expect(lastEvent(res.text)).toMatchObject({ success: true });
    expect(await bodyOf(article.id)).toBe('![](ta:removed/file/0) ![](ta:file/0)');
  });

  it('保存前の参照は追従の対象にせず、作り直し後の状態から解決する', async () => {
    const content = await createCbzContent(['p1.png', 'p2.png', 'p3.png']);
    const article = await articleOf(
      content.id,
      '![](ta:page/3) ![](ta:pending/main/f/z.png) ![](ta:page/2)'
    );
    await stageImages(content.id, 0, ['z.png']);

    await finalize(content.id, [{ slotKey: 'main', keep: keepOf('p1.png', 'p3.png') }]);

    // p1, p3, z.png の順。旧 3 → 2、旧 2 は消えた。pending の z.png は 3 ページ目（追従に巻き込まれていれば 2 になる）
    expect(await bodyOf(article.id)).toBe('![](ta:page/2) ![](ta:page/3) ![](ta:removed/page/2)');
  });

  it('消えた印はそのまま残る', async () => {
    const content = await createCbzContent(['p1.png', 'p2.png']);
    const body = '![](ta:removed/page/9) ![](ta:page/1)';
    const article = await articleOf(content.id, body);

    await finalize(content.id, [{ keep: keepOf('p1.png') }]);

    expect(await bodyOf(article.id)).toBe(body);
  });

  it('追従の途中で人が保存しても、その編集を失わず最新の本文へ追従をかける', async () => {
    const content = await createCbzContent(['p1.png', 'p2.png', 'p3.png']);
    const article = await articleOf(content.id, THREE);
    let edited = false;
    onArticleList(async () => {
      if (edited) return;
      edited = true;
      await saveArticleBody(db, dataDir, article.id, '人が直した本文 ![](ta:page/3)');
    });

    const res = await finalize(content.id, [{ keep: keepOf('p1.png', 'p3.png') }]);

    expect(lastEvent(res.text)).toMatchObject({ success: true });
    expect(await bodyOf(article.id)).toBe('人が直した本文 ![](ta:page/2)');
  });

  it('追従が失敗しても finalize は成功し、本文は変わらない', async () => {
    const content = await createCbzContent(['p1.png', 'p2.png', 'p3.png']);
    const article = await articleOf(content.id, THREE);
    onArticleList(async () => {
      throw new Error('boom');
    });

    const res = await finalize(content.id, [{ keep: keepOf('p1.png', 'p3.png') }]);

    expect(lastEvent(res.text)).toMatchObject({ type: 'result', success: true });
    expect(await bodyOf(article.id)).toBe(THREE);
  });
});
