// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import type { ImportFile } from './groupImportUnits';
import { findSameContents, plannedReadBytes, type SameContentsMode } from './sameContents';

let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-same-')));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function unit(key: string, files: Record<string, string>) {
  const list = Object.entries(files).map(([name, body]): ImportFile => {
    const relPath = `${key}/${name}`;
    fs.mkdirSync(path.join(root, key), { recursive: true });
    fs.writeFileSync(path.join(root, relPath), body);
    return { relPath, size: Buffer.byteLength(body), mtimeMs: 0 };
  });
  return { key, files: list };
}
type Unit = ReturnType<typeof unit>;
async function compare(
  mode: SameContentsMode,
  units: Unit[],
  isCanceled: (read: number) => boolean = () => false
) {
  let read = 0;
  const found = await findSameContents(root, units, {
    mode,
    isCanceled: () => isCanceled(read),
    onRead: (bytes) => (read += bytes)
  });
  return { found: Object.fromEntries(found), read };
}
const KB = 1024;
/** 200 KB のファイル。`at` の 1 文字だけを変えられる */
function big(at?: number) {
  const body = 'x'.repeat(200 * KB);
  return at === undefined ? body : `${body.slice(0, at)}y${body.slice(at + 1)}`;
}

describe('findSameContents - 比べ方', () => {
  it('かんたんな比べ方は、大きなファイルの先頭と末尾だけを読む', async () => {
    const a = unit('a', { '1.zip': big() });
    const b = unit('b', { '1.zip': big() });
    expect(await compare('quick', [a, b])).toEqual({ found: { b: 'a' }, read: 256 * KB });
    expect(await compare('full', [a, b])).toEqual({ found: { b: 'a' }, read: 400 * KB });
    expect(plannedReadBytes([a, b], 'quick')).toBe(256 * KB);
    expect(plannedReadBytes([a, b], 'full')).toBe(400 * KB);
  });

  it.each([
    ['先頭', 10, {}, {}],
    ['末尾', 200 * KB - 10, {}, {}],
    // かんたんな比べ方では見えない所
    ['真ん中', 100 * KB, { b: 'a' }, {}]
  ])('大きさが同じで%sが違うとき', async (_label, at, quick, full) => {
    const units = [unit('a', { '1.zip': big() }), unit('b', { '1.zip': big(at) })];
    expect((await compare('quick', units)).found).toEqual(quick);
    expect((await compare('full', units)).found).toEqual(full);
  });

  it('大きさが違えば読まない。読む量の見込みにも入れない', async () => {
    const units = [unit('a', { '1.jpg': 'xx' }), unit('b', { '1.jpg': 'xxx' })];
    expect(await compare('full', units)).toEqual({ found: {}, read: 0 });
    expect(plannedReadBytes(units, 'full')).toBe(0);
  });

  it('中止したら、大きなファイルの途中でも止まる', async () => {
    const units = [unit('a', { '1.zip': big() }), unit('b', { '1.zip': big() })];
    const { found, read } = await compare('full', units, (done) => done > 0);
    expect(found).toEqual({});
    expect(read).toBeLessThan(200 * KB);
  });
});

describe.each(['quick', 'full'] as const)('findSameContents（%s）', (mode) => {
  const find = async (...units: Unit[]) => (await compare(mode, units)).found;

  it('中身が全部ほかに入っている件に、相手を付ける（ファイルの名前は見ない）', async () => {
    const a = unit('a', { '1.jpg': 'xx', '2.jpg': 'yy' });
    const b = unit('b', { 'p0.jpg': 'yy' });
    expect(await find(b, a)).toEqual({ b: 'a' });
  });

  it('1 枚でも違えば付けない。同じ中身の枚数も数える', async () => {
    const a = unit('a', { '1.jpg': 'xx', '2.jpg': 'yy' });
    expect(await find(a, unit('b', { '1.jpg': 'xx', '2.jpg': 'zz' }))).toEqual({});
    expect(await find(a, unit('c', { '1.jpg': 'xx', '2.jpg': 'xx' }))).toEqual({});
  });

  it('3 つとも同じなら、残す 1 つを全部の相手にする', async () => {
    const units = ['a', 'b', 'c'].map((key) => unit(key, { '1.jpg': 'xx' }));
    expect(await find(...units)).toEqual({ b: 'a', c: 'a' });
  });

  it('読めないファイルは、違うものとして扱う', async () => {
    const a = unit('a', { '1.jpg': 'xx' });
    const b = unit('b', { '1.jpg': 'xx' });
    fs.rmSync(path.join(root, 'b/1.jpg'));
    expect(await find(a, b)).toEqual({});
  });
});
