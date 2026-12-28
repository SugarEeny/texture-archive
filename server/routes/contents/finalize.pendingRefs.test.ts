// @vitest-environment node
/**
 * finalize の成功後に、記事の本文の保存前のファイルへの参照（ta:pending/<slotKey>/…）が
 * 作品の参照（ta:page/N・ta:file/N・ta:content/<id>/…）へ書き換わることの結合テスト。
 * 番号は作り終えた後の DB / cbz から読む（cbz は実際に作られる）。
 * 記事を作る・消すため専用 numbered DB（test230）を使う。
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
import { listCbzImageNames } from '../../helpers/cbzReader';
import {
  createChildArticle,
  saveArticleBody
} from '../../helpers/contentArticle/articleVariantService';
import { rewritePendingArticleRefs } from '../../helpers/contentArticle/pendingArticleRefs';
import { formatPendingRef } from '../../helpers/contentArticle/pendingRefs';
import { stageFileSet } from '../../helpers/inbox/files/stageFileSet';
import { fileSetDir } from '../../helpers/inbox/files/fileSetPaths';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

// 音声タグの読み取り（外部ライブラリ）だけ差し替える: ファイル名 "xxx_tN.mp3" の N をトラック番号にする
vi.mock('../../helpers/audio/audioTags', () => ({
  readAudioTags: vi.fn(async (filePath: string) => {
    const m = /_t(\d+)\./.exec(filePath.split('/').pop() ?? '');
    return m
      ? { title: null, artist: null, album: null, trackNo: Number(m[1]), discNo: null }
      : null;
  })
}));

const db = createTestDb('test230.db');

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

async function stageImages(contentId: number, slot: number, names: string[]): Promise<void> {
  const dir = path.join(dataDir, '.staging', String(contentId), `slot_${slot}`);
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < names.length; i++)
    fs.writeFileSync(path.join(dir, names[i]), await png(i * 20));
}

function stageRaw(contentId: number, slot: number, files: Record<string, string>): void {
  const dir = path.join(dataDir, '.staging', String(contentId), `slot_${slot}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
}

const ref = (slotKey: string, fileName: string) =>
  formatPendingRef({ slotKey, fileName, target: { kind: 'file' } });

const createContent = (title = '作品', contentTypeId = 'manga') =>
  db.content.create({ data: { title, contentTypeId } });
/** 作品（本体）の子の記事（.md） */
const articleOf = (contentId: number, body: string, collectedId?: number) =>
  createChildArticle(db, dataDir, contentId, { body, collectedId });
const bodyOf = async (id: number) => {
  const row = await db.content.findUniqueOrThrow({ where: { id } });
  return fs.readFileSync(path.join(dataDir, row.path!, 'article.md'), 'utf8');
};
/** 書き換えが記事の一覧を引いた（contentTypeId='article' の findMany）直後に差し込む */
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

function finalize(contentId: number, slots: object[], contentTypeId = 'manga') {
  return request(app).post(`/api/contents/${contentId}/finalize`).send({ contentTypeId, slots });
}

async function cleanup(): Promise<void> {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentProgress.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
}

