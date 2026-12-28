import { describe, it, expect } from 'vitest';
import { getHeaderLayoutClass, shouldShowHeaderLocation } from './headerLayout';

describe('getHeaderLayoutClass', () => {
  it('通常ページ（ヘッダー表示中）は relative でフローに含まれる', () => {
    const cls = getHeaderLayoutClass({ isViewerView: false, showHeader: true });
    expect(cls).toContain('relative');
    expect(cls).not.toContain('absolute');
    expect(cls).toContain('opacity-100');
  });

  // ダッシュボードも通常ページと同じ扱いになったため、非ビューアーで showHeader が
  // 落ちる経路は現状ないが、純関数の契約としてレイアウトシフトしないことを保証しておく
  it('通常ページで非表示にしても relative のまま（レイアウトシフト防止）', () => {
    const cls = getHeaderLayoutClass({ isViewerView: false, showHeader: false });
    expect(cls).toContain('relative');
    expect(cls).not.toContain('absolute');
    expect(cls).toContain('opacity-0');
    expect(cls).toContain('pointer-events-none');
  });

  // 回帰防止: opacity-0 だけだとヘッダーの高さが残り、透明な帯越しに
  // ルートの bg-background（ライトテーマではほぼ白）が見えてしまう
  it('ビューアーは absolute でフローから外し、高さを占有しない', () => {
    const cls = getHeaderLayoutClass({ isViewerView: true, showHeader: false });
    expect(cls).toContain('absolute');
    expect(cls).not.toContain('relative');
    expect(cls).toContain('opacity-0');
    expect(cls).toContain('pointer-events-none');
  });
});

describe('shouldShowHeaderLocation', () => {
  it('SP（narrow）で /contents の一覧以外なら true', () => {
    expect(shouldShowHeaderLocation({ isNarrowMode: true, isContentsListView: false })).toBe(true);
  });
  it('/contents の一覧では false（検索欄を出す）', () => {
    expect(shouldShowHeaderLocation({ isNarrowMode: true, isContentsListView: true })).toBe(false);
  });
  it('PC（wide）は常に false', () => {
    expect(shouldShowHeaderLocation({ isNarrowMode: false, isContentsListView: false })).toBe(
      false
    );
  });
});
