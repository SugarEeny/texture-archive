// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { InitCache, waitForFile } from './transcodeInit';

describe('InitCache', () => {
  it('上限（64）を超えたら、最も長く使っていないものから捨てる', () => {
    const cache = new InitCache();
    for (let i = 0; i < 64; i += 1) cache.set(`k${i}`, Buffer.from(`${i}`));
    // k0 を読むと新しい扱いになり、次に溢れた時に捨てられるのは k1
    expect(cache.get('k0')?.toString()).toBe('0');
    cache.set('k64', Buffer.from('64'));
    expect(cache.get('k0')).toBeDefined();
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.get('k64')?.toString()).toBe('64');
  });

  it('delete で消える（CPU へやり直した key の控えを捨てる）', () => {
    const cache = new InitCache();
    cache.set('k', Buffer.from('gpu'));
    cache.delete('k');
    expect(cache.get('k')).toBeUndefined();
  });
});

describe('waitForFile', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'transcode-init-test-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('ファイルが出来たら返る', async () => {
    const file = path.join(dir, 'seg_0.m4s');
    const wait = waitForFile(file);
    setTimeout(() => fs.writeFileSync(file, 'x'), 50);
    await expect(wait).resolves.toBeUndefined();
  });

  // 変換が出来上がる前に終わったのに 30 秒待たせると、プレイヤーが諦めて止まる
  it('alive が偽になったら待たずに 502', async () => {
    await expect(waitForFile(path.join(dir, 'none'), { alive: () => false })).rejects.toMatchObject(
      {
        status: 502
      }
    );
  });

  it('stopped が真なら 503（shutdown の後は待たない）', async () => {
    await expect(
      waitForFile(path.join(dir, 'none'), { stopped: () => true })
    ).rejects.toMatchObject({ status: 503 });
  });
});
