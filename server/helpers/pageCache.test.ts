// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { readPageCache, writePageCache, clearPageCache, getPageCachePath } from './pageCache';

let dataDir: string;

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-pagecache-test-'));
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('readPageCache', () => {
  it('キャッシュファイルが無い場合は null を返す（throw しない）', async () => {
    const result = await readPageCache(dataDir, 1, 1, 'light');
    expect(result).toBeNull();
  });

  it('書き込んだ内容を read で取り出せる', async () => {
    const buf = Buffer.from('hello webp');
    await writePageCache(dataDir, 1, 1, 'light', buf);
    const result = await readPageCache(dataDir, 1, 1, 'light');
    expect(result).toEqual(buf);
  });
});

describe('writePageCache', () => {
  it('ディレクトリが存在しなくても自動作成する', async () => {
    const buf = Buffer.from('data');
    await writePageCache(dataDir, 99, 5, 'thumb', buf);
    const p = getPageCachePath(dataDir, 99, 5, 'thumb');
    expect(fs.existsSync(p)).toBe(true);
  });
});

describe('clearPageCache', () => {
  it('contentId のキャッシュディレクトリを削除する', async () => {
    await writePageCache(dataDir, 7, 1, 'light', Buffer.from('x'));
    await clearPageCache(dataDir, 7);
    const p = getPageCachePath(dataDir, 7, 1, 'light');
    expect(fs.existsSync(p)).toBe(false);
  });

  it('ディレクトリが存在しなくても throw しない', async () => {
    await expect(clearPageCache(dataDir, 999)).resolves.not.toThrow();
  });

  it('他の contentId のキャッシュは残る', async () => {
    await writePageCache(dataDir, 1, 1, 'light', Buffer.from('keep'));
    await writePageCache(dataDir, 2, 1, 'light', Buffer.from('delete'));
    await clearPageCache(dataDir, 2);
    const kept = await readPageCache(dataDir, 1, 1, 'light');
    expect(kept).not.toBeNull();
  });
});
