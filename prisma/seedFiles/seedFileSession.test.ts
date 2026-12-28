// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../server/test/createTestApp';
import { getContentLength } from '../../server/helpers/fileLength';
import { buildContentPath } from '../../server/helpers/storage/contentStorage';
import { resolvePageLocation } from '../../server/helpers/viewerPaging';
import { findFfmpeg } from './avGenerate';
import { readSeedMarker } from './seedDirs';
import { createSeedFileSession } from './seedFileSession';
import {
  buildDocumentSpec,
  buildSeedFileSpec,
  buildVariantSpec,
  type SeedFileSpec
} from './seedFileSpec';

// content 系を無条件 deleteMany するため専用 numbered DB を使う
const db = createTestDb('test238.db');
let ffmpeg: string | null = null;

let dataDir: string;
let cacheRoot: string;

async function clearDb() {
  await db.contentPurchase.deleteMany();
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.publisher.deleteMany();
}

async function makeContent(contentTypeId: string, title: string, parentContentId?: number) {
  const publisher = parentContentId
    ? null
    : await db.publisher.create({ data: { name: `出版社 ${title}` } });
  return db.content.create({
    data: {
      title,
      contentTypeId,
      parentContentId: parentContentId ?? null,
      ...(publisher ? { contentPurchase: { create: { publisherId: publisher.id } } } : {})
    }
  });
}

function spec(title: string, type: string, count?: number): SeedFileSpec {
  const s = buildSeedFileSpec({ title, contentTypeId: type, fileCount: count });
  if (!s) throw new Error('spec');
  return s;
}

function newSession(extra: Parameters<typeof createSeedFileSession>[0] = {}) {
  return createSeedFileSession({ cacheRoot, ffmpeg, concurrency: 2, ...extra });
}

beforeAll(async () => {
  ffmpeg = await findFfmpeg();
});
beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-session-data-'));
  cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-session-cache-'));
  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG'],
    ['image', '画像'],
    ['voice', 'ボイス'],
    ['video', '動画'],
    ['files', 'その他ファイル'],
    ['novel', '小説']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  await clearDb();
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(cacheRoot, { recursive: true, force: true });
});
afterAll(async () => {
  await clearDb();
});

describe('flush: ページ系', () => {
  it('manga の cbz を配置し、path・ContentFile・ImageMeta・サムネイル・1 ページ目・目印がそろう', async () => {
    const c = await makeContent('manga', '漫画A');
    const session = newSession();
    session.add(c.id, spec('漫画A', 'manga', 3));
    await session.flush(db, dataDir);

    const row = await db.content.findUniqueOrThrow({
      where: { id: c.id },
      include: { contentFiles: true }
    });
    expect(row.path).toBe(`contents/${c.id}`);
    expect(row.contentFiles).toHaveLength(1);
    expect(row.contentFiles[0]).toMatchObject({ fileName: 'content.cbz', length: 3 });
    expect(await db.imageMeta.count({ where: { contentId: c.id } })).toBe(3);
    expect(row.thumbnailPath).toBeTruthy();
    expect(fs.existsSync(path.join(dataDir, row.thumbnailPath ?? ''))).toBe(true);

    const loc = resolvePageLocation(row, 1, dataDir);
    expect(fs.existsSync(loc.absolutePath)).toBe(true);
    const marker = await readSeedMarker(path.join(dataDir, row.path ?? ''));
    expect(marker?.contentId).toBe(c.id);
  });

  it('image 形式は 1 ファイル 1 ページで ImageMeta が件数どおり', async () => {
    const c = await makeContent('image', '素材');
    const session = newSession();
    session.add(c.id, spec('素材', 'image', 3));
    await session.flush(db, dataDir);
    expect(await db.contentFile.count({ where: { contentId: c.id } })).toBe(3);
    expect(await db.imageMeta.count({ where: { contentId: c.id } })).toBe(3);
    expect(
      (await db.content.findUniqueOrThrow({ where: { id: c.id } })).thumbnailPath
    ).toBeTruthy();
  });

  it('バリアントは親の owner の下に置かれ、差分グループが組まれる', async () => {
    const parent = await makeContent('cg', 'CG親');
    const variant = await makeContent('cg', 'CG親 差分', parent.id);
    const parentSpec = spec('CG親', 'cg', 4);
    const session = newSession();
    session.add(parent.id, parentSpec);
    session.add(variant.id, buildVariantSpec(parentSpec, { title: 'CG親 差分', pages: 2 }));
    await session.flush(db, dataDir);

    const p = await db.content.findUniqueOrThrow({ where: { id: parent.id } });
    const v = await db.content.findUniqueOrThrow({ where: { id: variant.id } });
    expect(path.dirname(v.path ?? '')).toBe(path.dirname(p.path ?? ''));
    expect(await db.imageMeta.count({ where: { contentId: variant.id } })).toBe(2);
    expect(
      await db.contentDiffGroupMember.count({ where: { rootContentId: parent.id } })
    ).toBeGreaterThan(0);
  });
});

