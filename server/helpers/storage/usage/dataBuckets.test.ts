// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { measureDataBuckets } from './dataBuckets';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-buckets-test-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function mkFile(relPath: string, bytes: number): void {
  const abs = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.alloc(bytes));
}

describe('measureDataBuckets', () => {
  it('data 直下を既知バケットに振り分け、残りは other に落とす', async () => {
    mkFile('.cache/page/314/1-light.webp', 30);
    mkFile('.staging/348/slot_0/a.mp3', 40);
    mkFile('.transcode/key_0_1700/seg_0.m4s', 7);
    mkFile('.tusd_uploads/abc.info', 1);
    mkFile('publishers/1/icon.webp', 2);
    mkFile('settings.json', 3);

    const result = await measureDataBuckets(dir, 1000);

    expect(result.buckets.cachePage).toBe(30);
    expect(result.buckets.staging).toBe(40);
    expect(result.buckets.transcode).toBe(7);
    expect(result.buckets.tusdUploads).toBe(1);
    expect(result.buckets.other).toBe(5);
  });

  it('contents は再走査せず引数の値をそのまま使う', async () => {
    // 実ディスク上に contents があっても scanContents の結果を優先する
    mkFile('contents/purchase/10/314/book.cbz', 999);

    const result = await measureDataBuckets(dir, 1000);

    expect(result.buckets.contents).toBe(1000);
  });

  it('.cache は page とそれ以外を分けて数える', async () => {
    mkFile('.cache/page/314/1-light.webp', 30);
    mkFile('.cache/somethingelse/x.bin', 5);

    const result = await measureDataBuckets(dir, 0);

    expect(result.buckets.cachePage).toBe(30);
    expect(result.buckets.other).toBe(5);
  });

  it('欠損しているディレクトリは 0 になる', async () => {
    const result = await measureDataBuckets(dir, 0);

    expect(result.buckets.cachePage).toBe(0);
    expect(result.buckets.staging).toBe(0);
    expect(result.total).toBe(0);
  });

  it('total は全バケットの合計に一致する（引き算ではなく実測の積み上げ）', async () => {
    mkFile('.cache/page/314/1-light.webp', 30);
    mkFile('.staging/348/a.mp3', 40);
    mkFile('settings.json', 3);

    const result = await measureDataBuckets(dir, 1000);

    const sum = Object.values(result.buckets).reduce((a, b) => a + b, 0);
    expect(result.total).toBe(sum);
    expect(result.total).toBe(1073);
  });
});
