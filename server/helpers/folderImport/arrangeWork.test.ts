import { describe, it, expect } from 'vitest';
import { arrangeWork, type WorkMember } from './arrangeWork';
import type { PageRange } from './pageRanges';

const pages = (...ranges: PageRange[]): Partial<WorkMember> => ({
  pageRanges: ranges,
  fileCount: ranges.reduce((sum, [from, to]) => sum + to - from + 1, 0)
});
const member = (folder: string, over: Partial<WorkMember> = {}): WorkMember => ({
  key: over.key ?? folder,
  folder,
  fileCount: 1,
  totalBytes: 100,
  pageRanges: null,
  variantLabel: null,
  sameAs: null,
  ...over
});
const arrange = (...members: WorkMember[]) => {
  const { roles, reviewReason } = arrangeWork(members);
  return { roles: roles.map((r) => (r.label === null ? r.role : [r.role, r.label])), reviewReason };
};

it('名前の案が無く、フォルダも同じなら、件の名前をバリアントの名前にする', () => {
  const r = arrange(
    member('絵', { key: '絵\u000098765432_文字なし', variantLabel: '文字なし', fileCount: 2 }),
    member('絵', { key: '絵\u000098765432' })
  );
  expect(r.roles).toEqual(['main', ['variant', '98765432']]);
  // 件がファイルのときは、鍵の後ろが空
  const files = arrange(
    member('絵', { key: '絵/a.zip\u0000', fileCount: 2 }),
    member('絵', { key: '絵/b.zip\u0000' })
  );
  expect(files.roles).toEqual(['main', ['variant', 'b.zip']]);
});

describe('arrangeWork - ページ', () => {
  it('番号が重ならず続いていれば、フォルダが違っても 1 作品のページにする', () => {
    expect(arrange(member('絵/保存用', pages([3, 5])), member('絵/作者B', pages([0, 2])))).toEqual({
      roles: ['page', 'main'],
      reviewReason: null
    });
  });

  it('番号が互い違いでも、合わせて続いていればページにする', () => {
    const r = arrange(member('a', pages([0, 0], [2, 2])), member('b', pages([1, 1], [3, 3])));
    expect(r).toEqual({ roles: ['main', 'page'], reviewReason: null });
  });

  it('番号が飛んでいれば、ページの案のまま確認に回す', () => {
    expect(arrange(member('a', pages([0, 2])), member('b', pages([4, 6], [9, 9])))).toEqual({
      roles: ['main', 'page'],
      reviewReason: 'p3、p7〜p8 が見つかりません'
    });
  });
});

describe('arrangeWork - バリアント', () => {
  const OVERLAP = '番号が重なるため、バリアントに分けました';

  it('番号が重なれば、ページの多い方を本体にして、フォルダ名を付ける', () => {
    expect(
      arrange(member('絵/整理済み', pages([0, 3])), member('絵/作者A', pages([0, 11])))
    ).toEqual({ roles: [['variant', '整理済み'], 'main'], reviewReason: OVERLAP });
  });

  it('ページの数が同じなら、合計の大きい方を本体にする', () => {
    const small = member('絵/整理済み', { ...pages([0, 11]), totalBytes: 21 });
    const large = member('絵/作者A', { ...pages([0, 11]), totalBytes: 48 });
    expect(arrange(small, large).roles).toEqual([['variant', '整理済み'], 'main']);
  });

  it('ファイル名から読めた言葉があれば、フォルダ名より優先する', () => {
    const main = member('絵/作者A', { ...pages([0, 11]), key: '1' });
    const other = member('絵/作者A', { variantLabel: '文字なし', key: '2' });
    expect(arrange(main, other)).toEqual({
      roles: ['main', ['variant', '文字なし']],
      reviewReason: '番号で続いていないものがあるため、バリアントに分けました'
    });
  });

  it('言葉の付いたものは、番号が続いていてもページにしない', () => {
    const r = arrange(
      member('a', pages([0, 2])),
      member('b', { ...pages([3, 3]), variantLabel: '文字なし' })
    );
    expect(r.roles).toEqual(['main', ['variant', '文字なし']]);
    expect(r.reviewReason).not.toBeNull();
  });

  it('本体に番号が続くものは、バリアントがあってもページのままにする', () => {
    const r = arrange(
      member('絵/作者A', pages([0, 5])),
      member('絵/続き', pages([6, 7])),
      member('絵/整理済み', pages([0, 4]))
    );
    expect(r.roles).toEqual(['main', 'page', ['variant', '整理済み']]);
    expect(r.reviewReason).toBe(OVERLAP);
  });

  it('同じ名前のフォルダなら、本体と違う所のフォルダ名を付ける', () => {
    const r = arrange(
      member('購入/星見堂/夜空の散歩', { fileCount: 9 }),
      member('保存用/夜空の散歩', { fileCount: 8 })
    );
    expect(r.roles).toEqual(['main', ['variant', '保存用']]);
  });

  it('同じ名前のバリアントが 2 つ以上あれば、フォルダ名と番号で見分ける', () => {
    const word = { variantLabel: '文字なし' };
    const r = arrange(
      member('絵/作者A', { ...pages([0, 5]), key: '1' }),
      member('絵/作者A', { ...word, key: '2' }),
      member('絵/整理済み', { ...word, key: '3' }),
      member('絵/整理済み', { ...word, key: '4' })
    );
    expect(r.roles.slice(1)).toEqual([
      ['variant', '文字なし'],
      ['variant', '文字なし 整理済み'],
      ['variant', '文字なし 整理済み (2)']
    ]);
  });
});

describe('arrangeWork - 同じ中身', () => {
  it('中身が同じものは除き、残りが 1 つなら確認は要らない', () => {
    const a = member('a', { ...pages([0, 5]), key: 'A' });
    const b = member('b', { ...pages([0, 5]), key: 'B', sameAs: 'A' });
    expect(arrange(b, a)).toEqual({ roles: ['same', 'main'], reviewReason: null });
  });

  it('同じ中身の相手がこの作品に居なければ、除かない（どちらも取り込まれなくなるため）', () => {
    const b = member('b', { key: 'B', sameAs: 'A' });
    expect(arrange(b, member('c')).roles).not.toContain('same');
  });
});
