import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs/promises';
import { createWriteStream } from 'fs';
import os from 'os';
import path from 'path';
import { once } from 'events';
import { writeStoreZip } from './storeZip';
import { Writable } from 'stream';
import { openArchiveEntry } from './archiveEntryReader';

/** 開いて流し込んで閉じる。見つからなければ null */
async function readArchiveEntry(filePath: string, name: string): Promise<Buffer | null> {
  const handle = await openArchiveEntry(filePath, name);
  if (!handle) return null;
  try {
    const chunks: Buffer[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _enc, cb) {
        chunks.push(chunk);
        cb();
      }
    });
    await handle.stream(sink);
    return Buffer.concat(chunks);
  } finally {
    await handle.close();
  }
}

let tmpDir: string;
let cbzPath: string;

/** 実体のある cbz をテスト用に作る（ライターは storeZip を再利用する） */
async function buildCbz(files: { name: string; body: string }[]): Promise<string> {
  const srcDir = path.join(tmpDir, 'src');
  await fs.mkdir(srcDir, { recursive: true });
  const entries = [];
  for (const f of files) {
    const absolutePath = path.join(srcDir, path.basename(f.name));
    await fs.writeFile(absolutePath, f.body, 'utf8');
    entries.push({ name: f.name, absolutePath, size: Buffer.byteLength(f.body) });
  }
  const out = path.join(tmpDir, 'content.cbz');
  const stream = createWriteStream(out);
  await writeStoreZip(stream, entries);
  stream.end();
  await once(stream, 'close');
  return out;
}

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-archive-entry-'));
  cbzPath = await buildCbz([
    { name: 'page001.jpg', body: 'ONE' },
    { name: 'page002.jpg', body: 'TWO' },
    { name: 'sub/page003.jpg', body: 'THREE' }
  ]);
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('openArchiveEntry', () => {
  it('size は宣言された展開後サイズ', async () => {
    const handle = await openArchiveEntry(cbzPath, 'page003.jpg');
    expect(handle?.size).toBe(5);
    await handle?.close();
  });

  it('名前を指定してエントリの中身を取り出す', async () => {
    const buf = await readArchiveEntry(cbzPath, 'page002.jpg');

    expect(buf?.toString('utf8')).toBe('TWO');
  });

  it('アーカイブ内のディレクトリはベース名で引ける', async () => {
    // 一覧（getArchiveEntries）がベース名で見せているので、引く側も合わせる
    const buf = await readArchiveEntry(cbzPath, 'page003.jpg');

    expect(buf?.toString('utf8')).toBe('THREE');
  });

  it('存在しない名前は null を返す', async () => {
    expect(await readArchiveEntry(cbzPath, 'missing.jpg')).toBeNull();
  });

  it('パス区切りを含む指定はベース名に丸めてから引く', async () => {
    // ../ を弾くのではなくベース名化することで、アーカイブ外を触る経路自体を無くす
    const buf = await readArchiveEntry(cbzPath, '../../page001.jpg');

    expect(buf?.toString('utf8')).toBe('ONE');
  });

  it('アーカイブ外の絶対パス指定でもベース名しか見ない', async () => {
    const outside = path.join(tmpDir, 'secret.txt');
    await fs.writeFile(outside, 'SECRET');

    expect(await readArchiveEntry(cbzPath, outside)).toBeNull();
  });

  it('壊れたファイルは null を返す', async () => {
    const broken = path.join(tmpDir, 'broken.cbz');
    await fs.writeFile(broken, 'not a zip');

    expect(await readArchiveEntry(broken, 'page001.jpg')).toBeNull();
  });
});
