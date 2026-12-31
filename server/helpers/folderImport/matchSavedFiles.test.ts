// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { archiveImagesToCbz } from '../storage';
import { matchSavedFiles, matchSavedSizes } from './matchSavedFiles';

let base: string;
beforeEach(() => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-match-saved-')));
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

function put(relPath: string, body: string) {
  const absolute = path.join(base, relPath);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, body);
  return { absolute, size: Buffer.byteLength(body) };
}
/** 渡した画像を 1 つの cbz にまとめて保存先に置く */
async function putCbz(pages: Record<string, string>) {
  const files = Object.entries(pages).map(([originalName, body]) => ({
    originalName,
    path: put(`staging/${originalName}`, body).absolute
  }));
  await archiveImagesToCbz(path.join(base, 'saved'), files);
  const absolute = path.join(base, 'saved', 'content.cbz');
  return { absolute, size: fs.statSync(absolute).size };
}
const match = (
  sources: { absolute: string; size: number }[],
  saved: { absolute: string; size: number }[],
  over: object = {}
) => matchSavedFiles(sources, saved, { isCanceled: () => false, ...over });

describe('matchSavedFiles', () => {
  it('名前が違っても、中身が全部あれば一致', async () => {
    const sources = [put('src/a.mp4', 'movie'), put('src/b.mp4', 'extra')];
    const saved = [put('saved/0001_b.mp4', 'extra'), put('saved/0002_a.mp4', 'movie')];
    expect(await match(sources, saved)).toBe('match');
  });

  it('大きさが同じで 1 バイトだけ違えば、一致しない', async () => {
    const source = put('src/a.mp4', 'x'.repeat(300_000) + 'A' + 'x'.repeat(300_000));
    const saved = put('saved/a.mp4', 'x'.repeat(300_000) + 'B' + 'x'.repeat(300_000));
    expect(await match([source], [saved])).toBe('mismatch');
  });

  it('1 つでも保存先に無ければ、一致しない', async () => {
    const sources = [put('src/a.mp4', 'movie'), put('src/b.mp4', 'extra')];
    expect(await match(sources, [put('saved/a.mp4', 'movie')])).toBe('mismatch');
  });

  it('同じ中身の元ファイルが 2 つあるのに、保存先に 1 つしか無ければ、一致しない', async () => {
    const sources = [put('src/a.mp4', 'movie'), put('src/b.mp4', 'movie')];
    const saved = [put('saved/a.mp4', 'movie'), put('saved/c.mp4', 'other')];
    expect(await match(sources, saved)).toBe('mismatch');
  });

  it('cbz にまとめた画像は、中の 1 枚ずつと比べる', async () => {
    const sources = [put('src/2.png', 'page two'), put('src/1.png', 'page one')];
    const cbz = await putCbz({ '1.png': 'page one', '2.png': 'page two' });
    expect(await match(sources, [cbz])).toBe('match');
  });

  it('cbz の中の 1 枚が違うとき・足りないときは、一致しない', async () => {
    const sources = [put('src/1.png', 'page one'), put('src/2.png', 'page two')];
    expect(await match(sources, [await putCbz({ '1.png': 'page one', '2.png': 'page TWO' })])).toBe(
      'mismatch'
    );
    expect(await match(sources, [await putCbz({ '1.png': 'page one' })])).toBe('mismatch');
  });

  it('壊れて読めない cbz は throw する（一致とはみなさない）', async () => {
    const source = put('src/1.png', 'page one');
    await expect(match([source], [put('saved/content.cbz', 'not a zip')])).rejects.toThrow();
  });

  it('保存先に何も無ければ、一致しない', async () => {
    expect(await match([put('src/1.png', 'page one')], [])).toBe('mismatch');
  });

  it('元ファイルが 1 つも無いときは、一致とはみなさない', async () => {
    expect(await match([], [put('saved/a.mp4', 'movie')])).toBe('mismatch');
  });

  it('途中で中止したら canceled', async () => {
    const sources = [put('src/a.mp4', 'movie')];
    const saved = [put('saved/a.mp4', 'movie')];
    expect(await match(sources, saved, { isCanceled: () => true })).toBe('canceled');
  });

  it('読んだ量を、元と保存先の両方で知らせる', async () => {
    let read = 0;
    const onRead = (bytes: number) => (read += bytes);
    await match([put('src/a.mp4', 'movie')], [put('saved/a.mp4', 'movie')], { onRead });
    expect(read).toBe(10);
  });
});

describe('matchSavedSizes', () => {
  it('名前が違っても、同じ大きさのファイルが全部あれば一致。中身の違いは見ない', async () => {
    const sources = [put('src/a.mp4', 'movie'), put('src/b.zip', 'extras')];
    const saved = [put('saved/0001_b.zip', 'EXTRAS'), put('saved/0002_a.mp4', 'movie')];
    expect(await matchSavedSizes(sources, saved)).toBe('match');
  });

  it('大きさが違う・足りないときは、一致しない', async () => {
    const source = put('src/a.mp4', 'movie');
    expect(await matchSavedSizes([source], [put('saved/a.mp4', 'movi')])).toBe('mismatch');
    expect(await matchSavedSizes([source], [])).toBe('mismatch');
    expect(await matchSavedSizes([], [source])).toBe('mismatch');
  });

  it('同じ大きさの元ファイルが 2 つあれば、保存先にも 2 つ要る', async () => {
    const sources = [put('src/a.mp4', 'movie'), put('src/b.mp4', 'other')];
    const saved = [put('saved/a.mp4', 'movie')];
    expect(await matchSavedSizes(sources, saved)).toBe('mismatch');
    expect(await matchSavedSizes(sources, [...saved, put('saved/b.mp4', 'other')])).toBe('match');
  });

  it('cbz にまとめた画像は、中の 1 枚ずつの大きさと比べる', async () => {
    const sources = [put('src/1.png', 'one'), put('src/2.png', 'page two')];
    const pages = (second: string) => putCbz({ '1.png': 'one', '2.png': second });
    expect(await matchSavedSizes(sources, [await pages('PAGE TWO')])).toBe('match');
    expect(await matchSavedSizes(sources, [await pages('page 2')])).toBe('mismatch');
    expect(await matchSavedSizes(sources, [await putCbz({ '1.png': 'one' })])).toBe('mismatch');
  });

  it('画像でないファイルは、cbz の中を探さない', async () => {
    const cbz = await putCbz({ '1.png': 'movie' });
    expect(await matchSavedSizes([put('src/a.mp4', 'movie')], [cbz])).toBe('mismatch');
  });

  it('壊れて読めない cbz は throw する', async () => {
    const broken = put('saved/content.cbz', 'not a zip');
    await expect(matchSavedSizes([put('src/1.png', 'page one')], [broken])).rejects.toThrow();
  });
});
