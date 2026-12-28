// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import {
  readCbzPage,
  countCbzImagePages,
  iterateCbzImageBuffers,
  listCbzImageNames,
  resetCbzSortCacheForTest,
  _cbzSortCacheSizeForTest
} from './cbzReader';
import { archiveOpenSemaphore, ARCHIVE_OPEN_CONCURRENCY } from './archiveEntries';
import { ArchiveEntryTooLargeError, MAX_ENTRY_READ_BYTES } from './archiveLimits';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cbzreader-test-'));
});

afterEach(() => {
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
});

const makePng = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 10, height: 10, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

const makeJpeg = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 10, height: 10, channels: 3, background: { r, g, b } } })
    .jpeg()
    .toBuffer();

async function buildCbz(
  destPath: string,
  entries: { name: string; buffer: Buffer }[]
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) {
      archive.append(e.buffer, { name: e.name });
    }
    archive.finalize();
  });
}

// ===================== readCbzPage =====================

describe('readCbzPage', () => {
  it('PNG cbz の entryIndex=0 → buffer 一致 + mimeType=image/png', async () => {
    const cbzPath = path.join(tmpDir, 'test.cbz');
    const [b1, b2, b3] = await Promise.all([
      makePng(255, 0, 0),
      makePng(0, 255, 0),
      makePng(0, 0, 255)
    ]);
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: b1 },
      { name: '2.png', buffer: b2 },
      { name: '3.png', buffer: b3 }
    ]);

    const result = await readCbzPage(cbzPath, 0);

    expect(result.mimeType).toBe('image/png');
    expect(Buffer.compare(result.buffer, b1)).toBe(0);
  });

  it('entryIndex=2 → 3 枚目の buffer', async () => {
    const cbzPath = path.join(tmpDir, 'test.cbz');
    const [b1, b2, b3] = await Promise.all([
      makePng(10, 0, 0),
      makePng(20, 0, 0),
      makePng(30, 0, 0)
    ]);
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: b1 },
      { name: '2.png', buffer: b2 },
      { name: '3.png', buffer: b3 }
    ]);

    const result = await readCbzPage(cbzPath, 2);

    expect(Buffer.compare(result.buffer, b3)).toBe(0);
  });

  it('.jpg 拡張子 → mimeType=image/jpeg', async () => {
    const cbzPath = path.join(tmpDir, 'jpeg.cbz');
    const buf = await makeJpeg(100, 100, 100);
    await buildCbz(cbzPath, [{ name: 'page1.jpg', buffer: buf }]);

    const result = await readCbzPage(cbzPath, 0);
    expect(result.mimeType).toBe('image/jpeg');
  });

  it('.jpeg 拡張子 → mimeType=image/jpeg', async () => {
    const cbzPath = path.join(tmpDir, 'jpeg2.cbz');
    const buf = await makeJpeg(50, 50, 50);
    await buildCbz(cbzPath, [{ name: 'page1.jpeg', buffer: buf }]);

    const result = await readCbzPage(cbzPath, 0);
    expect(result.mimeType).toBe('image/jpeg');
  });

  it('数値ソート: page2.png, page10.png, page1.png → entryIndex=0 は page1.png の内容', async () => {
    const cbzPath = path.join(tmpDir, 'sort.cbz');
    const [b1, b2, b10] = await Promise.all([
      makePng(1, 0, 0),
      makePng(2, 0, 0),
      makePng(10, 0, 0)
    ]);
    await buildCbz(cbzPath, [
      { name: 'page2.png', buffer: b2 },
      { name: 'page10.png', buffer: b10 },
      { name: 'page1.png', buffer: b1 }
    ]);

    const result = await readCbzPage(cbzPath, 0);
    expect(Buffer.compare(result.buffer, b1)).toBe(0);
  });

  it('画像以外のエントリ（.txt, .json）は無視され、画像のみカウント', async () => {
    const cbzPath = path.join(tmpDir, 'mixed.cbz');
    const img = await makePng(200, 200, 200);
    await buildCbz(cbzPath, [
      { name: 'cover.txt', buffer: Buffer.from('text') },
      { name: '1.png', buffer: img },
      { name: 'info.json', buffer: Buffer.from('{}') }
    ]);

    const result = await readCbzPage(cbzPath, 0);
    expect(result.mimeType).toBe('image/png');
    expect(Buffer.compare(result.buffer, img)).toBe(0);
  });

  it('entryIndex=999（範囲外）→ throw', async () => {
    const cbzPath = path.join(tmpDir, 'one.cbz');
    const buf = await makePng(0, 0, 0);
    await buildCbz(cbzPath, [{ name: '1.png', buffer: buf }]);

    await expect(readCbzPage(cbzPath, 999)).rejects.toThrow();
  });

  it('entryIndex=-1 → throw', async () => {
    const cbzPath = path.join(tmpDir, 'neg.cbz');
    const buf = await makePng(0, 0, 0);
    await buildCbz(cbzPath, [{ name: '1.png', buffer: buf }]);

    await expect(readCbzPage(cbzPath, -1)).rejects.toThrow();
  });

  it('存在しない cbz パス → throw', async () => {
    await expect(readCbzPage(path.join(tmpDir, 'nonexistent.cbz'), 0)).rejects.toThrow();
  });

  it('壊れた cbz → throw', async () => {
    const broken = path.join(tmpDir, 'broken.cbz');
    fs.writeFileSync(broken, Buffer.from('not-a-zip'));

    await expect(readCbzPage(broken, 0)).rejects.toThrow();
  });
});

