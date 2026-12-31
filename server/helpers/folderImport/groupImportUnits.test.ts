import { describe, it, expect } from 'vitest';
import { groupImportUnits, type ImportFile, type ImportUnitKind } from './groupImportUnits';

const file = (relPath: string, size = 10): ImportFile => ({ relPath, size, mtimeMs: 1000 });

function group(unit: ImportUnitKind, paths: string[], contentTypeId = 'image', ids: string[] = []) {
  return groupImportUnits(
    paths.map((p) => file(p)),
    {
      unit,
      contentTypeId,
      resolveKnownId: (t) => (ids.includes(t) ? t : null)
    }
  );
}
const shape = (r: ReturnType<typeof group>) =>
  r.units.map((u) => [u.sourcePath, u.unitKey, u.files.map((f) => f.relPath.split('/').pop())]);

describe('groupImportUnits - 同じ ID のファイルをまとめる', () => {
  it('同じフォルダの同じ ID を 1 件にし、番号を数値の順に並べる', () => {
    const r = group('id', ['絵/98765432_p10.jpg', '絵/98765432_p2.jpg', '絵/11112222.png']);
    expect(shape(r)).toEqual([
      ['絵', '11112222', ['11112222.png']],
      ['絵', '98765432', ['98765432_p2.jpg', '98765432_p10.jpg']]
    ]);
    expect(r.units[1]).toMatchObject({ totalBytes: 20, parsed: { externalId: '98765432' } });
  });

  // 1 枚目に番号が無く 2 枚目から (1) が付く保存のしかた
  it('番号の無いファイルを先頭に置く', () => {
    const r = group('id', ['98765432 (1).jpg', '98765432.jpg']);
    expect(shape(r)[0][2]).toEqual(['98765432.jpg', '98765432 (1).jpg']);
  });

  it('フォルダ名が ID で中が連番だけなら、フォルダの ID でまとめる', () => {
    const r = group('id', ['98765432/002.jpg', '98765432/001.jpg']);
    expect(shape(r)).toEqual([['98765432', '98765432', ['001.jpg', '002.jpg']]]);
  });

  it('別のフォルダにある同じ ID はまとめない（同じ相手に当たったことは照合で見つける）', () => {
    const r = group('id', ['a/98765432.jpg', 'b/98765432.jpg']);
    expect(shape(r).map((u) => u[0])).toEqual(['a', 'b']);
  });

  it('番号が重なるものは、同じフォルダでも別の件にし、名前の案とページの範囲を持つ', () => {
    const names = ['p0.png', 'p1.png', 'p0.jpg', '文字なし.png'];
    const r = group(
      'id',
      names.map((name) => `絵/98765432_${name}`)
    );
    expect(r.units.map((u) => [u.unitKey, u.variantLabel, u.files.length, u.pageRanges])).toEqual([
      ['98765432', 'png', 2, [[0, 1]]],
      ['98765432_jpg', 'jpg', 1, [[0, 0]]],
      ['98765432_文字なし', '文字なし', 1, null]
    ]);
    expect(r.units.every((u) => u.parsed.externalId === '98765432')).toBe(true);
  });

  it('ID のフォルダの中の連番も、ページの範囲として読む', () => {
    const r = group('id', ['98765432/004.jpg', '98765432/005.jpg']);
    expect(r.units[0].pageRanges).toEqual([[4, 5]]);
  });

  it('書庫は 1 つで完結しているので、番号が付いていてもページの範囲を持たない', () => {
    const r = group('file', ['98765432_1.cbz', '98765432_2.jpg'], 'manga');
    expect(r.units.map((u) => u.pageRanges)).toEqual([null, [[2, 2]]]);
  });

  it('ID の読めないファイルは 1 つずつ別の件にする', () => {
    const r = group('id', ['絵/夜空.jpg', '絵/海辺.jpg']);
    expect(r.units.map((u) => u.unitKey)).toEqual(['夜空.jpg', '海辺.jpg'].sort());
  });
});

