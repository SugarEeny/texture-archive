// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ZipArchive } from 'archiver';
import { createTestDb } from '../../test/createTestApp';
import { loadComicInfoSource } from './loadComicInfoSource';
import { MDC_NOTES_SIGNATURE } from './comicInfoVocabulary';

const db = createTestDb('test151.db');
const dataDir = '/tmp/comicInfoSource-test';

/** existing 判定用の cbz を dataDir 配下に作る（画像1枚 + ComicInfo.xml。notes が null なら Notes 要素を省く） */
async function buildCbzWithComicInfo(destPath: string, notes: string | null): Promise<void> {
  await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
  const xml = notes
    ? `<ComicInfo><Notes>${notes}</Notes></ComicInfo>`
    : '<ComicInfo><PageCount>1</PageCount></ComicInfo>';
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    archive.append(Buffer.from(xml), { name: 'ComicInfo.xml' });
    archive.append(Buffer.from('image-data'), { name: '001.jpg', store: true });
    archive.finalize();
  });
}

async function ensureMasters() {
  for (const [id, name] of [
    ['manga', '漫画'],
    ['cg', 'CG集'],
    ['video', '動画']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  for (const [id, name] of [
    ['author', '作者'],
    ['illust', 'イラスト']
  ] as const) {
    await db.creatorType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
}

beforeEach(async () => {
  await db.contentPageAttribute.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.contentCreatorAssignment.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await db.creator.deleteMany();
  await db.tag.deleteMany();
  await db.publisher.deleteMany();
  await db.series.deleteMany();
  await ensureMasters();
});

type ContentFileInput = { fileIndex: number; fileName: string | null; length: number | null };

async function createContent(overrides: {
  contentTypeId: string;
  path?: string | null;
  files?: ContentFileInput[];
  deletedAt?: Date | null;
}) {
  const content = await db.content.create({
    data: {
      title: 'テスト作品',
      contentTypeId: overrides.contentTypeId,
      // ?? だと path:null 明示指定がデフォルトに丸め込まれるため 'path' in で判定する
      path: 'path' in overrides ? (overrides.path ?? null) : 'test/1',
      deletedAt: overrides.deletedAt ?? null
    }
  });
  for (const f of overrides.files ?? [{ fileIndex: 0, fileName: '1.cbz', length: 3 }]) {
    await db.contentFile.create({ data: { contentId: content.id, ...f } });
  }
  return content;
}

describe('loadComicInfoSource — 対象判定', () => {
  it('manga は ok', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result?.ok).toBe(true);
  });

  it('cg は ok', async () => {
    const content = await createContent({ contentTypeId: 'cg' });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result?.ok).toBe(true);
  });

  it('video は unsupported', async () => {
    const content = await createContent({ contentTypeId: 'video' });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('PDF backed（1ファイル目が .pdf）は unsupported', async () => {
    const content = await createContent({
      contentTypeId: 'manga',
      files: [{ fileIndex: 0, fileName: 'book.pdf', length: 5 }]
    });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('複数ファイルは multi-file', async () => {
    const content = await createContent({
      contentTypeId: 'manga',
      files: [
        { fileIndex: 0, fileName: '1.cbz', length: 3 },
        { fileIndex: 1, fileName: '2.cbz', length: 3 }
      ]
    });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'multi-file' });
  });

  it('path が無ければ unsupported', async () => {
    const content = await createContent({ contentTypeId: 'manga', path: null });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('ページ数（ContentFile.length）が 0 なら no-pages', async () => {
    const content = await createContent({
      contentTypeId: 'manga',
      files: [{ fileIndex: 0, fileName: '1.cbz', length: 0 }]
    });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result).toEqual({ ok: false, reason: 'no-pages' });
  });

  it('存在しない id は null', async () => {
    const result = await loadComicInfoSource(db, 999999, dataDir);
    expect(result).toBeNull();
  });

  it('削除済み（deletedAt あり）は null', async () => {
    const content = await createContent({ contentTypeId: 'manga', deletedAt: new Date() });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    expect(result).toBeNull();
  });
});

describe('loadComicInfoSource — ページの合成', () => {
  it('ページ属性が (fileIndex, entryIndex) 経由で正しいページへ載る', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    await db.contentPageAttribute.create({
      data: {
        contentId: content.id,
        fileIndex: 0,
        entryIndex: 1, // 2ページ目（page - 1）
        type: 'Story',
        doublePage: true,
        bookmark: '第1話'
      }
    });

    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');

    expect(result.source.pages).toEqual([
      { page: 1, type: null, doublePage: null, bookmark: null, isWide: null },
      { page: 2, type: 'Story', doublePage: true, bookmark: '第1話', isWide: null },
      { page: 3, type: null, doublePage: null, bookmark: null, isWide: null }
    ]);
  });

  it('ImageMeta が無いページは isWide:null、横長は true、縦長は false', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    await db.imageMeta.create({
      data: {
        contentId: content.id,
        fileIndex: 0,
        entryIndex: 0, // 1ページ目: 横長
        pHash64: 'a',
        pHash256: 'b',
        width: 1600,
        height: 900
      }
    });
    await db.imageMeta.create({
      data: {
        contentId: content.id,
        fileIndex: 0,
        entryIndex: 2, // 3ページ目: 縦長
        pHash64: 'c',
        pHash256: 'd',
        width: 900,
        height: 1600
      }
    });
    // 2ページ目（entryIndex=1）は ImageMeta 無し

    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');

    expect(result.source.pages.map((p) => p.isWide)).toEqual([true, null, false]);
  });
});

describe('loadComicInfoSource — creators / tags の並び', () => {
  it('creators は creatorTypeId, creatorId 昇順で返る（逆順に insert しても）', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const c1 = await db.creator.create({ data: { name: 'creator-1' } });
    const c2 = await db.creator.create({ data: { name: 'creator-2' } });
    const c3 = await db.creator.create({ data: { name: 'creator-3' } });

    // 挿入順をわざと昇順と食い違わせる: illust(c3) → illust(c1) → author(c2)
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: c3.id, creatorTypeId: 'illust' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: c1.id, creatorTypeId: 'illust' }
    });
    await db.contentCreatorAssignment.create({
      data: { contentId: content.id, creatorId: c2.id, creatorTypeId: 'author' }
    });

    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');

    expect(result.source.creators).toEqual([
      { name: 'creator-2', creatorTypeId: 'author' },
      { name: 'creator-1', creatorTypeId: 'illust' },
      { name: 'creator-3', creatorTypeId: 'illust' }
    ]);
  });

  it('tags は tagId 昇順で返る（逆順に insert しても）', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const t1 = await db.tag.create({ data: { title: 'tag-1' } });
    const t2 = await db.tag.create({ data: { title: 'tag-2' } });
    const t3 = await db.tag.create({ data: { title: 'tag-3' } });

    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: t3.id } });
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: t1.id } });
    await db.contentTagAssignment.create({ data: { contentId: content.id, tagId: t2.id } });

    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');

    expect(result.source.tagNames).toEqual(['tag-1', 'tag-2', 'tag-3']);
  });
});

