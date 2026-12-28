import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerPsdPlaceholder } from './ViewerPsdPlaceholder';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';

describe('ViewerPsdPlaceholder', () => {
  it('ファイル名と meta を表示する', () => {
    render(
      <ViewerPsdPlaceholder
        fileName='LingSha.psd'
        meta='4530 × 3017 · 115.0 MB'
        onReveal={vi.fn()}
      />
    );
    expect(screen.getByText('LingSha.psd')).toBeInTheDocument();
    expect(screen.getByText('4530 × 3017 · 115.0 MB')).toBeInTheDocument();
    expect(screen.getByText('PSD')).toBeInTheDocument();
  });

  it('fileName が無ければ既定のラベルを出す', () => {
    render(<ViewerPsdPlaceholder fileName={null} meta={null} onReveal={vi.fn()} />);
    expect(screen.getByText('PSD ファイル')).toBeInTheDocument();
  });

  it('meta が無ければ何も出さない（幅高さ・サイズ不明）', () => {
    render(<ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={vi.fn()} />);
    expect(screen.queryByText(/×/)).toBeNull();
  });

  it('ボタンを押すと onReveal が呼ばれる', () => {
    const onReveal = vi.fn();
    render(<ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={onReveal} />);
    fireEvent.click(screen.getByRole('button', { name: /この PSD を表示する/ }));
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it('ボタンだけが操作部品（VIEWER_INTERACTIVE_ATTR）で、枠自体は付かない', () => {
    const { container } = render(
      <ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={vi.fn()} />
    );
    const interactiveEls = container.querySelectorAll(`[${VIEWER_INTERACTIVE_ATTR}]`);
    expect(interactiveEls).toHaveLength(1);
    expect(interactiveEls[0].tagName).toBe('BUTTON');
  });

  it('ボタンのクリックが親へ伝わらない（stopPropagation）', () => {
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={vi.fn()} />
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: /この PSD を表示する/ }));
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('ボタンのダブルクリックが親へ伝わらない（stopPropagation）', () => {
    const onParentDoubleClick = vi.fn();
    render(
      <div onDoubleClick={onParentDoubleClick}>
        <ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={vi.fn()} />
      </div>
    );
    fireEvent.doubleClick(screen.getByRole('button', { name: /この PSD を表示する/ }));
    expect(onParentDoubleClick).not.toHaveBeenCalled();
  });

  it('style に寸法があれば既定サイズを使わない', () => {
    const { container } = render(
      <ViewerPsdPlaceholder
        fileName='a.psd'
        meta={null}
        onReveal={vi.fn()}
        style={{ width: 100, height: 80 }}
      />
    );
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.width).toBe('100px');
    expect(box.style.height).toBe('80px');
  });

  // 大きな psd では画像いっぱいの点線が画面を囲んでうるさい（ユーザー判断で枠を描かない）。
  // 箱は寸法を保つレイアウト用で、見た目は中身だけが中央に浮く
  it('枠を描かず、PSD バッジは中身と一緒に中央に置く', () => {
    const { container } = render(
      <ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={vi.fn()} />
    );
    const box = container.firstElementChild as HTMLElement;
    expect(box.className).not.toMatch(/\bborder\b|border-dashed/);
    expect(screen.getByText('PSD').className).not.toMatch(/\babsolute\b/);
  });

  it('寸法が不明なら既定の箱（360×240）にする', () => {
    const { container } = render(
      <ViewerPsdPlaceholder fileName='a.psd' meta={null} onReveal={vi.fn()} />
    );
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.width).toBe('360px');
    expect(box.style.height).toBe('240px');
  });
});
