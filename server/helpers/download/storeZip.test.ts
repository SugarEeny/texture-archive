import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { Writable } from 'stream';
import { BlobReader, ZipReader } from '@zip.js/zip.js';
import { calcStoreZipSize, writeStoreZip, type StoreZipEntry } from './storeZip';

let tmpDir: string;
let seq = 0;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-storezip-'));
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

/** テスト用のファイルを作り、writeStoreZip に渡す形の entry を返す */
async function makeEntry(name: string, body: string): Promise<StoreZipEntry> {
  const buf = Buffer.from(body, 'utf8');
  const absolutePath = path.join(tmpDir, `src-${seq++}`);
  await fs.writeFile(absolutePath, buf);
  return { name, absolutePath, size: buf.length };
}

/** メモリ上に集める Writable。実際の配信ではここに res が来る */
function collect(): { out: Writable; chunks: Buffer[] } {
  const chunks: Buffer[] = [];
  const out = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    }
  });
  return { out, chunks };
}

async function buildZip(entries: StoreZipEntry[]): Promise<Buffer> {
  const { out, chunks } = collect();
  await writeStoreZip(out, entries);
  return Buffer.concat(chunks);
}

/** 生成した zip を独立したリーダー（zip.js）で読み戻す */
async function readBack(zip: Buffer): Promise<{ name: string; text: string }[]> {
  const reader = new ZipReader(new BlobReader(new Blob([new Uint8Array(zip)])));
  try {
    const entries = await reader.getEntries();
    const results: { name: string; text: string }[] = [];
    for (const entry of entries) {
      if (entry.directory) continue;
      const chunks: Uint8Array[] = [];
      const writer = new WritableStream<Uint8Array>({
        write(chunk) {
          chunks.push(chunk);
        }
      });
      await entry.getData(writer);
      results.push({
        name: entry.filename,
        text: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8')
      });
    }
    return results;
  } finally {
    await reader.close();
  }
}

describe('storeZip', () => {
  it('1件のファイルを zip にして読み戻せる', async () => {
    const entries = [await makeEntry('hello.txt', 'hello world')];

    const zip = await buildZip(entries);

    expect(await readBack(zip)).toEqual([{ name: 'hello.txt', text: 'hello world' }]);
  });

  it('事前計算したサイズが実出力のバイト数と一致する', async () => {
    const entries = [await makeEntry('hello.txt', 'hello world')];

    const zip = await buildZip(entries);

    expect(calcStoreZipSize(entries)).toBe(zip.byteLength);
  });

  it('複数エントリ・日本語名・サブディレクトリを保持する', async () => {
    const entries = [
      await makeEntry('[サークル名] 作品タイトル/001.txt', 'いち'),
      await makeEntry('[サークル名] 作品タイトル/PDF版/本編.txt', 'に'),
      await makeEntry('[サークル名] 作品タイトル/003.txt', 'さん')
    ];

    const zip = await buildZip(entries);

    expect(await readBack(zip)).toEqual([
      { name: '[サークル名] 作品タイトル/001.txt', text: 'いち' },
      { name: '[サークル名] 作品タイトル/PDF版/本編.txt', text: 'に' },
      { name: '[サークル名] 作品タイトル/003.txt', text: 'さん' }
    ]);
    expect(calcStoreZipSize(entries)).toBe(zip.byteLength);
  });

  it('空ファイルを含んでも壊れない', async () => {
    const entries = [await makeEntry('empty.txt', ''), await makeEntry('after.txt', 'x')];

    const zip = await buildZip(entries);

    expect(await readBack(zip)).toEqual([
      { name: 'empty.txt', text: '' },
      { name: 'after.txt', text: 'x' }
    ]);
    expect(calcStoreZipSize(entries)).toBe(zip.byteLength);
  });

  it('宣言サイズと実ファイルサイズがずれていたら例外を投げる', async () => {
    const entry = await makeEntry('mismatch.txt', 'abcdef');

    await expect(buildZip([{ ...entry, size: 3 }])).rejects.toThrow(/サイズ不一致/);
  });

  it('4GB 超のエントリでも実出力と同じ計算式でサイズを出す', async () => {
    // 4GB の実ファイルは作れないので、同名の小さいファイルで実測したオーバーヘッドを基準にする
    const small = await makeEntry('big.mp4', 'abc');
    const overhead = (await buildZip([small])).byteLength - small.size;
    const fourGiB = 4 * 1024 * 1024 * 1024;

    const size = calcStoreZipSize([{ name: 'big.mp4', size: fourGiB + 1 }]);

    expect(size).toBe(overhead + fourGiB + 1);
  });

  it('NFD のファイル名を NFC に正規化して格納する', async () => {
    // ソース直書きは編集経路で NFC 化され得るので NFD は明示構築する
    const nfc = 'がぞう.txt'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提の確認
    const entries = [await makeEntry(nfd, 'x')];

    const zip = await buildZip(entries);

    expect((await readBack(zip))[0].name).toBe(nfc);
    expect(calcStoreZipSize(entries)).toBe(zip.byteLength);
  });
});