describe('loadComicInfoSource — publisherName', () => {
  it('サブスク作品（contentPurchase 無し）は null', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');
    expect(result.source.publisherName).toBeNull();
  });

  it('購入作品は ContentPurchase.publisher.name', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const publisher = await db.publisher.create({ data: { name: 'さんぷる社' } });
    await db.contentPurchase.create({ data: { contentId: content.id, publisherId: publisher.id } });

    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');
    expect(result.source.publisherName).toBe('さんぷる社');
  });
});

describe('loadComicInfoSource — existing / writtenHash', () => {
  it('cbz 実体が無ければ existing:none（縮退）', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const result = await loadComicInfoSource(db, content.id, dataDir);
    if (!result?.ok) throw new Error('unreachable');
    expect(result.existing).toBe('none');
  });

  it('writtenHash/writtenAt は未書き込みなら null、書き込み済みなら DB の値で返る', async () => {
    const content = await createContent({ contentTypeId: 'manga' });
    const before = await loadComicInfoSource(db, content.id, dataDir);
    if (!before?.ok) throw new Error('unreachable');
    expect(before.writtenHash).toBeNull();
    expect(before.writtenAt).toBeNull();

    const writtenAt = new Date('2024-01-01T00:00:00.000Z');
    await db.content.update({
      where: { id: content.id },
      data: { comicInfoWrittenHash: 'abc123', comicInfoWrittenAt: writtenAt }
    });

    const after = await loadComicInfoSource(db, content.id, dataDir);
    if (!after?.ok) throw new Error('unreachable');
    expect(after.writtenHash).toBe('abc123');
    expect(after.writtenAt).toEqual(writtenAt);
  });

  it('mdc の署名入り ComicInfo.xml を持つ cbz は existing:mdc', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-comicinfo-source-test-'));
    try {
      const content = await createContent({ contentTypeId: 'manga' });
      const absolutePath = path.join(tmpDir, 'test/1', '1.cbz');
      await buildCbzWithComicInfo(absolutePath, MDC_NOTES_SIGNATURE);

      const result = await loadComicInfoSource(db, content.id, tmpDir);
      if (!result?.ok) throw new Error('unreachable');
      expect(result.existing).toBe('mdc');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('署名の無い ComicInfo.xml を持つ cbz は existing:foreign', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-comicinfo-source-test-'));
    try {
      const content = await createContent({ contentTypeId: 'manga' });
      const absolutePath = path.join(tmpDir, 'test/1', '1.cbz');
      await buildCbzWithComicInfo(absolutePath, '他のツールが書いた注記');

      const result = await loadComicInfoSource(db, content.id, tmpDir);
      if (!result?.ok) throw new Error('unreachable');
      expect(result.existing).toBe('foreign');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
