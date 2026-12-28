// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { markArticleDirs } from './articleMarkers';
import { readSeedMarker } from './seedDirs';

// 記事の .md は記事のサービスが書くので、seed は書いた後で目印だけ付ける。
// 目印は次の seed で消してよい印なので、ユーザーのものが混ざったフォルダには付けない
let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-article-markers-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function makeDir(name: string, files: string[]): string {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');
  return dir;
}

describe('markArticleDirs', () => {
  it('article.md だけのフォルダに目印を付ける（ドットで始まる名前は数えない）', async () => {
    const dir = makeDir('10', ['article.md', '.article.md.tmp-x']);
    const marked = await markArticleDirs([{ contentId: 10, absDir: dir }]);
    expect(marked).toEqual([10]);
    expect(await readSeedMarker(dir)).toEqual(expect.objectContaining({ contentId: 10 }));
  });

  it('article.md 以外のファイルがあるフォルダには付けない', async () => {
    const dir = makeDir('11', ['article.md', 'user-photo.jpg']);
    expect(await markArticleDirs([{ contentId: 11, absDir: dir }])).toEqual([]);
    expect(await readSeedMarker(dir)).toBeNull();
  });

  it('フォルダが無ければ飛ばす', async () => {
    expect(await markArticleDirs([{ contentId: 12, absDir: path.join(root, '12') }])).toEqual([]);
  });
});
