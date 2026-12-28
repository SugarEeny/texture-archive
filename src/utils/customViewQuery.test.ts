import { describe, it, expect } from 'vitest';
import { pickViewQuery, buildViewSearch, isViewDirty } from './customViewQuery';
import { DEFAULT_CONTENTS_VIEW } from './contentsView';
import { createMockCustomView } from '../test-utils/mockCustomView';

describe('pickViewQuery', () => {
  it('絞り込みと並び替えだけを拾う（検索語・バナー・view 自身は含めない）', () => {
    const params = new URLSearchParams(
      'q=検索語&publisher=3&creator=5&view=view-1&ct=manga&sort=rating:desc'
    );
    expect(pickViewQuery(params)).toBe('ct=manga&sort=rating%3Adesc');
  });

  it('URL 上の並び順が違っても同じ文字列になる（差分判定を文字列比較に落とすため）', () => {
    const a = new URLSearchParams('sort=rating:desc&tag=1,2&ct=manga');
    const b = new URLSearchParams('ct=manga&sort=rating:desc&tag=1,2');
    expect(pickViewQuery(a)).toBe(pickViewQuery(b));
  });

  it('空文字の値は落とす（条件無しと同じ扱いにする）', () => {
    expect(pickViewQuery(new URLSearchParams('ct=&sort='))).toBe('');
  });
});

describe('buildViewSearch', () => {
  it('view=<id> と保存済みの条件を並べる', () => {
    const view = createMockCustomView({ id: 'v9', query: 'ct=manga&sort=rating:desc' });
    expect(buildViewSearch(view)).toBe('view=v9&ct=manga&sort=rating%3Adesc');
  });

  it('保存値に紛れ込んだ検索語・未知のキーは落とす', () => {
    const view = createMockCustomView({ id: 'v9', query: 'ct=manga&q=残らない&unknown=1' });
    expect(buildViewSearch(view)).toBe('view=v9&ct=manga');
  });

  it('条件を持たないビューは view だけになる', () => {
    expect(buildViewSearch(createMockCustomView({ id: 'v9', query: '' }))).toBe('view=v9');
  });
});

describe('isViewDirty', () => {
  const view = createMockCustomView({ query: 'ct=manga&sort=rating:desc' });

  it('保存値と一致していれば false（検索語やバナーが付いていても無視する）', () => {
    const params = new URLSearchParams('view=view-1&ct=manga&sort=rating:desc&q=検索語');
    expect(isViewDirty(view, params, DEFAULT_CONTENTS_VIEW)).toBe(false);
  });

  it('絞り込みが変わっていれば true', () => {
    const params = new URLSearchParams('view=view-1&ct=game&sort=rating:desc');
    expect(isViewDirty(view, params, DEFAULT_CONTENTS_VIEW)).toBe(true);
  });

  it('並び替えが外れていれば true', () => {
    const params = new URLSearchParams('view=view-1&ct=manga');
    expect(isViewDirty(view, params, DEFAULT_CONTENTS_VIEW)).toBe(true);
  });

  it('表示設定だけが変わっていても true', () => {
    const params = new URLSearchParams('view=view-1&ct=manga&sort=rating:desc');
    const changed = { ...DEFAULT_CONTENTS_VIEW, viewMode: 'tile' as const };
    expect(isViewDirty(view, params, changed)).toBe(true);
  });
});