describe('groupImportUnits - フォルダごと', () => {
  it('直下にファイルのあるフォルダを 1 件にし、フォルダ名を読む', () => {
    const r = group('folder', ['星見堂/01 星屑の図書館/2.jpg', '星見堂/01 星屑の図書館/10.jpg']);
    expect(shape(r)).toEqual([['星見堂/01 星屑の図書館', '', ['2.jpg', '10.jpg']]]);
    expect(r.units[0].parsed.title).toBe('星屑の図書館');
  });

  it('フォルダ名に ID が無く、中のファイルが全部同じ ID なら、その ID を使う', () => {
    const r = group('folder', ['夜空の絵/98765432_p0.jpg', '夜空の絵/98765432_p1.jpg']);
    expect(r.units[0].parsed).toMatchObject({ externalId: '98765432', title: '夜空の絵' });
  });

  it('中のファイルの ID がばらばらなら、ID は無しのまま', () => {
    const r = group('folder', ['夜空の絵/98765432.jpg', '夜空の絵/11112222.jpg']);
    expect(r.units[0].parsed.externalId).toBeNull();
  });

  // まとめると、サークルのフォルダに紛れた 1 枚のせいで下の全作品が 1 件に化ける
  it('下のフォルダにもファイルがあれば別々の件にし、親に印を付ける', () => {
    const r = group('folder', ['星見堂/告知.jpg', '星見堂/作品A/1.jpg', '星見堂/作品B/1.jpg']);
    expect(r.units.map((u) => [u.sourcePath, u.hasNestedFiles])).toEqual([
      ['星見堂', true],
      ['星見堂/作品A', false],
      ['星見堂/作品B', false]
    ]);
  });

  it('走査するフォルダ直下のファイルは対象にせず、件数を返す', () => {
    const r = group('folder', ['迷子.jpg', '作品/1.jpg']);
    expect(shape(r)).toEqual([['作品', '', ['1.jpg']]]);
    expect(r.looseFileCount).toBe(1);
  });

  it('走査したフォルダの名前も、場所と ID の読み取りに使う', () => {
    const files = [file('絵/98765432/001.jpg'), file('絵/98765432/002.jpg')];
    const base = { contentTypeId: 'image', resolveKnownId: () => null };
    const byId = groupImportUnits(files, { ...base, unit: 'id', rootPath: '絵/98765432' });
    expect(byId.units).toMatchObject([{ sourcePath: '絵/98765432', unitKey: '98765432' }]);
    const byFolder = groupImportUnits(files, { ...base, unit: 'folder', rootPath: '絵/98765432' });
    expect(byFolder).toMatchObject({ units: [], looseFileCount: 2 });
  });
});

describe('groupImportUnits - 同じ ID でも、まとめると取り込めないもの', () => {
  const keysOf = (paths: string[], type: string) =>
    group('id', paths, type).units.map((u) => [u.unitKey, u.files.length, u.blocked]);

  it('漫画の書庫と PDF は 1 つずつ分け、画像だけをまとめる', () => {
    expect(keysOf(['絵/98765432_1.cbz', '絵/98765432_2.cbz'], 'manga')).toEqual([
      ['98765432_1.cbz', 1, null],
      ['98765432_2.cbz', 1, null]
    ]);
    const mixed = ['絵/98765432.pdf', '絵/98765432_p0.jpg', '絵/98765432_p1.jpg'];
    expect(keysOf(mixed, 'image')).toEqual([
      ['98765432', 2, null],
      ['98765432.pdf', 1, null]
    ]);
    // ID がフォルダ名の側にあるとき
    expect(keysOf(['98765432/上.cbz', '98765432/下.cbz'], 'manga')).toEqual([
      ['上.cbz', 1, null],
      ['下.cbz', 1, null]
    ]);
  });

  it('1 つだけの書庫と、いくつも入れられる形式は分けない', () => {
    expect(keysOf(['絵/98765432_1.cbz'], 'manga')).toEqual([['98765432', 1, null]]);
    expect(keysOf(['絵/98765432_1.zip', '絵/98765432_2.zip'], 'files')).toEqual([
      ['98765432', 2, null]
    ]);
    expect(keysOf(['絵/98765432_1.mp4', '絵/98765432_2.mp4'], 'video')).toEqual([
      ['98765432', 2, null]
    ]);
  });
});