describe('flush: ページ系以外', () => {
  it('files(zip) / novel(txt) を配置する', async () => {
    const g = await makeContent('files', 'ゲームX');
    const n = await makeContent('novel', '小説Y');
    const session = newSession();
    session.add(g.id, spec('ゲームX', 'files'));
    session.add(n.id, buildDocumentSpec('小説Y', 'txt'));
    await session.flush(db, dataDir);
    const files = await db.contentFile.findMany({ orderBy: { contentId: 'asc' } });
    expect(files.map((f) => f.fileName)).toEqual(['ゲームX.zip', '小説Y.txt']);
    expect(Number(files[0].fileSize)).toBeGreaterThan(500 * 1024);
  });

  it('voice と video は ffprobe の長さで ContentFile.length が入り、動画はサムネイルを持つ', async (ctx) => {
    if (!ffmpeg) return ctx.skip();
    const v = await makeContent('voice', 'ボイス');
    const m = await makeContent('video', '動画');
    const voiceSpec: SeedFileSpec = {
      kind: 'audio',
      title: 'ボイス',
      format: 'voice',
      tracks: [{ name: 'track01.mp3', durationMs: 1000, track: 1 }]
    };
    const videoSpec: SeedFileSpec = {
      kind: 'video',
      title: '動画',
      files: [{ name: 'video01.mp4', durationMs: 1000, dualAudio: false }]
    };
    const session = newSession();
    session.add(v.id, voiceSpec);
    session.add(m.id, videoSpec);
    await session.flush(db, dataDir);

    const voiceFile = await db.contentFile.findFirstOrThrow({ where: { contentId: v.id } });
    expect(Math.abs((voiceFile.length ?? 0) - 1000)).toBeLessThan(200);
    const videoRow = await db.content.findUniqueOrThrow({
      where: { id: m.id },
      include: { contentFiles: true }
    });
    const abs = path.join(dataDir, videoRow.path ?? '', 'video01.mp4');
    expect(videoRow.contentFiles[0].length).toBe(await getContentLength(abs, 'video'));
    expect(videoRow.thumbnailPath).toBeTruthy();
    // 既定では音声・動画の指紋は計算しない
    expect(await db.audioFingerprint.count({ where: { contentId: v.id } })).toBe(0);
  });

  it('ffmpeg が無いとき、音声・動画だけ DB だけの行にし、ページ系は配置する', async () => {
    const v = await makeContent('voice', 'ボイス');
    const c = await makeContent('manga', '漫画B');
    const session = newSession({ ffmpeg: null });
    session.add(v.id, spec('ボイス', 'voice', 2));
    session.add(c.id, spec('漫画B', 'manga', 2));
    await session.flush(db, dataDir);
    const rows = await db.contentFile.findMany({ where: { contentId: v.id } });
    expect(rows.map((r) => r.fileName).sort()).toEqual(['track01.mp3', 'track02.mp3']);
    expect((await db.content.findUniqueOrThrow({ where: { id: v.id } })).path).toBeNull();
    expect((await db.content.findUniqueOrThrow({ where: { id: c.id } })).path).not.toBeNull();
  });
});

