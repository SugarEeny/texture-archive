import { describe, it, expect } from 'vitest';
import { makeImportItem, makeWorkMember } from '../../test-utils/folderImportFixtures';
import type { FolderImportWorkMemberDto } from '../../types/folderImport';
import {
  confirmWorkLabel,
  excludedText,
  fileRangeLabel,
  workNote,
  workPlaces,
  workSummary
} from './workView';

const main = makeWorkMember();
const variant = makeWorkMember({
  id: 2,
  sourcePath: '絵/整理済み',
  role: 'variant',
  variantLabel: '整理済み'
});
const same = makeWorkMember({
  id: 3,
  sourcePath: '絵/保存用',
  role: 'same',
  sameAsPath: '絵/作者A'
});
const joined = [
  makeWorkMember({ fileCount: 3, pageRanges: [[0, 2]] }),
  makeWorkMember({
    id: 2,
    sourcePath: '絵/保存用',
    role: 'page',
    fileCount: 3,
    pageRanges: [[3, 5]]
  })
];
const work = (members: FolderImportWorkMemberDto[], over = {}) =>
  makeImportItem({ matchKind: 'id', work: members, ...over });
const GAP = 'p3 が見つかりません';

describe('workSummary', () => {
  it('本体のページ数とバリアントの数。同じ中身で除くものは場所に添える', () => {
    expect(workSummary(work([main, variant, same]))).toEqual({
      title: '本体 12 ページ ＋ バリアント 1',
      detail: '作者A ・ 整理済み ・ 保存用（同じ中身 12 枚は除く）',
      isWarning: false
    });
  });

  it('別の場所のページをまとめたものは、場所ごとの番号を出す', () => {
    expect(workSummary(work(joined, { decision: 'target' }))).toEqual({
      title: '本体 6 ページ（2 か所をまとめる）',
      detail: '作者A p0〜p2 ・ 保存用 p3〜p5',
      isWarning: false
    });
  });

  it('番号が飛んでいれば警告にし、確定した後は普通に戻す', () => {
    expect(workSummary(work(joined, { reviewReason: GAP }))).toMatchObject({
      title: `本体 6 ページ ・ ${GAP}`,
      isWarning: true
    });
    const confirmed = work(joined, {
      reviewReason: GAP,
      decision: 'target',
      decidedByUser: true
    });
    expect(workSummary(confirmed)).toMatchObject({
      title: '本体 6 ページ（2 か所をまとめる）',
      detail: '作者A ・ 保存用 ・ 確定済み',
      isWarning: false
    });
  });

  it('書庫は「ファイル」で数える。人が外したものも場所に添える', () => {
    const cbz = { canBePage: false, pageRanges: null, fileCount: 1 };
    const members = [
      makeWorkMember({ ...cbz, sourcePath: '本/a.cbz' }),
      makeWorkMember({ ...cbz, id: 2, sourcePath: '本/b.cbz', role: 'excluded' })
    ];
    expect(workSummary(work(members))).toMatchObject({
      title: '本体 1 ファイル',
      detail: 'a.cbz ・ b.cbz（取り込まない）'
    });
  });
});

describe('workPlaces', () => {
  it('末尾が同じ名前になる場所には、その上のフォルダを付ける', () => {
    const members = [
      makeWorkMember({ sourcePath: '本/A/夜空.cbz' }),
      makeWorkMember({ id: 2, sourcePath: '本/B/夜空.cbz' }),
      makeWorkMember({ id: 3, sourcePath: '本/C' })
    ];
    expect([...workPlaces(members).values()]).toEqual(['A/夜空.cbz', 'B/夜空.cbz', 'C']);
  });
});

describe('workNote / confirmWorkLabel', () => {
  it('確認が要るときは理由。番号の飛びは「無いまま」と分かるボタンにする', () => {
    const item = work(joined, { reviewReason: GAP });
    expect(workNote(item)).toEqual({ text: GAP, isWarning: true });
    expect(confirmWorkLabel(item)).toBe('p3 が無いまま確定して次へ');
    const variants = work([main, variant], { reviewReason: '番号が重なるため' });
    expect(confirmWorkLabel(variants)).toBe('この構成で確定して次へ');
  });

  it('機械がまとめて対象に入れたものと、人が確定したものを言い分ける', () => {
    const auto = work(joined, { decision: 'target' });
    expect(workNote(auto)?.text).toBe('番号が続くので、2 か所を 1 作品のページにまとめました');
    expect(workNote({ ...auto, decidedByUser: true })?.text).toMatch(/^確定済みです/);
    expect(confirmWorkLabel(auto)).toBe('確定済み・次へ');
  });
});

describe('excludedText', () => {
  it('同じ中身のときは、どれと同じかを添える', () => {
    const places = workPlaces([main, same]);
    expect(excludedText(same, [main, same], places)).toBe(
      '取り込まない 12 枚（保存用）。作者A のファイルと中身が同じです'
    );
    expect(excludedText({ ...same, role: 'excluded', sameAsPath: null }, [main], places)).toBe(
      '取り込まない 12 枚（保存用）'
    );
  });
});

describe('fileRangeLabel', () => {
  it.each([
    [['98765432_p0.png', '98765432_p11.png'], '98765432_p0〜p11.png'],
    [['001.jpg', '024.jpg'], '001〜024.jpg'],
    [['98765432_文字なし.png'], '98765432_文字なし.png'],
    [['表紙.png', '裏.jpg'], '表紙.png〜裏.jpg'],
    [[], '']
  ])('%j → %s', (names, expected) => {
    expect(fileRangeLabel(names, names.length)).toBe(expected);
  });

  it('全部の名前が分からないときは「ほか」で終える', () => {
    expect(fileRangeLabel(['001.jpg', '002.jpg'], 600)).toBe('001.jpg ほか');
  });
});