describe('groupImportUnits - ファイルごと', () => {
  it('1 ファイル = 1 件にし、拡張子を外した名前を読む', () => {
    const r = group('file', ['漫画/01 星屑の図書館.cbz', '漫画/夜空.vol.2.cbz'], 'manga');
    expect(r.units.map((u) => [u.sourcePath, u.parsed.title])).toEqual([
      ['漫画/01 星屑の図書館.cbz', '星屑の図書館'],
      ['漫画/夜空.vol.2.cbz', '夜空.vol.2']
    ]);
  });
});

describe('groupImportUnits - 無視するファイル', () => {
  it('隠しファイルと OS / NAS が作るファイルを数えない', () => {
    const r = group('folder', [
      '作品/1.jpg',
      '作品/.DS_Store',
      '作品/Thumbs.db',
      '作品/desktop.ini',
      '作品/@eaDir/1.jpg',
      '.trash/2.jpg',
      '__MACOSX/作品/1.jpg'
    ]);
    expect(shape(r)).toEqual([['作品', '', ['1.jpg']]]);
    expect(r.ignoredFileCount).toBe(6);
  });
});

describe('groupImportUnits - 取り込めないもの', () => {
  const blocked = (paths: string[], type: string) => group('folder', paths, type).units[0].blocked;

  it.each([
    ['manga', ['作品/1.jpg', '作品/2.png']],
    ['manga', ['作品/本.cbz']],
    ['manga', ['作品/本.pdf']],
    ['image', ['作品/1.jpg', '作品/2.psd']],
    ['video', ['作品/1.mp4', '作品/2.mkv']],
    ['files', ['作品/1.zip', '作品/2.zip', '作品/readme.txt']]
  ])('%s: %j は取り込める', (type, paths) => {
    expect(blocked(paths, type)).toBeNull();
  });

  it.each([
    ['manga', ['作品/1.jpg', '作品/奥付.txt'], /奥付\.txt/],
    ['manga', ['作品/1.cbz', '作品/2.cbz'], /書庫/],
    ['manga', ['作品/1.cbz', '作品/2.jpg'], /書庫/],
    ['manga', ['作品/1.pdf', '作品/2.jpg'], /PDF/],
    ['manga', ['作品/1.psd'], /1\.psd/],
    ['video', ['作品/1.mp4', '作品/表紙.jpg'], /表紙\.jpg/],
    ['novel', ['作品/1.zip', '作品/2.zip'], /書庫/]
  ])('%s: %j は理由を付けて止める', (type, paths, reason) => {
    expect(blocked(paths, type)).toMatch(reason);
  });

  it('UTF-8 でない名前のファイルがあれば止める（開けないため）', () => {
    expect(blocked(['作品/\uFFFD\uFFFD.jpg'], 'image')).toMatch(/文字コード/);
  });

  it('NFC にそろえると同じ名前になるファイルがあれば止める（片方が消えるため）', () => {
    const nfc = 'ガ.jpg'.normalize('NFC');
    const nfd = 'ガ.jpg'.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    expect(blocked([`作品/${nfc}`, `作品/${nfd}`], 'image')).toMatch(/同じ名前/);
  });
});

describe('groupImportUnits - 変更の検知', () => {
  const hash = (files: ImportFile[]) =>
    groupImportUnits(files, { unit: 'folder', contentTypeId: 'image', resolveKnownId: () => null })
      .units[0].manifestHash;
  const a = file('作品/1.jpg');
  const b = file('作品/2.jpg');

  it('並びが違っても同じ値、サイズ・更新日時・数が変われば違う値になる', () => {
    expect(hash([a, b])).toBe(hash([b, a]));
    expect(hash([a, { ...b, size: 11 }])).not.toBe(hash([a, b]));
    expect(hash([a, { ...b, mtimeMs: 1001 }])).not.toBe(hash([a, b]));
    expect(hash([a])).not.toBe(hash([a, b]));
  });
});
