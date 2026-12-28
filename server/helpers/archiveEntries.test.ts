// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ZipArchive } from 'archiver';
import {
  getArchiveEntries,
  inspectArchive,
  isArchiveFile,
  parseFileIndexParam,
  archiveOpenSemaphore,
  ARCHIVE_OPEN_CONCURRENCY
} from './archiveEntries';
import { MAX_ARCHIVE_ENTRY_COUNT } from './archiveLimits';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-archiveentries-test-'));
});

afterEach(() => {
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function buildZip(
  destPath: string,
  entries: { name: string; content: string }[]
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(out);
    for (const e of entries) {
      archive.append(Buffer.from(e.content), { name: e.name });
    }
    archive.finalize();
  });
}

describe('isArchiveFile', () => {
  it('.cbz は true を返す', () => {
    expect(isArchiveFile('manga.cbz')).toBe(true);
  });

  it('.zip は true を返す', () => {
    expect(isArchiveFile('archive.zip')).toBe(true);
  });

  it('大文字拡張子も true を返す', () => {
    expect(isArchiveFile('manga.CBZ')).toBe(true);
    expect(isArchiveFile('archive.ZIP')).toBe(true);
  });

  it('.jpg は false を返す', () => {
    expect(isArchiveFile('image.jpg')).toBe(false);
  });
});

describe('getArchiveEntries', () => {
  it('{ name, size } の配列を自然順で返す', async () => {
    const zipPath = path.join(tmpDir, 'test.cbz');
    await buildZip(zipPath, [
      { name: 'page10.jpg', content: 'cccccccccc' },
      { name: 'page9.jpg', content: 'bbbbbbbbb' },
      { name: 'page1.jpg', content: 'a' }
    ]);

    const entries = await getArchiveEntries(zipPath);

    expect(entries.map((e) => e.name)).toEqual(['page1.jpg', 'page9.jpg', 'page10.jpg']);
    expect(entries[0].size).toBe(1);
    expect(entries[1].size).toBe(9);
    expect(entries[2].size).toBe(10);
  });

  it('ディレクトリエントリを除外する', async () => {
    const zipPath = path.join(tmpDir, 'test.cbz');
    await buildZip(zipPath, [
      { name: 'subdir/001.jpg', content: 'a' },
      { name: '002.jpg', content: 'b' }
    ]);

    const entries = await getArchiveEntries(zipPath);

    expect(entries.length).toBe(2);
    expect(entries.map((e) => e.name)).toEqual(['001.jpg', '002.jpg']);
  });

  // 中央ディレクトリだけで数十万件を宣言する zip でメモリを食わせない。
  // 上限は実物で確かめる（定数を差し替えると、打ち切りの位置がずれても気付けない）
  const buildManyEntries = (zipPath: string, count: number) =>
    buildZip(
      zipPath,
      Array.from({ length: count }, (_, i) => ({ name: `${i}.txt`, content: '' }))
    );

  it('エントリ数がちょうど上限の zip は全件返す', { timeout: 60_000 }, async () => {
    const zipPath = path.join(tmpDir, 'max.zip');
    await buildManyEntries(zipPath, MAX_ARCHIVE_ENTRY_COUNT);

    expect(await getArchiveEntries(zipPath)).toHaveLength(MAX_ARCHIVE_ENTRY_COUNT);
  });

  it('エントリ数が上限を超える zip は読まずに空配列を返す', { timeout: 60_000 }, async () => {
    const zipPath = path.join(tmpDir, 'many.zip');
    await buildManyEntries(zipPath, MAX_ARCHIVE_ENTRY_COUNT + 1);

    expect(await getArchiveEntries(zipPath)).toEqual([]);
  });

  it('存在しないパスで空配列を返す', async () => {
    const entries = await getArchiveEntries(path.join(tmpDir, 'nonexistent.cbz'));
    expect(entries).toEqual([]);
  });

  it('壊れた zip で空配列を返す', async () => {
    const badPath = path.join(tmpDir, 'bad.cbz');
    fs.writeFileSync(badPath, 'not a zip file');
    const entries = await getArchiveEntries(badPath);
    expect(entries).toEqual([]);
  });
});