// ===================== ソート順キャッシュ =====================

describe('CBZ ソート順キャッシュ', () => {
  beforeEach(() => {
    resetCbzSortCacheForTest();
  });

  it('同一パス・同一ページの連続 readCbzPage はバイト・mime とも一致する（キャッシュヒット正当性）', async () => {
    const cbzPath = path.join(tmpDir, 'cache-hit.cbz');
    const [b1, b2] = await Promise.all([makePng(1, 2, 3), makePng(4, 5, 6)]);
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: b1 },
      { name: '2.png', buffer: b2 }
    ]);

    const first = await readCbzPage(cbzPath, 1);
    const second = await readCbzPage(cbzPath, 1);

    expect(second.mimeType).toBe(first.mimeType);
    expect(Buffer.compare(second.buffer, first.buffer)).toBe(0);
    expect(Buffer.compare(second.buffer, b2)).toBe(0);
  });

  it('同一パスの cbz を書き換えると次回読み取りに反映される（stat スタンプによる無効化）', async () => {
    const cbzPath = path.join(tmpDir, 'invalidate.cbz');
    const [red, green, blue] = await Promise.all([
      makePng(255, 0, 0),
      makePng(0, 255, 0),
      makePng(0, 0, 255)
    ]);
    await buildCbz(cbzPath, [{ name: '1.png', buffer: red }]);
    const before = await readCbzPage(cbzPath, 0);
    expect(Buffer.compare(before.buffer, red)).toBe(0);

    // エントリ数を変えてサイズを確実に変化させる（mtime 粒度によるフレーク回避）
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: green },
      { name: '2.png', buffer: blue }
    ]);

    const after = await readCbzPage(cbzPath, 0);
    expect(Buffer.compare(after.buffer, green)).toBe(0);
    expect(await countCbzImagePages(cbzPath)).toBe(2);
  });

  it('ウォームキャッシュ後も entryIndex は numeric sort 順を維持する', async () => {
    const cbzPath = path.join(tmpDir, 'warm-order.cbz');
    const [b1, b2, b10] = await Promise.all([
      makePng(1, 0, 0),
      makePng(2, 0, 0),
      makePng(10, 0, 0)
    ]);
    await buildCbz(cbzPath, [
      { name: 'page2.png', buffer: b2 },
      { name: 'page10.png', buffer: b10 },
      { name: 'page1.png', buffer: b1 }
    ]);

    // 1 回目でキャッシュをウォームアップ
    await readCbzPage(cbzPath, 0);

    // numeric sort: page1 < page2 < page10
    const idx0 = await readCbzPage(cbzPath, 0);
    const idx1 = await readCbzPage(cbzPath, 1);
    const idx2 = await readCbzPage(cbzPath, 2);
    expect(Buffer.compare(idx0.buffer, b1)).toBe(0);
    expect(Buffer.compare(idx1.buffer, b2)).toBe(0);
    expect(Buffer.compare(idx2.buffer, b10)).toBe(0);
  });

  it('LRU 上限: 20 を超える cbz を読んでもキャッシュサイズは 20 以下', async () => {
    const img = await makePng(7, 7, 7);
    for (let i = 0; i < 25; i++) {
      const cbzPath = path.join(tmpDir, `lru-${i}.cbz`);
      await buildCbz(cbzPath, [{ name: '1.png', buffer: img }]);
      await readCbzPage(cbzPath, 0);
    }

    expect(_cbzSortCacheSizeForTest()).toBeLessThanOrEqual(20);
    expect(_cbzSortCacheSizeForTest()).toBeGreaterThan(0);
  });
});

