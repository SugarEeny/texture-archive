// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { scanContents } from './scanContents';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-scan-test-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** data 相対パスにサイズ指定のファイルを作る */
function mkFile(relPath: string, bytes: number): void {
  const abs = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.alloc(bytes));
}

describe('scanContents', () => {
  it('既知の content ディレクトリ配下のバイト数をその content に帰属させる', async () => {
    mkFile('contents/purchase/10/314/book.cbz', 100);
    mkFile('contents/purchase/10/314/.meta/thumbnail.webp', 20);
    const pathToIds = new Map([['contents/purchase/10/314', [314]]]);

    const result = await scanContents(dir, pathToIds);

    // サムネイルも含めた実ディスク使用量が作品に紐づく
    expect(result.bytesByContentId.get(314)).toBe(120);
    expect(result.orphans).toEqual([]);
    expect(result.total).toBe(120);
  });

  it('複数の content 行が同じパスを共有する場合、最小 id に 1 回だけ計上する', async () => {
    // 実データに id 367/368/369 が同じ contents/sample-comicinfo を指す例がある
    mkFile('contents/sample-comicinfo/book.cbz', 50);
    const pathToIds = new Map([['contents/sample-comicinfo', [369, 367, 368]]]);

    const result = await scanContents(dir, pathToIds);

    expect(result.bytesByContentId.get(367)).toBe(50);
    expect(result.bytesByContentId.has(368)).toBe(false);
    expect(result.bytesByContentId.has(369)).toBe(false);
    // 多重計上していれば 150 になる
    expect(result.total).toBe(50);
  });

  it('DB が知らない部分木は孤児として 1 エントリにまとめ、既知の兄弟には降りる', async () => {
    mkFile('contents/purchase/10/314/book.cbz', 100);
    mkFile('contents/purchase/53/352/lost.mp4', 30);
    mkFile('contents/purchase/53/352/extra.bin', 5);
    const pathToIds = new Map([['contents/purchase/10/314', [314]]]);

    const result = await scanContents(dir, pathToIds);

    expect(result.bytesByContentId.get(314)).toBe(100);
    // 53 配下は丸ごと未知なので、352 まで降りずに 53 の一段でまとめる
    expect(result.orphans).toEqual([{ path: 'contents/purchase/53', bytes: 35 }]);
    expect(result.total).toBe(135);
  });

  it('既知階層に直接置かれたファイルは孤児として個別に計上する', async () => {
    mkFile('contents/purchase/10/314/book.cbz', 100);
    mkFile('contents/purchase/10/stray.txt', 7);
    const pathToIds = new Map([['contents/purchase/10/314', [314]]]);

    const result = await scanContents(dir, pathToIds);

    expect(result.orphans).toEqual([{ path: 'contents/purchase/10/stray.txt', bytes: 7 }]);
    expect(result.total).toBe(107);
  });

  it('孤児一覧は打ち切られても、合計には打ち切り分を含める', async () => {
    mkFile('contents/purchase/10/314/book.cbz', 100);
    for (let i = 0; i < 250; i++) mkFile(`contents/purchase/10/orphan${i}.bin`, 2);
    const pathToIds = new Map([['contents/purchase/10/314', [314]]]);

    const result = await scanContents(dir, pathToIds);

    expect(result.orphans).toHaveLength(200);
    expect(result.orphanTruncated).toBe(true);
    expect(result.orphanBytes).toBe(500);
    // 打ち切りで合計が崩れないことが不変条件
    expect(result.total).toBe(600);
  });

  it('total は 作品別合計 + 孤児合計 に常に一致する', async () => {
    mkFile('contents/purchase/10/314/book.cbz', 100);
    mkFile('contents/purchase/10/315/book.cbz', 60);
    mkFile('contents/socialMedia/87/333/lost.png', 11);
    mkFile('contents/purchase/10/stray.txt', 7);
    const pathToIds = new Map([
      ['contents/purchase/10/314', [314]],
      ['contents/purchase/10/315', [315]]
    ]);

    const result = await scanContents(dir, pathToIds);

    let contentSum = 0;
    for (const bytes of result.bytesByContentId.values()) contentSum += bytes;
    expect(result.total).toBe(contentSum + result.orphanBytes);
    expect(result.total).toBe(178);
  });
});
