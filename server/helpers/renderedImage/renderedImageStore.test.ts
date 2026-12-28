// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from 'vitest';
import fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import {
  getRenderedImageMaster,
  pruneRenderedImages,
  resetRenderedImageStoreForTest,
  resolveRenderedStamp,
  _renderAndStoreForTest
} from './renderedImageStore';
import { RenderedImageError } from './renderedImageError';
import { buildPsdBuffer, patchColorMode } from '../../test/fixtures/psdFixtures';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-renderedimagestore-test-'));
  resetRenderedImageStoreForTest();
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** ソースファイルパスに対する fs.readFile の呼び出し回数（psd の decode はここから読む） */
function countSourceReads(spy: MockInstance<typeof fs.readFile>, sourcePath: string): number {
  return spy.mock.calls.filter((args) => args[0] === sourcePath).length;
}

async function writeFile(name: string, buffer: Buffer): Promise<string> {
  const filePath = path.join(tmpDir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('getRenderedImageMaster', () => {
  it('初回は描画してマスタを保存し、読み出せる内容が合成画像と一致する', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));

    const master = await getRenderedImageMaster(filePath);

    expect(master.width).toBe(4);
    expect(master.height).toBe(3);
    expect(master.format).toBe('webp');
    const stat = await fs.stat(master.absPath);
    expect(stat.isFile()).toBe(true);
    expect(master.absPath.startsWith(path.join(tmpDir, '.meta', 'rendered'))).toBe(true);
  });

  it('同じファイルへの2回目の呼び出しはキャッシュを再利用する（同じ inode）', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));

    const first = await getRenderedImageMaster(filePath);
    const inoAfterFirst = (await fs.stat(first.absPath)).ino;

    const second = await getRenderedImageMaster(filePath);

    // 再描画されていれば writeMaster が新しい inode で上書きするため、
    // inode が変わらないことは「キャッシュを再利用した」ことの証明になる
    expect(second.absPath).toBe(first.absPath);
    expect((await fs.stat(second.absPath)).ino).toBe(inoAfterFirst);
  });

  it('ファイルが変わったら（mtime・size とも）再描画し、古いスタンプを削除する', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));

    const first = await getRenderedImageMaster(filePath);
    const oldStampDir = path.dirname(first.absPath);

    await writeFile('a.psd', buildPsdBuffer({ width: 6, height: 5 }));
    const future = new Date(Date.now() + 10_000);
    await fs.utimes(filePath, future, future);

    const second = await getRenderedImageMaster(filePath);

    expect(second.width).toBe(6);
    expect(second.height).toBe(5);
    expect(second.absPath).not.toBe(first.absPath);
    await expect(fs.access(oldStampDir)).rejects.toThrow();
  });

  it('形式起因の失敗（unsupported）は failed.json に記録し、以後は再デコードせず同じ失敗を返す', async () => {
    const filePath = await writeFile(
      'bad.psd',
      patchColorMode(buildPsdBuffer({ width: 2, height: 2 }), 9)
    );

    await expect(getRenderedImageMaster(filePath)).rejects.toBeInstanceOf(RenderedImageError);
    await expect(getRenderedImageMaster(filePath)).rejects.toMatchObject({ reason: 'unsupported' });

    // failed.json の内容を直接読み、失敗が記録されていることを確認する
    const hashDirs = await fs.readdir(path.join(tmpDir, '.meta', 'rendered'));
    const stampDirs = await fs.readdir(path.join(tmpDir, '.meta', 'rendered', hashDirs[0]));
    const failedPath = path.join(
      tmpDir,
      '.meta',
      'rendered',
      hashDirs[0],
      stampDirs[0],
      'failed.json'
    );
    const firstFailure = JSON.parse(await fs.readFile(failedPath, 'utf8')) as { failedAt: string };

    await sleep(5);
    await expect(getRenderedImageMaster(filePath)).rejects.toMatchObject({ reason: 'unsupported' });
    const secondFailure = JSON.parse(await fs.readFile(failedPath, 'utf8')) as { failedAt: string };

    // failedAt が変わっていなければ、2回目は failed.json を読むだけで再デコードしていない
    expect(secondFailure.failedAt).toBe(firstFailure.failedAt);
  });

  it('同時に呼んでも両方が正しく（クラッシュせず）同じ結果を返す', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 8, height: 8 }));

    const [a, b] = await Promise.all([
      getRenderedImageMaster(filePath),
      getRenderedImageMaster(filePath)
    ]);

    expect(a.absPath).toBe(b.absPath);
    expect(a.width).toBe(8);
    expect(b.width).toBe(8);
    const stat = await fs.stat(a.absPath);
    expect(stat.isFile()).toBe(true);
  });

  it('同時に2回呼んでもソース psd の読み込みは1回だけ（inFlight 共有 or 二重チェックのいずれかで防ぐ）', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 8, height: 8 }));
    const readFileSpy = vi.spyOn(fs, 'readFile');

    await Promise.all([getRenderedImageMaster(filePath), getRenderedImageMaster(filePath)]);

    expect(countSourceReads(readFileSpy, filePath)).toBe(1);
  });

  it('1回目の完了後に呼ぶ2回目はソース psd を読まない（キャッシュが効く）', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));
    await getRenderedImageMaster(filePath);

    const readFileSpy = vi.spyOn(fs, 'readFile');
    await getRenderedImageMaster(filePath);

    expect(countSourceReads(readFileSpy, filePath)).toBe(0);
  });

  it('二重チェック: スタンプ dir に既にマスタがあれば renderAndStore はソースを読まずそれを返す', async () => {
    // getRenderedImageMaster の readExistingMaster(null)→inFlight.get の間に先行呼び出しが
    // 完了して inFlight から消える窓を、実タイミングで再現するのは避け（狙って再現しづらく
    // flaky になりやすい）、二重チェックを担う renderAndStore を直接呼んで検証する
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));
    const first = await getRenderedImageMaster(filePath);
    const stampDir = path.dirname(first.absPath);
    const hashDir = path.dirname(stampDir);
    const stampName = path.basename(stampDir);

    const readFileSpy = vi.spyOn(fs, 'readFile');
    const second = await _renderAndStoreForTest(filePath, stampDir, hashDir, stampName);

    expect(second.absPath).toBe(first.absPath);
    expect(countSourceReads(readFileSpy, filePath)).toBe(0);
  });
});

