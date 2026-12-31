// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import type { ImportFile } from './groupImportUnits';
import { stagedFileNames, stageImportFiles } from './stageImportFiles';

let base: string;
let root: string;
let destDir: string;
beforeEach(() => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-')));
  root = path.join(base, 'import');
  destDir = path.join(base, 'data/.staging/folder-import-1');
  fs.mkdirSync(root);
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

function put(relPath: string, body: string): ImportFile {
  const abs = path.join(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
  const stat = fs.statSync(abs);
  return { relPath, size: stat.size, mtimeMs: Math.trunc(stat.mtimeMs) };
}
const stage = (files: ImportFile[]) => stageImportFiles({ rootRealPath: root, files, destDir });

describe('stagedFileNames', () => {
  it('名前の順がページの順と同じなら、名前を変えない', () => {
    expect(stagedFileNames(['絵/1.jpg', '絵/2.jpg', '絵/10.jpg'])).toEqual([
      '1.jpg',
      '2.jpg',
      '10.jpg'
    ]);
  });

  // 確定処理は名前の順に並べ直すので、そのままだと 1 枚目が最後に回る
  it('名前の順とページの順が違うときは、頭に番号を付けて順を守る', () => {
    const names = stagedFileNames(['98765432.jpg', '98765432 (1).jpg', '98765432 (2).jpg']);
    expect(names).toEqual(['0001_98765432.jpg', '0002_98765432 (1).jpg', '0003_98765432 (2).jpg']);
    const sorted = [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    expect(sorted).toEqual(names);
  });

  it('名前は NFC にそろえる', () => {
    const nfd = 'が.jpg'.normalize('NFD');
    expect(nfd).not.toBe('が.jpg');
    expect(stagedFileNames([nfd])).toEqual(['が.jpg']);
  });
});

describe('stageImportFiles', () => {
  it('コピーして、移行元は変えない。前に途切れた残りは消してから始める', async () => {
    const files = [put('絵/1.jpg', 'one'), put('絵/2.jpg', 'two')];
    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(path.join(destDir, '残り.jpg'), 'x');
    expect(await stage(files)).toEqual(['1.jpg', '2.jpg']);
    expect(fs.readdirSync(destDir).sort()).toEqual(['1.jpg', '2.jpg']);
    expect(fs.readFileSync(path.join(destDir, '2.jpg'), 'utf8')).toBe('two');
    expect(fs.readdirSync(path.join(root, '絵')).sort()).toEqual(['1.jpg', '2.jpg']);
    // 確定処理が動かしたり消したりしても移行元に響かないよう、別の実体であること
    expect(fs.statSync(path.join(destDir, '1.jpg')).ino).not.toBe(
      fs.statSync(path.join(root, '絵/1.jpg')).ino
    );
  });

  it('読み取り専用のファイルも、後で動かせる権限でコピーする', async () => {
    const file = put('絵/1.jpg', 'one');
    fs.chmodSync(path.join(root, '絵/1.jpg'), 0o444);
    await stage([file]);
    expect(fs.statSync(path.join(destDir, '1.jpg')).mode & 0o600).toBe(0o600);
  });

  it('一覧を読んだ後に中身が変わっていたら、失敗にして作業場所も残さない', async () => {
    const file = put('絵/1.jpg', 'one');
    fs.writeFileSync(path.join(root, '絵/1.jpg'), 'changed');
    await expect(stage([file])).rejects.toThrow(/変わりました/);
    expect(fs.existsSync(destDir)).toBe(false);
  });

  it('途中のフォルダが外へのリンクに替わっていたら、読まない', async () => {
    const outside = path.join(base, 'secret');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, '1.jpg'), 'one');
    const stat = fs.statSync(path.join(outside, '1.jpg'));
    fs.symlinkSync(outside, path.join(root, '絵'));
    const file = { relPath: '絵/1.jpg', size: stat.size, mtimeMs: Math.trunc(stat.mtimeMs) };
    await expect(stage([file])).rejects.toThrow(/移行元の外/);
    expect(fs.existsSync(destDir)).toBe(false);
  });
});
