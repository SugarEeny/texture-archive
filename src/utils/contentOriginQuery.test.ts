import { describe, it, expect } from 'vitest';
import { withOriginContext } from './contentOriginQuery';

describe('withOriginContext', () => {
  const listWithView = { pathname: '/contents', search: '?view=view-1&ct=manga' };

  it('ビュー閲覧中の一覧から作品ページへ行くときは view を引き継ぐ', () => {
    expect(withOriginContext('/contents/12', listWithView)).toBe('/contents/12?view=view-1');
  });

  it('入口の文脈が無い一覧からはそのまま', () => {
    expect(withOriginContext('/contents/12', { pathname: '/contents', search: '?ct=manga' })).toBe(
      '/contents/12'
    );
  });

  // 詳細ページの関連作品などから辿った先は「その入口で見ていた作品」ではない
  it('一覧以外を見ているときは引き継がない', () => {
    expect(
      withOriginContext('/contents/34', { pathname: '/contents/12', search: '?view=view-1' })
    ).toBe('/contents/34');
  });

  it('マイリストの行から開いた一覧からはリストのマーカーごと引き継ぐ', () => {
    expect(
      withOriginContext('/contents/12', { pathname: '/contents', search: '?list=3&from=list' })
    ).toBe('/contents/12?list=3&from=list');
  });

  // 絞り込みドロワーの「マイリスト」は行から開いたときと同じ `?list=` を書く。
  // 現在地は「すべての作品」側なので、詳細ページへ持ち出さない
  it('一覧でリスト絞り込みをかけただけなら引き継がない', () => {
    expect(withOriginContext('/contents/12', { pathname: '/contents', search: '?list=3' })).toBe(
      '/contents/12'
    );
  });

  it('view とリストのマーカーが両方あれば view を優先する', () => {
    expect(
      withOriginContext('/contents/12', {
        pathname: '/contents',
        search: '?view=view-1&list=3&from=list'
      })
    ).toBe('/contents/12?view=view-1');
  });

  it('ビューアーや既にクエリを持つ URL は対象外', () => {
    expect(withOriginContext('/contents/12/view', listWithView)).toBe('/contents/12/view');
    expect(withOriginContext('/contents/12/view?page=7', listWithView)).toBe(
      '/contents/12/view?page=7'
    );
  });
});