describe('flush: 例外経路', () => {
  it('目印の無いフォルダがあるときは触らず、DB だけの行に落ちる', async () => {
    const c = await makeContent('manga', '漫画C');
    const dir = await buildContentPath(c.id, dataDir, db);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'mine.txt'), 'ユーザーのファイル');
    const session = newSession();
    session.add(c.id, spec('漫画C', 'manga', 3));
    await session.flush(db, dataDir);
    expect(fs.readFileSync(path.join(dir, 'mine.txt'), 'utf8')).toBe('ユーザーのファイル');
    expect(fs.existsSync(path.join(dir, 'content.cbz'))).toBe(false);
    const rows = await db.contentFile.findMany({ where: { contentId: c.id } });
    expect(rows).toEqual([expect.objectContaining({ fileName: 'content.cbz', length: 3 })]);
  });

  it('2 回 flush しても行が重複しない', async () => {
    const c = await makeContent('manga', '漫画D');
    for (let i = 0; i < 2; i++) {
      const session = newSession();
      session.add(c.id, spec('漫画D', 'manga', 3));
      await session.flush(db, dataDir);
    }
    expect(await db.contentFile.count({ where: { contentId: c.id } })).toBe(1);
    expect(await db.imageMeta.count({ where: { contentId: c.id } })).toBe(3);
  });

  it('SEED_FILES 無効（enabled: false）なら DB だけの行で、ファイルもキャッシュも作らない', async () => {
    const c = await makeContent('manga', '漫画E');
    const session = newSession({ enabled: false });
    session.add(c.id, spec('漫画E', 'manga', 5));
    await session.flush(db, dataDir);
    expect(await db.contentFile.findMany({ where: { contentId: c.id } })).toEqual([
      expect.objectContaining({ fileName: 'content.cbz', length: 5 })
    ]);
    expect(fs.existsSync(path.join(dataDir, 'contents'))).toBe(false);
    expect(fs.readdirSync(cacheRoot)).toEqual([]);
  });

  it('生成に失敗した作品は DB だけの行になり、他は配置される', async () => {
    const a = await makeContent('manga', '失敗');
    const b = await makeContent('manga', '成功');
    const session = newSession({
      generate: async (s, dir, bin) => {
        if (s.title === '失敗') throw new Error('boom');
        const { generateSpecFiles } = await import('./seedFileGenerate');
        await generateSpecFiles(s, dir, bin);
      }
    });
    session.add(a.id, spec('失敗', 'manga', 2));
    session.add(b.id, spec('成功', 'manga', 2));
    await session.flush(db, dataDir);
    expect((await db.content.findUniqueOrThrow({ where: { id: a.id } })).path).toBeNull();
    expect((await db.content.findUniqueOrThrow({ where: { id: b.id } })).path).not.toBeNull();
    expect(await db.contentFile.count({ where: { contentId: a.id } })).toBe(1);
  });
});

// seed は購入の作品を進捗の前に、サブスク / SNS の作品を最後に、と 2 回に分けて flush する
describe('flush を分けて呼ぶ', () => {
  it('2 回目の flush は 1 回目の作品を置き直さず、キャッシュの掃除は finish でだけ行う', async () => {
    const a = await makeContent('manga', '漫画G');
    const b = await makeContent('manga', '漫画H');
    const stale = path.join(cacheRoot, 'stale-key');
    fs.mkdirSync(stale);
    const session = newSession();

    session.add(a.id, spec('漫画G', 'manga', 2));
    await session.flush(db, dataDir);
    const cbzA = path.join(await buildContentPath(a.id, dataDir, db), 'content.cbz');
    const inodeA = fs.statSync(cbzA).ino;
    expect(fs.existsSync(stale)).toBe(true);

    session.add(b.id, spec('漫画H', 'manga', 2));
    await session.flush(db, dataDir);
    expect(fs.statSync(cbzA).ino).toBe(inodeA);
    expect(await db.contentFile.count({ where: { contentId: a.id } })).toBe(1);
    expect(fs.existsSync(stale)).toBe(true);

    await session.finish();
    expect(fs.existsSync(stale)).toBe(false);
    // 両方の flush で使ったキーは残る
    expect(fs.readdirSync(cacheRoot)).toHaveLength(2);
  });
});

describe('cleanup', () => {
  it('目印付きのフォルダだけ消し、消した id を返す', async () => {
    const c = await makeContent('manga', '漫画F');
    const session = newSession();
    session.add(c.id, spec('漫画F', 'manga', 2));
    await session.flush(db, dataDir);
    const dir = await buildContentPath(c.id, dataDir, db);
    expect(fs.existsSync(dir)).toBe(true);
    expect(await newSession().cleanup(dataDir)).toEqual([c.id]);
    expect(fs.existsSync(dir)).toBe(false);
  });
});