beforeEach(async () => {
  await ensureTestUser(db);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-pending-'));
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createContentsFinalizeRouter(db, dataDir));
  await cleanup();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['voice', 'ボイス'],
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

describe('finalize → 保存前の参照の書き換え', () => {
  it('本体の画像（cbz 化）は numeric 順の ta:page/N になり、引けない参照・他の参照は残る', async () => {
    const content = await createContent();
    await stageImages(content.id, 0, ['10.png', '2.png']);
    const body = [
      `![a](${ref('main', '10.png')})`,
      `![b](${ref('main', '2.png')})`,
      `![c](${ref('main', 'zzz.png')})`,
      `![d](${ref('unknown_slot', '2.png')})`,
      '[e](https://example.test/x.png) ![f](ta:page/9)'
    ].join('\n');
    const article = await articleOf(content.id, body);

    const res = await finalize(content.id, [{ slotKey: 'main', contentTypeId: 'manga' }]);

    expect(lastEvent(res.text)).toMatchObject({ type: 'result', success: true });
    expect(await bodyOf(article.id)).toBe(
      [
        '![a](ta:page/2)',
        '![b](ta:page/1)',
        `![c](${ref('main', 'zzz.png')})`,
        `![d](${ref('unknown_slot', '2.png')})`,
        '[e](https://example.test/x.png) ![f](ta:page/9)'
      ].join('\n')
    );
  });

  it('slotKey を送らない古いクライアントでは何も書き換えない', async () => {
    const content = await createContent();
    await stageImages(content.id, 0, ['1.png']);
    const body = `![a](${ref('main', '1.png')})`;
    const article = await articleOf(content.id, body);

    await finalize(content.id, [{ contentTypeId: 'manga' }]);

    expect(await bodyOf(article.id)).toBe(body);
  });

  it('新規の差分は ta:content/<id>/… になる（画像は page・音声はトラック順に並び替え後の file）', async () => {
    const content = await createContent();
    await stageImages(content.id, 0, ['1.png']);
    await stageImages(content.id, 1, ['b.png', 'a.png']);
    stageRaw(content.id, 2, { 'a_t2.mp3': 'a', 'b_t1.mp3': 'b' });
    const article = await articleOf(
      content.id,
      [ref('variant_1', 'a.png'), ref('variant_2', 'a_t2.mp3'), ref('variant_2', 'b_t1.mp3')]
        .map((r) => `![](${r})`)
        .join(' ')
    );

    const res = await finalize(content.id, [
      { slotKey: 'main', contentTypeId: 'manga' },
      { slotKey: 'variant_1', contentTypeId: 'manga' },
      { slotKey: 'variant_2', contentTypeId: 'voice' }
    ]);

    const result = lastEvent(res.text) as Extract<FinalizeEvent, { type: 'result'; success: true }>;
    expect(result.success).toBe(true);
    const [v1, v2] = result.variantIds.map((v) => v.id);
    // 音声はトラック番号順に並び替わる: b_t1.mp3 が 0・a_t2.mp3 が 1（保存名の自然順では逆）
    expect(await bodyOf(article.id)).toBe(
      `![](ta:content/${v1}/page/1) ![](ta:content/${v2}/file/1) ![](ta:content/${v2}/file/0)`
    );
  });

  describe('keep の作り直し', () => {
    async function setupExistingVariant(names: string[]) {
      const parent = await createContent('親');
      const variant = await db.content.create({
        data: { title: '親', contentTypeId: 'manga', parentContentId: parent.id, label: 'v' }
      });
      const dir = path.join(dataDir, 'contents', 'other', String(variant.id));
      fs.mkdirSync(dir, { recursive: true });
      const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-pr-'));
      for (const n of names) fs.writeFileSync(path.join(stage, n), 'x');
      await archiveImagesToCbz(
        dir,
        names.map((n) => ({ path: path.join(stage, n), originalName: n }))
      );
      await db.content.update({
        where: { id: variant.id },
        data: { path: `contents/other/${variant.id}` }
      });
      await db.contentFile.create({
        data: { contentId: variant.id, fileIndex: 0, fileName: 'content.cbz', length: names.length }
      });
      return { parent, variant };
    }

    it('既存の差分に同名の画像を足すと、改名された名前で ta:content/<id>/page/N を引く', async () => {
      const { parent, variant } = await setupExistingVariant(['p1.png']);
      await stageImages(parent.id, 1, ['p1.png']);
      const article = await articleOf(parent.id, `![](${ref('variant_9', 'p1.png')})`);

      const res = await finalize(parent.id, [
        {},
        {
          slotKey: 'variant_9',
          existingContentId: variant.id,
          keep: [{ fileIndex: 0, entryName: 'p1.png' }]
        }
      ]);

      expect(lastEvent(res.text)).toMatchObject({ success: true });
      const rebuilt = await db.content.findUniqueOrThrow({ where: { id: variant.id } });
      const file = await db.contentFile.findFirstOrThrow({ where: { contentId: variant.id } });
      const names = await listCbzImageNames(path.join(dataDir, rebuilt.path!, file.fileName!));
      // 既存の p1.png は残り、足した方は p1_2.png に改名されている
      expect([...names].sort()).toEqual(['p1.png', 'p1_2.png']);
      const page = names.indexOf('p1_2.png') + 1;
      expect(await bodyOf(article.id)).toBe(`![](ta:content/${variant.id}/page/${page})`);
    });

    it('本体の全置換（keep が空）でも新しい画像の位置を引く', async () => {
      const content = await createContent();
      const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-pr-'));
      fs.writeFileSync(path.join(stage, 'old.png'), 'x');
      const dir = path.join(dataDir, 'contents', 'other', String(content.id));
      fs.mkdirSync(dir, { recursive: true });
      await archiveImagesToCbz(dir, [
        { path: path.join(stage, 'old.png'), originalName: 'old.png' }
      ]);
      await db.content.update({
        where: { id: content.id },
        data: { path: `contents/other/${content.id}` }
      });
      await db.contentFile.create({
        data: { contentId: content.id, fileIndex: 0, fileName: 'content.cbz', length: 1 }
      });
      await stageImages(content.id, 0, ['10.png', '2.png']);
      const article = await articleOf(
        content.id,
        `![](${ref('main', '10.png')}) ![](${ref('main', '2.png')})`
      );

      const res = await finalize(content.id, [{ slotKey: 'main', keep: [] }]);

      expect(lastEvent(res.text)).toMatchObject({ success: true });
      expect(await bodyOf(article.id)).toBe('![](ta:page/2) ![](ta:page/1)');
    });
  });

  it('採録の参照（ta:images/n）と同居していても両方書き換わる', async () => {
    const platform = await db.platform.create({ data: { name: 'pending-refs-test' } });
    const collected = await db.collectedMetadata.create({
      data: {
        platformId: platform.id,
        externalId: 'PEND-1',
        url: 'https://example.test/PEND-1',
        payload: JSON.stringify({ title: 't', creators: [], tagNames: [] }),
        missing: '[]',
        moduleVersion: 1,
        collectedAt: new Date('2026-09-23T00:00:00.000Z')
      }
    });
    const images = [await png(1), await png(2)];
    const set = await db.collectedFileSet.create({
      data: {
        collectedId: collected.id,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify(images.map((b) => ({ bytes: b.length, sha256: 'a'.repeat(64) }))),
        fileCount: images.length,
        totalBytes: BigInt(images.reduce((s, b) => s + b.length, 0)),
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      }
    });
    const dir = fileSetDir(dataDir, set.id);
    fs.mkdirSync(dir, { recursive: true });
    images.forEach((b, i) => fs.writeFileSync(path.join(dir, `000${i + 1}.png`), b));
    const content = await createContent();
    await stageFileSet(db, dataDir, {
      collectedId: collected.id,
      setId: set.id,
      contentId: content.id,
      slotIndex: 0
    });
    // 採録の 2 枚に加えて、手元の画像も足す
    await stageImages(content.id, 0, ['extra.png']);
    const article = await articleOf(
      content.id,
      `![](ta:images/1) ![](${ref('main', 'extra.png')})`,
      collected.id
    );

    const res = await finalize(content.id, [{ slotKey: 'main', contentTypeId: 'manga' }]);

    expect(lastEvent(res.text)).toMatchObject({ success: true });
    // 0001.png < 0002.png < extra.png（numeric・ベースネーム順）
    expect(await bodyOf(article.id)).toBe('![](ta:page/1) ![](ta:page/3)');
  });

  it('書き換え後にもう一度呼んでも変わらない（冪等）', async () => {
    const content = await createContent();
    await stageImages(content.id, 0, ['1.png']);
    const article = await articleOf(content.id, `![](${ref('main', '1.png')})`);
    await finalize(content.id, [{ slotKey: 'main', contentTypeId: 'manga' }]);
    const once = await bodyOf(article.id);
    expect(once).toBe('![](ta:page/1)');

    const changed = await rewritePendingArticleRefs(db, dataDir, content.id, [
      { slotKey: 'main', contentId: content.id }
    ]);

    expect(changed).toBe(0);
    expect(await bodyOf(article.id)).toBe(once);
  });

  it('書き換えが途中で失敗しても finalize は成功し、本文は変わらない', async () => {
    const content = await createContent();
    await stageImages(content.id, 0, ['1.png']);
    const body = `![](${ref('main', '1.png')})`;
    const article = await articleOf(content.id, body);
    onArticleList(async () => {
      throw new Error('boom');
    });

    const res = await finalize(content.id, [{ slotKey: 'main', contentTypeId: 'manga' }]);

    expect(lastEvent(res.text)).toMatchObject({ type: 'result', success: true });
    expect(await bodyOf(article.id)).toBe(body);
  });

  it('書き換えの途中で人が保存しても、その編集を失わず最新の本文へ書き換えをかける', async () => {
    const content = await createContent();
    await stageImages(content.id, 0, ['1.png']);
    const article = await articleOf(content.id, `![](${ref('main', '1.png')})`);
    let edited = false;
    onArticleList(async () => {
      if (edited) return;
      edited = true;
      await saveArticleBody(db, dataDir, article.id, `人が直した本文 ![](${ref('main', '1.png')})`);
    });

    const res = await finalize(content.id, [{ slotKey: 'main', contentTypeId: 'manga' }]);

    expect(lastEvent(res.text)).toMatchObject({ success: true });
    expect(await bodyOf(article.id)).toBe('人が直した本文 ![](ta:page/1)');
  });
});