describe('resolveRenderedStamp', () => {
  it('同じファイルなら同じスタンプになる', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));

    const first = await resolveRenderedStamp(filePath);
    const second = await resolveRenderedStamp(filePath);

    expect(second).toEqual(first);
  });

  it('mtime が変わるとスタンプが変わる（hashDir は変わらない）', async () => {
    const filePath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));
    const before = await resolveRenderedStamp(filePath);

    const future = new Date(Date.now() + 10_000);
    await fs.utimes(filePath, future, future);
    const after = await resolveRenderedStamp(filePath);

    expect(after.stampName).not.toBe(before.stampName);
    expect(after.hashDir).toBe(before.hashDir);
  });

  it('ファイル名が違えば hashDir が違う', async () => {
    const aPath = await writeFile('a.psd', buildPsdBuffer({ width: 4, height: 3 }));
    const bPath = await writeFile('b.psd', buildPsdBuffer({ width: 4, height: 3 }));

    const a = await resolveRenderedStamp(aPath);
    const b = await resolveRenderedStamp(bPath);

    expect(a.hashDir).not.toBe(b.hashDir);
  });
});

describe('pruneRenderedImages', () => {
  it('現存しないファイル由来のディレクトリだけを消す', async () => {
    const keepPath = await writeFile('keep.psd', buildPsdBuffer({ width: 2, height: 2 }));
    const gonePath = await writeFile('gone.psd', buildPsdBuffer({ width: 2, height: 2 }));

    const keep = await getRenderedImageMaster(keepPath);
    const gone = await getRenderedImageMaster(gonePath);

    await pruneRenderedImages(tmpDir, ['keep.psd']);

    await expect(fs.access(keep.absPath)).resolves.toBeUndefined();
    await expect(fs.access(gone.absPath)).rejects.toThrow();
  });

  it('rendered ディレクトリが無くても例外にならない', async () => {
    await expect(pruneRenderedImages(tmpDir, [])).resolves.toBeUndefined();
  });
});