describe('parseFileIndexParam', () => {
  it('未指定は全件（all）', () => {
    expect(parseFileIndexParam(undefined)).toEqual({ mode: 'all' });
  });

  it('非負整数はその 1 件（single）', () => {
    expect(parseFileIndexParam('0')).toEqual({ mode: 'single', fileIndex: 0 });
    expect(parseFileIndexParam('12')).toEqual({ mode: 'single', fileIndex: 12 });
  });

  it('数値でない・空文字・小数・負数は invalid', () => {
    for (const raw of ['', 'abc', '1.5', '-1', ' 1', '1 ', '0x2', 'Infinity', 'NaN']) {
      expect(parseFileIndexParam(raw)).toEqual({ mode: 'invalid' });
    }
  });

  it('重複指定（Express が配列にする）は invalid', () => {
    // ?fileIndex=1&fileIndex=2 → ['1','2']。どちらを採るか決められないので弾く
    expect(parseFileIndexParam(['1', '2'])).toEqual({ mode: 'invalid' });
  });

  it('安全整数を超える桁は invalid', () => {
    expect(parseFileIndexParam('99999999999999999999')).toEqual({ mode: 'invalid' });
  });
});

/**
 * 「上限に達している間は待つ」を、実処理を長引かせずに確かめる。
 * セマフォを直接飽和させてから getArchiveEntries を呼ぶので、マシンの速さや
 * ファイル数に一切依存しない（docs/lessons.md「件数と速さで重ねると落ちる」）。
 */
describe('getArchiveEntries の同時実行制限', () => {
  let held = 0;

  /** テスト内で確保した分だけを解放する（落ちても後続テストが詰まらないように） */
  function releaseAll(): void {
    while (held > 0) {
      archiveOpenSemaphore.release();
      held--;
    }
  }

  async function hold(count: number): Promise<void> {
    for (let i = 0; i < count; i++) {
      await archiveOpenSemaphore.acquire();
      held++;
    }
  }

  afterEach(() => {
    releaseAll();
  });

  it('上限-1 まで埋まっていれば通る', async () => {
    const zipPath = path.join(tmpDir, 'test.cbz');
    await buildZip(zipPath, [{ name: '001.jpg', content: 'a' }]);

    await hold(ARCHIVE_OPEN_CONCURRENCY - 1);
    const entries = await getArchiveEntries(zipPath);

    expect(entries.map((e) => e.name)).toEqual(['001.jpg']);
  });

  it('上限まで埋まっている間は待ち、解放されると通る', async () => {
    const zipPath = path.join(tmpDir, 'test.cbz');
    await buildZip(zipPath, [{ name: '001.jpg', content: 'a' }]);

    await hold(ARCHIVE_OPEN_CONCURRENCY);

    let settled = false;
    const pending = getArchiveEntries(zipPath).then((entries) => {
      settled = true;
      return entries;
    });
    // マイクロタスク+マクロタスクを 1 周させても進めないことを見る。
    // 空きが無い限り物理的に解決しえないので、待ち時間の長さには依存しない
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);

    // 1 枠返すと待ち行列の先頭（getArchiveEntries）へ直接引き継がれる
    archiveOpenSemaphore.release();
    held--;
    const entries = await pending;

    expect(entries.map((e) => e.name)).toEqual(['001.jpg']);
  });
});

describe('inspectArchive', () => {
  it('エントリ数・展開後合計・ファイルサイズを返す（ディレクトリも数える）', async () => {
    const p = path.join(tmpDir, 'a.cbz');
    await buildZip(p, [
      { name: 'dir/', content: '' },
      { name: 'dir/1.png', content: 'aaaa' },
      { name: 'dir/2.png', content: 'bbbbbb' }
    ]);
    const result = await inspectArchive(p);
    expect(result).not.toBeNull();
    expect(result?.entries.map((e) => e.name)).toEqual(['1.png', '2.png']);
    expect(result?.stats.entryCount).toBe(3);
    expect(result?.stats.totalUncompressedSize).toBe(10);
    expect(result?.stats.fileSize).toBe(fs.statSync(p).size);
  });

  it('壊れたファイルは null', async () => {
    const p = path.join(tmpDir, 'broken.cbz');
    fs.writeFileSync(p, 'not a zip');
    expect(await inspectArchive(p)).toBeNull();
  });

  it('エントリの領域が重なった zip は null（zip bomb 対策）', async () => {
    const p = path.join(tmpDir, 'overlap.cbz');
    await buildZip(p, [
      { name: '1.png', content: 'aaaaaaaa' },
      { name: '2.png', content: 'bbbbbbbb' }
    ]);
    const buf = fs.readFileSync(p);
    // 2 つ目の中央ディレクトリ項目の「ローカルヘッダ位置」を 1 つ目と同じ 0 にして重ねる
    const sig = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    const first = buf.indexOf(sig);
    const second = buf.indexOf(sig, first + 4);
    expect(second).toBeGreaterThan(first);
    buf.writeUInt32LE(0, second + 42);
    fs.writeFileSync(p, buf);
    expect(await inspectArchive(p)).toBeNull();
  });
});
