import { describe, it, expect } from 'vitest';
import { buildListSearch, isListOrigin, activeListId } from './contentListQuery';

const params = (search: string) => new URLSearchParams(search);

describe('contentListQuery', () => {
  it('buildListSearch はリスト id とマーカーを並べる', () => {
    expect(activeListId(params(buildListSearch(3)))).toBe(3);
    expect(isListOrigin(params(buildListSearch(3)))).toBe(true);
  });

  // 一覧の絞り込みドロワーが付ける `?list=` と、サイドバーのリスト行から開いた
  // 状態は URL 上で同じ形になるため、マーカーの有無だけが区別の手がかりになる
  it('マーカーの無い `?list=` は絞り込みとみなす', () => {
    expect(isListOrigin(params('?list=3'))).toBe(false);
    expect(activeListId(params('?list=3'))).toBeNull();
  });

  it('マーカーだけあってリストが外れていれば現在地ではない', () => {
    expect(isListOrigin(params('?from=list'))).toBe(false);
    expect(activeListId(params('?from=list'))).toBeNull();
  });

  // リスト行から開いたあと一覧で絞り込みを足しても、マイリストにいる文脈は保つ
  it('他の絞り込みが増えてもマーカーが残っていれば現在地のまま', () => {
    expect(isListOrigin(params('?list=3&from=list&ct=manga'))).toBe(true);
    expect(activeListId(params('?list=3&from=list&ct=manga'))).toBe(3);
  });

  it('list が数値でなければ現在地ではない', () => {
    expect(activeListId(params('?list=0&from=list'))).toBeNull();
    expect(activeListId(params('?list=abc&from=list'))).toBeNull();
  });
});
