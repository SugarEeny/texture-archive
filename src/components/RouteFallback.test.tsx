/**
 * RouteFallback のテスト。
 * ビューアールートへの直リンク時だけ黒面になる（ライトテーマで全面が白くフラッシュしない）ことを検証する。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import RouteFallback from './RouteFallback';

const renderAt = (pathname: string) => {
  history.replaceState({}, '', pathname);
  const { container } = render(<RouteFallback />);
  return container.firstElementChild as HTMLElement;
};

afterEach(() => {
  history.replaceState({}, '', '/');
});

describe('RouteFallback', () => {
  it('ビューアールートでは黒背景で描画する', () => {
    const root = renderAt('/contents/1/view');
    expect(root).toHaveClass('bg-black');
    expect(root.className).not.toContain('text-muted-foreground');
  });

  it('通常ルートではテーマ既定の背景のまま（黒くしない）', () => {
    for (const path of ['/contents', '/contents/1', '/dashboard/default']) {
      const root = renderAt(path);
      expect(root.className).not.toContain('bg-black');
      expect(root).toHaveClass('text-muted-foreground');
    }
  });

  it('ロゴの読み込み表示を出す。黒い面では升目を白系にする', () => {
    const spinnerAt = (path: string) => renderAt(path).querySelector('[data-slot="brand-spinner"]');
    expect(spinnerAt('/contents')).toHaveAttribute('data-variant', 'full');
    expect(spinnerAt('/contents')).not.toHaveAttribute('data-on-art');
    expect(spinnerAt('/contents/1/view')).toHaveAttribute('data-on-art', 'true');
  });

  it('読み込み中の文言を表示する', () => {
    const root = renderAt('/contents/1/view');
    expect(root.textContent).toBe('読み込み中...');
  });
});