// ===================== countCbzImagePages =====================

describe('countCbzImagePages', () => {
  it('画像 3 件 → 3', async () => {
    const cbzPath = path.join(tmpDir, 'count.cbz');
    const [b1, b2, b3] = await Promise.all([makePng(1, 0, 0), makePng(2, 0, 0), makePng(3, 0, 0)]);
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: b1 },
      { name: '2.png', buffer: b2 },
      { name: '3.png', buffer: b3 }
    ]);

    expect(await countCbzImagePages(cbzPath)).toBe(3);
  });

  it('非画像混在 → 画像のみカウント', async () => {
    const cbzPath = path.join(tmpDir, 'mixed.cbz');
    const img = await makePng(1, 1, 1);
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: img },
      { name: 'readme.txt', buffer: Buffer.from('hi') }
    ]);

    expect(await countCbzImagePages(cbzPath)).toBe(1);
  });

  it('空 cbz → 0', async () => {
    const cbzPath = path.join(tmpDir, 'empty.cbz');
    await buildCbz(cbzPath, []);

    expect(await countCbzImagePages(cbzPath)).toBe(0);
  });

  it('壊れた cbz → null（throw しない）', async () => {
    const broken = path.join(tmpDir, 'broken.cbz');
    fs.writeFileSync(broken, Buffer.from('not-a-zip'));

    expect(await countCbzImagePages(broken)).toBeNull();
  });

  it('存在しない cbz → null（throw しない）', async () => {
    expect(await countCbzImagePages(path.join(tmpDir, 'nonexistent.cbz'))).toBeNull();
  });
});

// ===================== iterateCbzImageBuffers =====================

describe('iterateCbzImageBuffers', () => {
  it('画像 3 件を numeric sort 順で yield する', async () => {
    const cbzPath = path.join(tmpDir, 'iter.cbz');
    const [b1, b2, b10] = await Promise.all([
      makePng(1, 0, 0),
      makePng(2, 0, 0),
      makePng(10, 0, 0)
    ]);
    await buildCbz(cbzPath, [
      { name: 'p010.png', buffer: b10 },
      { name: 'p002.png', buffer: b2 },
      { name: 'p001.png', buffer: b1 }
    ]);

    const results: { name: string; buffer: Buffer }[] = [];
    for await (const entry of iterateCbzImageBuffers(cbzPath)) {
      results.push(entry);
    }

    expect(results).toHaveLength(3);
    expect(results[0].name).toBe('p001.png');
    expect(results[1].name).toBe('p002.png');
    expect(results[2].name).toBe('p010.png');
    expect(Buffer.compare(results[0].buffer, b1)).toBe(0);
  });

  it('非画像エントリ混在 → 画像のみ yield', async () => {
    const cbzPath = path.join(tmpDir, 'mixed.cbz');
    const img = await makePng(100, 100, 100);
    await buildCbz(cbzPath, [
      { name: 'p001.png', buffer: img },
      { name: 'README.txt', buffer: Buffer.from('hello') }
    ]);

    const results: { name: string }[] = [];
    for await (const entry of iterateCbzImageBuffers(cbzPath)) {
      results.push({ name: entry.name });
    }

    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('p001.png');
  });

  it('空 cbz → 何も yield しない', async () => {
    const cbzPath = path.join(tmpDir, 'empty.cbz');
    await buildCbz(cbzPath, []);

    const results: unknown[] = [];
    for await (const entry of iterateCbzImageBuffers(cbzPath)) {
      results.push(entry);
    }

    expect(results).toHaveLength(0);
  });

  it('壊れた cbz → throw する', async () => {
    const broken = path.join(tmpDir, 'broken.cbz');
    fs.writeFileSync(broken, Buffer.from('not-a-zip'));

    const gen = iterateCbzImageBuffers(broken);
    await expect(gen.next()).rejects.toThrow();
  });
});

// ===================== listCbzImageNames =====================

