// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import { groupImportUnits, type ImportUnitKind } from './groupImportUnits';
import { createImportUnitFiles } from './importUnitFiles';
import { scanImportFiles } from './scanImportFiles';

let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-unit-files-')));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function put(relPath: string, body = 'x') {
  const abs = path.join(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
const knows = (id: string) => (token: string) =>
  token.toLowerCase() === id.toLowerCase() ? id : null;

/** 走査で見つけた件を、そのまま引き直しの入力にする */
async function scanned(unit: ImportUnitKind, resolveKnownId = knows(''), contentTypeId = 'image') {
  const { files } = await scanImportFiles(root, '');
  return groupImportUnits(files, { unit, contentTypeId, resolveKnownId }).units;
}
const find = (
  unitKind: ImportUnitKind,
  item: { sourcePath: string; unitKey: string; manifestHash: string; externalId?: string | null },
  resolveKnownId = knows(''),
  contentTypeId = 'image'
) =>
  createImportUnitFiles({ rootRealPath: root, resolveKnownId }).find(
    { unit: unitKind, contentTypeId },
    {
      externalId: null,
      ...item
    }
  );

const BY_ID = { unit: 'id', contentTypeId: 'image' };

describe('createImportUnitFiles', () => {
  it('作品形式で分かれた件も、走査のときと同じ形で引く', async () => {
    put('絵/98765432_1.cbz', 'one');
    put('絵/98765432_2.cbz', 'two');
    for (const type of ['manga', 'files']) {
      const units = await scanned('id', knows(''), type);
      expect(units).toHaveLength(type === 'manga' ? 2 : 1);
      for (const unit of units) {
        expect(await find('id', unit, knows(''), type)).toEqual({
          files: unit.files,
          unchanged: true
        });
      }
    }
  });

  it.each(['folder', 'file', 'id'] as const)(
    'スキャンのときと同じファイルを、同じ順で引く（%s）',
    async (kind) => {
      put('絵/98765432_p10.jpg', 'ten');
      put('絵/98765432_p2.jpg', 'two');
      put('絵/夜空.jpg', 'sky');
      put('絵/.DS_Store');
      const units = await scanned(kind);
      expect(units.length).toBeGreaterThan(0);
      for (const unit of units) {
        expect(await find(kind, unit)).toEqual({ files: unit.files, unchanged: true });
      }
    }
  );

  it('走査の後に、増えた・減った・書き換わったことに気付く', async () => {
    put('絵/1.jpg', 'a');
    put('絵/2.jpg', 'b');
    const [unit] = await scanned('folder');
    put('絵/3.jpg');
    expect(await find('folder', unit)).toMatchObject({ unchanged: false });
    fs.rmSync(path.join(root, '絵/3.jpg'));
    expect(await find('folder', unit)).toMatchObject({ unchanged: true });
    put('絵/2.jpg', 'bbb');
    expect(await find('folder', unit)).toMatchObject({ unchanged: false });
    fs.rmSync(path.join(root, '絵/2.jpg'));
    expect(await find('folder', unit)).toMatchObject({ unchanged: false });
  });

  it('場所ごと無くなっていれば、空で変わったと返す', async () => {
    put('絵/1.jpg');
    const [folder] = await scanned('folder');
    const [file] = await scanned('file');
    fs.rmSync(path.join(root, '絵'), { recursive: true });
    expect(await find('folder', folder)).toEqual({ files: [], unchanged: false });
    expect(await find('file', file)).toEqual({ files: [], unchanged: false });
  });

  // 採録が増減すると、記号入りの ID のまとまり方が走査のときと変わる
  it('走査の後に採録が増えても減っても、走査のときのまとまりで引く', async () => {
    put('絵/ab-0001_p0.jpg', 'a');
    put('絵/ab-0001_p1.jpg', 'b');
    const before = await scanned('id');
    expect(before).toHaveLength(2);
    expect(await find('id', before[0], knows('AB-0001'))).toMatchObject({ unchanged: true });

    const [after] = await scanned('id', knows('AB-0001'));
    expect(after.files).toHaveLength(2);
    expect(await find('id', { ...after, externalId: 'AB-0001' })).toMatchObject({
      unchanged: true
    });
  });

  // 数万ファイルのフォルダで、1 件ごとに全部を読み直すと終わらなくなる
  it('同じフォルダの件を続けて引くときは、フォルダを 1 回だけ読む', async () => {
    for (const id of ['11111111', '22222222', '33333333']) put(`絵/${id}.jpg`);
    const units = await scanned('id');
    const unitFiles = createImportUnitFiles({ rootRealPath: root, resolveKnownId: knows('') });
    await unitFiles.find(BY_ID, { ...units[0], externalId: null });
    put('絵/22222222_p1.jpg');
    // 一覧は最初に読んだもの。だから後から増えた 1 枚は見えず、中身の変化だけを見る
    expect(await unitFiles.find(BY_ID, { ...units[1], externalId: null })).toMatchObject({
      unchanged: true
    });
  });
});
