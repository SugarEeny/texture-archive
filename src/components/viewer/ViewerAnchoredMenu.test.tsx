import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAnchoredMenu } from './ViewerAnchoredMenu';

describe('ViewerAnchoredMenu', () => {
  it('open=false ではトリガーだけを描き、メニューもバックドロップも出さない', () => {
    render(
      <ViewerAnchoredMenu open={false} onDismiss={vi.fn()} trigger={<button>開く</button>}>
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    expect(screen.getByRole('button', { name: '開く' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '項目' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('vs-backdrop')).not.toBeInTheDocument();
  });

  it('open=true で children とバックドロップが出る', () => {
    render(
      <ViewerAnchoredMenu open onDismiss={vi.fn()} trigger={<button>開く</button>}>
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    expect(screen.getByRole('button', { name: '項目' })).toBeInTheDocument();
    expect(screen.getByTestId('vs-backdrop')).toBeInTheDocument();
  });

  it('バックドロップをクリックすると onDismiss が呼ばれる', async () => {
    const onDismiss = vi.fn();
    render(
      <ViewerAnchoredMenu open onDismiss={onDismiss} trigger={<button>開く</button>}>
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    await userEvent.click(screen.getByTestId('vs-backdrop'));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  // 開閉は呼び出し側の状態機械が駆動する。トリガーのクリックを横取りすると
  // 「押したのに開かない / 二重に開く」が起きるので、この部品は何もしない
  it('トリガーのクリックでは何もしない（制御側が開閉を駆動する）', async () => {
    const onDismiss = vi.fn();
    const onTrigger = vi.fn();
    render(
      <ViewerAnchoredMenu
        open={false}
        onDismiss={onDismiss}
        trigger={<button onClick={onTrigger}>開く</button>}
      >
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    await userEvent.click(screen.getByRole('button', { name: '開く' }));
    expect(onTrigger).toHaveBeenCalledOnce();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '項目' })).not.toBeInTheDocument();
  });

  // バックドロップは `fixed` だが、親パネルが translate で中央寄せされているため基準が
  // パネルになり画面全体を覆えない（実測 896x145）。外側は document の capture で捕まえる
  describe('外側の操作', () => {
    function renderWithOutside(open: boolean, onDismiss = vi.fn()) {
      const onOutsidePointerDown = vi.fn();
      const onOutsideWheel = vi.fn();
      const onItemPointerDown = vi.fn();
      render(
        <div>
          <div
            data-testid='outside'
            onPointerDown={onOutsidePointerDown}
            onWheel={onOutsideWheel}
          />
          <ViewerAnchoredMenu open={open} onDismiss={onDismiss} trigger={<button>開く</button>}>
            <button onPointerDown={onItemPointerDown}>項目</button>
          </ViewerAnchoredMenu>
        </div>
      );
      return { onDismiss, onOutsidePointerDown, onOutsideWheel, onItemPointerDown };
    }

    it('開いている間、外側の pointerdown で閉じ、外側へは伝えない（ページ送りやバー切替を起こさない）', () => {
      const r = renderWithOutside(true);
      fireEvent.pointerDown(screen.getByTestId('outside'));
      expect(r.onDismiss).toHaveBeenCalledOnce();
      expect(r.onOutsidePointerDown).not.toHaveBeenCalled();
    });

    it('開いている間、外側のホイールも伝えない（ページ送りを起こさない）', () => {
      const r = renderWithOutside(true);
      fireEvent.wheel(screen.getByTestId('outside'), { deltaY: 100 });
      expect(r.onOutsideWheel).not.toHaveBeenCalled();
      expect(r.onDismiss).not.toHaveBeenCalled();
    });

    it('メニューの中の pointerdown は素通しする', () => {
      const r = renderWithOutside(true);
      fireEvent.pointerDown(screen.getByRole('button', { name: '項目' }));
      expect(r.onItemPointerDown).toHaveBeenCalledOnce();
      expect(r.onDismiss).not.toHaveBeenCalled();
    });

    it('閉じている間は外側の操作に干渉しない', () => {
      const r = renderWithOutside(false);
      fireEvent.pointerDown(screen.getByTestId('outside'));
      fireEvent.wheel(screen.getByTestId('outside'), { deltaY: 100 });
      expect(r.onOutsidePointerDown).toHaveBeenCalledOnce();
      expect(r.onOutsideWheel).toHaveBeenCalledOnce();
      expect(r.onDismiss).not.toHaveBeenCalled();
    });
  });

  it('項目をクリックしても自分では閉じない（閉じるかは呼び出し側が決める）', async () => {
    const onDismiss = vi.fn();
    render(
      <ViewerAnchoredMenu open onDismiss={onDismiss} trigger={<button>開く</button>}>
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    await userEvent.click(screen.getByRole('button', { name: '項目' }));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('既定は上向き、placement=down で下向きに開く', () => {
    const { rerender } = render(
      <ViewerAnchoredMenu open onDismiss={vi.fn()} trigger={<button>開く</button>}>
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    const panel = () => screen.getByRole('button', { name: '項目' }).parentElement as HTMLElement;
    expect(panel().className).toContain('bottom-full');

    rerender(
      <ViewerAnchoredMenu open onDismiss={vi.fn()} placement='down' trigger={<button>開く</button>}>
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    expect(panel().className).toContain('top-full');
  });

  it('contentClassName でパネルにクラスを足せる（横並びなどの用途）', () => {
    render(
      <ViewerAnchoredMenu
        open
        onDismiss={vi.fn()}
        trigger={<button>開く</button>}
        contentClassName='flex-row'
      >
        <button>項目</button>
      </ViewerAnchoredMenu>
    );
    const panel = screen.getByRole('button', { name: '項目' }).parentElement as HTMLElement;
    expect(panel.className).toContain('flex-row');
  });

  describe('配置の基準と横位置', () => {
    const wrapper = () => screen.getByRole('button', { name: '開く' }).parentElement as HTMLElement;
    const panel = () => screen.getByRole('button', { name: '項目' }).parentElement as HTMLElement;

    it('既定はトリガー基準（ラッパが relative）で右端を揃える', () => {
      render(
        <ViewerAnchoredMenu open onDismiss={vi.fn()} trigger={<button>開く</button>}>
          <button>項目</button>
        </ViewerAnchoredMenu>
      );
      expect(wrapper()).toHaveClass('relative');
      expect(panel()).toHaveClass('right-0');
      expect(panel()).not.toHaveClass('left-0');
    });

    // トリガーがパネル下段にあると、真上に出したパネルがそのパネル自身の行を隠す。
    // ラッパに relative を付けず、最寄りの containing block（ビューアーではパネル面）を基準にする
    it('anchor=container ではラッパに relative を付けない', () => {
      render(
        <ViewerAnchoredMenu
          open
          onDismiss={vi.fn()}
          anchor='container'
          trigger={<button>開く</button>}
        >
          <button>項目</button>
        </ViewerAnchoredMenu>
      );
      expect(wrapper()).not.toHaveClass('relative');
      expect(panel()).toHaveClass('absolute');
    });

    it('align=start で左端を揃える', () => {
      render(
        <ViewerAnchoredMenu open onDismiss={vi.fn()} align='start' trigger={<button>開く</button>}>
          <button>項目</button>
        </ViewerAnchoredMenu>
      );
      expect(panel()).toHaveClass('left-0');
      expect(panel()).not.toHaveClass('right-0');
    });
  });
});
