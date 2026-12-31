import { describe, it, expect } from 'vitest';
import { makeWorkMember } from '../../test-utils/folderImportFixtures';
import type { FolderImportWorkMemberDto } from '../../types/folderImport';
import {
  arrangementProblem,
  arrangementResult,
  initialArrangement,
  toArrangementMembers,
  withLabel,
  withRole
} from './arrangementDraft';

const main = makeWorkMember();
const tidy = makeWorkMember({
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
const work = [main, tidy, same];
const rolesOf = (members: FolderImportWorkMemberDto[], id: number, role: 'main' | 'page') =>
  withRole(initialArrangement(members), members, id, role).map((row) => row.role);

describe('構成の下書き', () => {
  it('いまの構成から始め、同じ中身は「取り込まない」として出す', () => {
    expect(initialArrangement(work)).toEqual([
      { id: 1, role: 'main', label: '作者A' },
      { id: 2, role: 'variant', label: '整理済み' },
      { id: 3, role: 'excluded', label: '保存用' }
    ]);
  });

  it('本体を替えると、前の本体が入れ替わりの役割を引き継ぐ', () => {
    expect(withRole(initialArrangement(work), work, 2, 'main').slice(0, 2)).toEqual([
      { id: 1, role: 'variant', label: '作者A' },
      { id: 2, role: 'main', label: '整理済み' }
    ]);
    // 中身が同じものどうしの入れ替えでは、もう片方を取り込まない
    expect(rolesOf(work, 3, 'main')).toEqual(['excluded', 'variant', 'main']);
  });

  it('人が外したものを本体にしたときは、前の本体をバリアントとして残す', () => {
    const members = [main, { ...tidy, role: 'excluded' as const }];
    expect(rolesOf(members, 2, 'main')).toEqual(['variant', 'main']);
  });

  it('つなげないファイルを本体にしたら、続きのページはバリアントに戻す', () => {
    const members = [
      main,
      { ...tidy, canBePage: false },
      makeWorkMember({ id: 4, sourcePath: '絵/続き', role: 'page' })
    ];
    expect(rolesOf(members, 2, 'main')).toEqual(['variant', 'main', 'variant']);
  });

  it('本体の行は、ほかの行を本体にするまで変えられない', () => {
    expect(rolesOf(work, 1, 'page')).toEqual(['main', 'variant', 'excluded']);
  });

  it('名前が空・重なっているときは理由を返す', () => {
    const draft = initialArrangement(work);
    expect(arrangementProblem(draft)).toBeNull();
    expect(arrangementProblem(withLabel(draft, 2, '  '))).toBe('バリアントの名前を入れてください');
    const two = withRole(draft, work, 3, 'variant');
    expect(arrangementProblem(withLabel(two, 3, '整理済み '))).toBe(
      '同じ名前のバリアントがあります'
    );
  });

  it('保存する形では、バリアントだけに名前を付ける', () => {
    const draft = withLabel(initialArrangement(work), 2, ' 縮小版 ');
    expect(toArrangementMembers(draft)).toEqual([
      { id: 1, role: 'main' },
      { id: 2, role: 'variant', label: '縮小版' },
      { id: 3, role: 'excluded' }
    ]);
  });

  it('できあがる作品を 1 行で言う', () => {
    const draft = initialArrangement(work);
    expect(arrangementResult(draft, work)).toBe(
      '本体 12 ページ ＋ バリアント「整理済み」 ・ 取り込まない 12 枚'
    );
    expect(arrangementResult(withRole(draft, work, 3, 'page'), work)).toBe(
      '本体 24 ページ ＋ バリアント「整理済み」'
    );
  });
});
