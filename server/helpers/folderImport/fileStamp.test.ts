// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { isSameFile, stampFile } from './fileStamp';

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-file-stamp-'));
  file = path.join(dir, 'a.txt');
  fs.writeFileSync(file, 'one');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('fileStamp', () => {
  // スキャンは Math.trunc(stat.mtimeMs) で覚える。1 ミリ秒でもずれると「変わった」とみなしてしまう
  it('更新日時は、スキャンが覚えている値と同じになる', async () => {
    for (let i = 0; i < 200; i += 1) {
      fs.utimesSync(file, 1, 1_760_000_000 + i + 0.9999999);
      const expected = Math.trunc(fs.lstatSync(file).mtimeMs);
      expect((await stampFile(file))?.mtimeMs).toBe(expected);
    }
  });

  it('同じ大きさ・同じ更新日時に戻しても、書き換えたことが分かる', async () => {
    const stamp = (await stampFile(file))!;
    expect(await isSameFile(stamp)).toBe(true);
    const { atime, mtime } = fs.statSync(file);
    fs.writeFileSync(file, 'onE');
    fs.utimesSync(file, atime, mtime);
    expect(await isSameFile(stamp)).toBe(false);
  });

  it('無いもの・リンク・フォルダは null', async () => {
    const link = path.join(dir, 'link.txt');
    fs.symlinkSync(file, link);
    for (const target of [path.join(dir, 'none'), path.join(file, 'x'), link, dir]) {
      expect(await stampFile(target)).toBeNull();
    }
  });
});
