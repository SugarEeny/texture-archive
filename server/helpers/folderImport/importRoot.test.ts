// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { listImportFolders, openImportRoot, resolveImportPath } from './importRoot';
import { scanImportFiles } from './scanImportFiles';

let base: string;
let importDir: string;
let dataDir: string;

beforeEach(() => {
  // macOS の一時フォルダは /private へのリンクなので、実体のパスにそろえておく
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-import-root-')));
  importDir = path.join(base, 'import');
  dataDir = path.join(base, 'data');
  fs.mkdirSync(importDir);
  fs.mkdirSync(dataDir);
});
afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

function put(relPath: string, body = 'x') {
  const abs = path.join(importDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}

describe('openImportRoot', () => {
  it('フォルダがあれば使える。書き込めるかも返す', async () => {
    expect(await openImportRoot(importDir, dataDir)).toEqual({
      available: true,
      realPath: importDir,
      writable: true
    });
  });

  it('無ければ、つながっていないと返す', async () => {
    expect(await openImportRoot(path.join(base, 'nothing'), dataDir)).toEqual({
      available: false,
      reason: 'missing'
    });
  });

  // 自分のデータを移行元にすると、作品のファイルを取り込んで消すことになりうる
  it('データの置き場所と重なっていれば使わせない（どちらが内側でも）', async () => {
    const overlaps = { available: false, reason: 'overlaps-data' };
    expect(await openImportRoot(dataDir, dataDir)).toEqual(overlaps);
    expect(await openImportRoot(base, dataDir)).toEqual(overlaps);
    fs.mkdirSync(path.join(dataDir, 'sub'));
    expect(await openImportRoot(path.join(dataDir, 'sub'), dataDir)).toEqual(overlaps);
  });

  it('リンク越しにデータの置き場所を指していても見つける', async () => {
    const link = path.join(base, 'link');
    fs.symlinkSync(dataDir, link);
    expect(await openImportRoot(link, dataDir)).toMatchObject({ reason: 'overlaps-data' });
  });

  it('名前の先頭が同じだけの隣のフォルダは、重なりとみなさない', async () => {
    const sibling = path.join(base, 'data-old');
    fs.mkdirSync(sibling);
    expect(await openImportRoot(sibling, dataDir)).toMatchObject({ available: true });
  });
});

describe('resolveImportPath', () => {
  it('移行元からの相対パスを実体のパスにする', async () => {
    put('漫画/作品/1.jpg');
    expect(await resolveImportPath(importDir, '漫画/作品')).toBe(path.join(importDir, '漫画/作品'));
    expect(await resolveImportPath(importDir, '')).toBe(importDir);
  });

  it.each(['..', '../data', '漫画/../../data', '/etc', '漫画\0', './漫画', '漫画//作品'])(
    '%j は 400',
    async (relPath) => {
      await expect(resolveImportPath(importDir, relPath)).rejects.toMatchObject({ status: 400 });
    }
  );

  it('外を指すリンクは 400', async () => {
    fs.symlinkSync(dataDir, path.join(importDir, 'escape'));
    await expect(resolveImportPath(importDir, 'escape')).rejects.toMatchObject({ status: 400 });
  });

  it('無いパスは 404', async () => {
    await expect(resolveImportPath(importDir, '無い')).rejects.toMatchObject({ status: 404 });
  });
});

describe('listImportFolders', () => {
  it('直下のフォルダだけを自然な順で返す（隠し・ファイル・リンクは出さない）', async () => {
    put('10巻/1.jpg');
    put('2巻/1.jpg');
    put('.trash/1.jpg');
    put('@eaDir/1.jpg');
    put('迷子.jpg');
    fs.symlinkSync(dataDir, path.join(importDir, 'link'));
    expect(await listImportFolders(importDir, '')).toEqual([
      { name: '2巻', relPath: '2巻' },
      { name: '10巻', relPath: '10巻' }
    ]);
    fs.mkdirSync(path.join(importDir, '2巻/特典'));
    expect(await listImportFolders(importDir, '2巻')).toEqual([
      { name: '特典', relPath: '2巻/特典' }
    ]);
  });
});

describe('scanImportFiles', () => {
  it('下の階層まで、移行元からの相対パス・大きさ・更新日時を集める', async () => {
    put('漫画/作品A/1.jpg', 'abc');
    put('漫画/作品B/表/2.jpg', 'abcde');
    const r = await scanImportFiles(importDir, '漫画');
    expect(r.files.map((f) => [f.relPath, f.size]).sort()).toEqual([
      ['漫画/作品A/1.jpg', 3],
      ['漫画/作品B/表/2.jpg', 5]
    ]);
    expect(r.files[0].mtimeMs).toBeGreaterThan(0);
    expect(r).toMatchObject({ linkCount: 0, unreadable: [] });
  });

  // たどると、移行元の外のファイルを取り込んだり、循環して終わらなくなったりする
  it('リンクはたどらず、数だけ返す', async () => {
    put('作品/1.jpg');
    fs.symlinkSync(importDir, path.join(importDir, '作品/loop'));
    fs.symlinkSync(path.join(importDir, '作品/1.jpg'), path.join(importDir, '作品/2.jpg'));
    const r = await scanImportFiles(importDir, '');
    expect(r.files.map((f) => f.relPath)).toEqual(['作品/1.jpg']);
    expect(r.linkCount).toBe(2);
  });

  it('読めないフォルダがあっても止まらず、場所を返す', async () => {
    put('読める/1.jpg');
    put('読めない/1.jpg');
    const locked = path.join(importDir, '読めない');
    fs.chmodSync(locked, 0o000);
    try {
      const r = await scanImportFiles(importDir, '');
      expect(r.files.map((f) => f.relPath)).toEqual(['読める/1.jpg']);
      expect(r.unreadable).toEqual(['読めない']);
    } finally {
      fs.chmodSync(locked, 0o755);
    }
  });

  it('中止されたら途中でやめる', async () => {
    put('a/1.jpg');
    const r = await scanImportFiles(importDir, '', { isCanceled: () => true });
    expect(r.files).toEqual([]);
  });
});