describe('listCbzImageNames', () => {
  it('numeric sort 順でエントリのベースネームを返す', async () => {
    const cbzPath = path.join(tmpDir, 'names.cbz');
    const buf = await makePng(1, 1, 1);
    await buildCbz(cbzPath, [
      { name: 'p010.png', buffer: buf },
      { name: 'p002.png', buffer: buf },
      { name: 'p001.png', buffer: buf }
    ]);

    const names = await listCbzImageNames(cbzPath);
    expect(names).toEqual(['p001.png', 'p002.png', 'p010.png']);
  });

  it('非画像エントリは含まれない', async () => {
    const cbzPath = path.join(tmpDir, 'mixed-names.cbz');
    const img = await makePng(1, 1, 1);
    await buildCbz(cbzPath, [
      { name: '1.png', buffer: img },
      { name: 'info.txt', buffer: Buffer.from('text') }
    ]);

    const names = await listCbzImageNames(cbzPath);
    expect(names).toEqual(['1.png']);
  });

  it('空 cbz → 空配列', async () => {
    const cbzPath = path.join(tmpDir, 'empty-names.cbz');
    await buildCbz(cbzPath, []);

    const names = await listCbzImageNames(cbzPath);
    expect(names).toEqual([]);
  });

  it('readCbzPage の entryIndex 順と一致する', async () => {
    // listCbzImageNames[i] が readCbzPage(_, i) と同じページを指すことを保証
    const cbzPath = path.join(tmpDir, 'order-check.cbz');
    const [b1, b2] = await Promise.all([makePng(1, 0, 0), makePng(2, 0, 0)]);
    await buildCbz(cbzPath, [
      { name: 'z.png', buffer: b2 },
      { name: 'a.png', buffer: b1 }
    ]);

    const names = await listCbzImageNames(cbzPath);
    // a.png が index=0 → page1
    expect(names[0]).toBe('a.png');
    const page1 = await readCbzPage(cbzPath, 0);
    expect(Buffer.compare(page1.buffer, b1)).toBe(0);
  });
});

// ===================== 宣言サイズの上限 / 同時実行 =====================

/** 中央ディレクトリの先頭エントリの uncompressedSize（+24）を書き換え、巨大宣言の cbz を作る */
function declareHugeSize(cbzPath: string, size: number): void {
  const buf = fs.readFileSync(cbzPath);
  const cd = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  buf.writeUInt32LE(size, cd + 24);
  fs.writeFileSync(cbzPath, buf);
}

describe('宣言サイズの上限', () => {
  it('readCbzPage: 宣言が上限超過のエントリは getData 前に ArchiveEntryTooLargeError', async () => {
    const cbzPath = path.join(tmpDir, 'huge.cbz');
    await buildCbz(cbzPath, [{ name: '1.png', buffer: await makePng(1, 2, 3) }]);
    declareHugeSize(cbzPath, MAX_ENTRY_READ_BYTES + 1);

    await expect(readCbzPage(cbzPath, 0)).rejects.toBeInstanceOf(ArchiveEntryTooLargeError);
  });

  it('iterateCbzImageBuffers: 同じく上限超過で投げる', async () => {
    const cbzPath = path.join(tmpDir, 'huge2.cbz');
    await buildCbz(cbzPath, [{ name: '1.png', buffer: await makePng(1, 2, 3) }]);
    declareHugeSize(cbzPath, MAX_ENTRY_READ_BYTES + 1);

    const consume = async () => {
      for await (const _ of iterateCbzImageBuffers(cbzPath)) void _;
    };
    await expect(consume()).rejects.toBeInstanceOf(ArchiveEntryTooLargeError);
  });
});

describe('readCbzPage の同時実行制限', () => {
  let held = 0;
  afterEach(() => {
    while (held > 0) {
      archiveOpenSemaphore.release();
      held--;
    }
  });

  it('archiveOpenSemaphore が飽和している間は待ち、解放されると読める', async () => {
    const cbzPath = path.join(tmpDir, 'sem.cbz');
    const png = await makePng(9, 9, 9);
    await buildCbz(cbzPath, [{ name: '1.png', buffer: png }]);
    for (let i = 0; i < ARCHIVE_OPEN_CONCURRENCY; i++) {
      await archiveOpenSemaphore.acquire();
      held++;
    }

    let settled = false;
    const pending = readCbzPage(cbzPath, 0).then((r) => {
      settled = true;
      return r;
    });
    // 実 I/O が数 ms で終わるので、制限が無ければ確実に終わる長さだけ待つ
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(settled).toBe(false);

    archiveOpenSemaphore.release();
    held--;
    const result = await pending;
    expect(Buffer.compare(result.buffer, png)).toBe(0);
  });
});
