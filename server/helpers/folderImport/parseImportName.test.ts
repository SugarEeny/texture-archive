import { describe, it, expect } from 'vitest';
import { parseImportName, type ResolveKnownId } from './parseImportName';

/** 既知の ID（採録か作品にある ID）。大文字小文字は区別せず、登録してある表記を返す */
function known(...ids: string[]): ResolveKnownId {
  const byKey = new Map(ids.map((id) => [id.toLowerCase(), id]));
  return (token) => byKey.get(token.toLowerCase()) ?? null;
}
const parse = (name: string, ...ids: string[]) => parseImportName(name, known(...ids));

describe('parseImportName - ID とページ番号', () => {
  it.each([
    ['98765432', null],
    ['98765432_p0', 0],
    ['98765432_p10', 10],
    ['98765432-1', 1],
    ['98765432_01', 1],
    ['98765432 (1)', 1],
    ['98765432(01)', 1],
    ['98765432[2]', 2],
    ['98765432（3）', 3],
    ['98765432_page4', 4],
    // 縮小版の保存名。末尾の寸法はページ番号ではない
    ['98765432_p0_master1200', 0]
  ])('%s', (name, page) => {
    expect(parse(name)).toMatchObject({ externalId: '98765432', page, title: null });
  });

  it('全角の数字も同じ ID として読む', () => {
    expect(parse('９８７６５４３２_p1')).toMatchObject({ externalId: '98765432', page: 1 });
  });

  it('英字 + 数字の ID を読む', () => {
    expect(parse('RJ01234567')).toMatchObject({ externalId: 'RJ01234567', page: null });
  });

  // 19 桁は Number にすると下の桁が壊れる
  it('桁の多い ID をそのままの文字列で返す', () => {
    expect(parse('1234567890123456789-2')).toMatchObject({
      externalId: '1234567890123456789',
      page: 2
    });
  });
});

describe('parseImportName - ID と題名', () => {
  it.each([
    ['98765432_星屑の図書館', '星屑の図書館'],
    ['星屑の図書館 [98765432]', '星屑の図書館'],
    ['[98765432] 星屑の図書館', '星屑の図書館'],
    ['【98765432】星屑の図書館', '星屑の図書館'],
    ['星屑の図書館_98765432', '星屑の図書館'],
    ['01 [98765432] 星屑の図書館', '星屑の図書館']
  ])('%s', (name, title) => {
    expect(parse(name)).toMatchObject({ externalId: '98765432', title });
  });

  it('題名と番号の両方があれば、どちらも読む', () => {
    expect(parse('星屑の図書館_98765432_p3')).toMatchObject({
      externalId: '98765432',
      page: 3,
      title: '星屑の図書館'
    });
  });
});

describe('parseImportName - 既知の ID を優先する', () => {
  it('記号を挟む ID は、既知のときだけ ID にする', () => {
    expect(parse('AB-0001', 'AB-0001')).toMatchObject({ externalId: 'AB-0001', idSource: 'known' });
    expect(parse('AB-0001')).toMatchObject({ externalId: null, title: 'AB-0001' });
  });

  it('登録してある表記で返す', () => {
    expect(parse('ab-0001 星屑の図書館', 'AB-0001')).toMatchObject({ externalId: 'AB-0001' });
  });

  it('ID らしい数字が 2 つあっても、片方だけが既知ならそれを採る', () => {
    expect(parse('11112222_98765432_p0', '98765432')).toMatchObject({
      externalId: '98765432',
      page: 0,
      ambiguousId: false
    });
  });

  it('既知の ID が別の既知の ID を含むなら、長い方を採る', () => {
    expect(parse('123456-2', '123456', '123456-2')).toMatchObject({
      externalId: '123456-2',
      page: null
    });
  });

  it.each([
    ['11112222_98765432', []],
    ['11112222_98765432', ['11112222', '98765432']]
  ])('どちらの ID か決められなければ ID なし + 曖昧の印（%s / 既知 %j）', (name, ids) => {
    expect(parse(name, ...ids)).toMatchObject({ externalId: null, ambiguousId: true });
  });
});

describe('parseImportName - ID と間違えやすいもの', () => {
  it.each([
    'IMG_0021',
    'DSC00021',
    '1920x1080',
    '20240115',
    '20240115123045',
    'IMG20240115123045',
    'IMG_20240115_123045',
    'page00012',
    '001',
    '星屑の図書館 2'
  ])('%s は ID にしない', (name) => {
    expect(parse(name)).toMatchObject({ externalId: null, ambiguousId: false, title: name });
  });

  it('日付に見える数字も、既知なら ID にする', () => {
    expect(parse('20240115_p0', '20240115')).toMatchObject({ externalId: '20240115', page: 0 });
  });

  // 並べ替えの番号・巻数・ページ番号と区別が付かない
  it.each(['12 星屑の図書館', '星屑の図書館 12', '星屑の図書館 (12)', '12'])(
    '4 桁以下の数字は、既知でも ID にしない（%s）',
    (name) => {
      expect(parse(name, '12').externalId).toBeNull();
    }
  );
});

describe('parseImportName - 先頭の並べ替え番号', () => {
  it.each([
    ['01 星屑の図書館', '星屑の図書館'],
    ['003_星屑の図書館', '星屑の図書館'],
    ['12. 星屑の図書館', '星屑の図書館'],
    ['1-星屑の図書館', '星屑の図書館'],
    ['[01] 星屑の図書館', '星屑の図書館'],
    ['(2) 星屑の図書館', '星屑の図書館'],
    ['01 星屑の図書館 第2巻', '星屑の図書館 第2巻']
  ])('%s は番号を外し、元の名前も照合に残す', (name, title) => {
    expect(parse(name)).toMatchObject({ title, titleCandidates: [title, name] });
  });

  // 空白だけの区切り + 0 埋めなしは、数字で始まる題名のことが多い
  it.each([
    ['100 の質問', 'の質問'],
    ['7 人の司書', '人の司書']
  ])('%s は元の名前を題名にし、番号を外した名前も照合に残す', (name, stripped) => {
    expect(parse(name)).toMatchObject({ title: name, titleCandidates: [name, stripped] });
  });

  it.each(['1.5 の世界', '2024 年の記録', '3-2', '100万回の夜', '星屑の図書館'])(
    '%s は番号とみなさない',
    (name) => {
      expect(parse(name)).toMatchObject({ title: name, titleCandidates: [name] });
    }
  );
});

describe('parseImportName - 文字の形', () => {
  it('NFD のファイル名を NFC にそろえる', () => {
    const nfd = 'ガラスの図書館'.normalize('NFD');
    expect(nfd).not.toBe('ガラスの図書館');
    expect(parse(nfd).title).toBe('ガラスの図書館');
  });
});
