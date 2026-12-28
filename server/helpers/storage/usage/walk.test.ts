// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { measureTree } from './walk';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-walk-test-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('measureTree', () => {
  it('ネストしたディレクトリ配下の全ファイルのバイト数を合計する', async () => {
    fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'top.bin'), Buffer.alloc(100));
    fs.writeFileSync(path.join(dir, 'a', 'mid.bin'), Buffer.alloc(20));
    fs.writeFileSync(path.join(dir, 'a', 'b', 'deep.bin'), Buffer.alloc(3));

    expect(await measureTree(dir)).toBe(123);
  });

  it('空のディレクトリは 0', async () => {
    fs.mkdirSync(path.join(dir, 'empty'));

    expect(await measureTree(path.join(dir, 'empty'))).toBe(0);
  });

  it('存在しないパスは 0（.cache 等が未作成でも落とさない）', async () => {
    expect(await measureTree(path.join(dir, 'nope'))).toBe(0);
  });

  it('ファイル単体を渡してもそのサイズを返す', async () => {
    fs.writeFileSync(path.join(dir, 'single.bin'), Buffer.alloc(42));

    expect(await measureTree(path.join(dir, 'single.bin'))).toBe(42);
  });

  it('並列度(32)を大きく超えるファイル数でも合計が正しい', async () => {
    // セマフォが active を取り違えると取りこぼし・ハングのどちらかで落ちる
    for (let i = 0; i < 250; i++) {
      const sub = path.join(dir, `d${i % 7}`);
      fs.mkdirSync(sub, { recursive: true });
      fs.writeFileSync(path.join(sub, `f${i}.bin`), Buffer.alloc(4));
    }

    expect(await measureTree(dir)).toBe(1000);
  });

  it('symlink は辿らず集計しない（循環していてもハングしない）', async () => {
    fs.mkdirSync(path.join(dir, 'real'));
    fs.writeFileSync(path.join(dir, 'real', 'file.bin'), Buffer.alloc(10));
    fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'loop'));

    expect(await measureTree(dir)).toBe(10);
  });
});
