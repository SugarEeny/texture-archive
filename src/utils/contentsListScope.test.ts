import { describe, it, expect } from 'vitest';
import { resolveContentsListScope } from './contentsListScope';

describe('resolveContentsListScope', () => {
  it('/contents は通常の作品一覧', () => {
    expect(resolveContentsListScope('/contents')).toBe('contents');
  });

  it('/trash はゴミ箱', () => {
    expect(resolveContentsListScope('/trash')).toBe('trash');
  });

  // ヘッダーの検索欄・統合ドロワーを出すかの判定に使うため、一覧ページ以外は必ず null にする。
  // 作品詳細（/contents/1）が一覧扱いになるとヘッダーが誤って一覧の UI に変わる
  it('作品詳細・その他のパスは null', () => {
    expect(resolveContentsListScope('/contents/1')).toBeNull();
    expect(resolveContentsListScope('/trash/1')).toBeNull();
    expect(resolveContentsListScope('/series')).toBeNull();
    expect(resolveContentsListScope('/')).toBeNull();
  });

  it('末尾スラッシュは同一視する', () => {
    expect(resolveContentsListScope('/contents/')).toBe('contents');
    expect(resolveContentsListScope('/trash/')).toBe('trash');
  });
});
