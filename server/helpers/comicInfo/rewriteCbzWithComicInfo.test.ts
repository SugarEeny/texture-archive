// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createHash } from 'crypto';
import { ZipArchive } from 'archiver';
import { ZipReader, BlobReader, type FileEntry } from '@zip.js/zip.js';
import { rewriteCbzWithComicInfo, assertNotEncrypted } from './rewriteCbzWithComicInfo';
import { listCbzImageNames, countCbzImagePages } from '../cbzReader';
import { readComicInfo, resetComicInfoCacheForTest } from './comicInfoReader';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-rewrite-cbz-test-'));
  resetComicInfoCacheForTest();
});

afterEach(() => {
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
});

const FIXED_DATE = new Date('2021-05-06T07:08:00Z');

type BuildEntry = { name: string; buffer: Buffer; store?: boolean };

async function buildCbz(destPath: string, entries: BuildEntry[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) {
      archive.append(e.buffer, { name: e.name, store: e.store, date: FIXED_DATE });
    }
    archive.finalize();
  });
}

function sha256File(p: string): string {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function readEntries(cbzPath: string): Promise<FileEntry[]> {
  const blob = await fs.openAsBlob(cbzPath);
  const reader = new ZipReader(new BlobReader(blob));
  try {
    const entries = await reader.getEntries();
    return entries.filter((e): e is FileEntry => !e.directory);
  } finally {
    await reader.close();
  }
}

const imageEntry = (n: number): BuildEntry => ({
  name: `${String(n).padStart(3, '0')}.jpg`,
  buffer: Buffer.from(`image-data-${n}`.repeat(20)),
  store: true
});

describe('rewriteCbzWithComicInfo', () => {
  it('画像エントリの名前・順序を保つ', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    const tmpPath = path.join(tmpDir, 'out.cbz');
    await buildCbz(srcPath, [imageEntry(1), imageEntry(2), imageEntry(3)]);

    const result = await rewriteCbzWithComicInfo({
      srcPath,
      tmpPath,
      xml: '<ComicInfo><PageCount>3</PageCount></ComicInfo>'
    });

    expect(result).toEqual({ copiedImages: 3, copiedEntries: 3 });
    expect(await listCbzImageNames(tmpPath)).toEqual(['001.jpg', '002.jpg', '003.jpg']);
    expect(await countCbzImagePages(tmpPath)).toBe(3);
    expect(await listCbzImageNames(srcPath)).toEqual(await listCbzImageNames(tmpPath));
  });

  it('CRC32・圧縮方式・mtime（DOS 秒精度）を保存する', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    const tmpPath = path.join(tmpDir, 'out.cbz');
    await buildCbz(srcPath, [
      imageEntry(1), // store
      { name: 'note.txt', buffer: Buffer.from('hello world '.repeat(50)) } // deflate（既定）
    ]);

    await rewriteCbzWithComicInfo({ srcPath, tmpPath, xml: '<ComicInfo/>' });

    const srcEntries = new Map((await readEntries(srcPath)).map((e) => [e.filename, e]));
    const outEntries = new Map((await readEntries(tmpPath)).map((e) => [e.filename, e]));

    for (const name of ['001.jpg', 'note.txt']) {
      const src = srcEntries.get(name)!;
      const out = outEntries.get(name)!;
      expect(out.signature).toBe(src.signature);
      expect(out.compressionMethod).toBe(src.compressionMethod);
      expect(out.lastModDate.getTime()).toBe(src.lastModDate.getTime());
      expect(out.uncompressedSize).toBe(src.uncompressedSize);
    }
    // deflate のまま（store に化けていない）
    expect(outEntries.get('note.txt')!.compressionMethod).toBe(8);
    expect(outEntries.get('001.jpg')!.compressionMethod).toBe(0);
  });

  it('ルート / 階層下 / 大小文字違いの既存 ComicInfo をすべて除き、新しい 1 件だけを先頭に入れる', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    const tmpPath = path.join(tmpDir, 'out.cbz');
    await buildCbz(srcPath, [
      { name: 'ComicInfo.xml', buffer: Buffer.from('<ComicInfo><Notes>old</Notes></ComicInfo>') },
      {
        name: 'sub/ComicInfo.xml',
        buffer: Buffer.from('<ComicInfo><Notes>nested</Notes></ComicInfo>')
      },
      {
        name: 'comicinfo.XML',
        buffer: Buffer.from('<ComicInfo><Notes>upper</Notes></ComicInfo>')
      },
      imageEntry(1)
    ]);

    await rewriteCbzWithComicInfo({
      srcPath,
      tmpPath,
      xml: '<ComicInfo><Notes>new</Notes></ComicInfo>'
    });

    const outEntries = await readEntries(tmpPath);
    const comicInfoEntries = outEntries.filter(
      (e) => path.basename(e.filename).toLowerCase() === 'comicinfo.xml'
    );
    expect(comicInfoEntries).toHaveLength(1);
    expect(outEntries[0]!.filename).toBe('ComicInfo.xml');

    const reader = new ZipReader(new BlobReader(await fs.openAsBlob(tmpPath)));
    try {
      const entries = await reader.getEntries();
      const target = entries.find((e) => e.filename === 'ComicInfo.xml') as FileEntry;
      const { TextWriter } = await import('@zip.js/zip.js');
      const xml = await target.getData(new TextWriter());
      expect(xml).toContain('<Notes>new</Notes>');
    } finally {
      await reader.close();
    }
  });

  it('ディレクトリエントリを含む cbz でも壊れない', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    const tmpPath = path.join(tmpDir, 'out.cbz');
    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(srcPath);
      const archive = new ZipArchive({ zlib: { level: 6 } });
      out.on('close', () => resolve());
      archive.on('error', reject);
      archive.pipe(out);
      archive.append(Buffer.alloc(0), { name: 'sub/', date: FIXED_DATE });
      archive.append(imageEntry(1).buffer, { name: 'sub/001.jpg', store: true, date: FIXED_DATE });
      archive.finalize();
    });

    const result = await rewriteCbzWithComicInfo({
      srcPath,
      tmpPath,
      xml: '<ComicInfo/>'
    });

    expect(result).toEqual({ copiedImages: 1, copiedEntries: 1 });
    expect(await listCbzImageNames(tmpPath)).toEqual(['001.jpg']);
  });

  it('書き込んだ ComicInfo が readComicInfo で ok になる整合した XML を書ける', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    const tmpPath = path.join(tmpDir, 'out.cbz');
    await buildCbz(srcPath, [imageEntry(1), imageEntry(2)]);

    const xml = `<ComicInfo><PageCount>2</PageCount><Pages><Page Image="0"/><Page Image="1"/></Pages></ComicInfo>`;
    await rewriteCbzWithComicInfo({ srcPath, tmpPath, xml });

    const result = await readComicInfo(tmpPath, 2);
    expect(result.ok).toBe(true);
  });

  it('失敗時（tmpPath の親ディレクトリが無い）は src が不変で tmp も残らない', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    await buildCbz(srcPath, [imageEntry(1)]);
    const before = sha256File(srcPath);

    const tmpPath = path.join(tmpDir, 'no-such-dir', 'out.cbz');
    await expect(
      rewriteCbzWithComicInfo({ srcPath, tmpPath, xml: '<ComicInfo/>' })
    ).rejects.toThrow();

    expect(sha256File(srcPath)).toBe(before);
    expect(fs.existsSync(tmpPath)).toBe(false);
  });

  it('失敗時（tmpPath が読取専用ディレクトリ）は src が不変で tmp も残らない', async () => {
    const srcPath = path.join(tmpDir, 'src.cbz');
    await buildCbz(srcPath, [imageEntry(1)]);
    const before = sha256File(srcPath);

    const roDir = path.join(tmpDir, 'ro');
    fs.mkdirSync(roDir);
    fs.chmodSync(roDir, 0o555);
    const tmpPath = path.join(roDir, 'out.cbz');
    try {
      await expect(
        rewriteCbzWithComicInfo({ srcPath, tmpPath, xml: '<ComicInfo/>' })
      ).rejects.toThrow();

      expect(sha256File(srcPath)).toBe(before);
      expect(fs.existsSync(tmpPath)).toBe(false);
    } finally {
      fs.chmodSync(roDir, 0o755);
    }
  });
});

describe('assertNotEncrypted', () => {
  it('encrypted なエントリは throw する', () => {
    expect(() => assertNotEncrypted({ filename: 'secret.jpg', encrypted: true })).toThrow(
      /encrypted/
    );
  });

  it('encrypted でなければ何もしない', () => {
    expect(() => assertNotEncrypted({ filename: 'plain.jpg', encrypted: false })).not.toThrow();
  });
});
