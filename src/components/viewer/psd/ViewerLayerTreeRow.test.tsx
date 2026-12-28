import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLayerTreeRow } from './ViewerLayerTreeRow';
import type { PsdLayerNodeDto } from '../../../types/psdLayers';

const THUMB = { contentId: 1, page: 5, stamp: 'stampA', columns: 4 };

const GROUP_NODE: PsdLayerNodeDto = {
  id: 1,
  name: '表情',
  kind: 'group',
  visible: true,
  renderable: true,
  clipped: false,
  thumb: 0,
  children: []
};

const LEAF_NODE: PsdLayerNodeDto = {
  id: 2,
  name: '笑顔',
  kind: 'layer',
  visible: true,
  renderable: true,
  clipped: false,
  thumb: 1
};

const BASE = {
  depth: 0,
  isOpen: true,
  onToggleOpen: vi.fn(),
  visible: true,
  pending: false,
  onToggleVisible: vi.fn(),
  showDivider: false,
  thumb: THUMB
};

describe('ViewerLayerTreeRow', () => {
  it('グループ行は開閉シェブロンと空の枠（サムネではない）を出す', () => {
    render(<ViewerLayerTreeRow {...BASE} node={GROUP_NODE} />);
    expect(screen.getByRole('button', { name: '表情 を閉じる' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull(); // ViewerLayerThumb は role='img' だが出ない
  });

  it('開いているグループは ChevronDown、閉じていれば ChevronRight を出す（aria-expanded で判別）', () => {
    const { rerender } = render(<ViewerLayerTreeRow {...BASE} node={GROUP_NODE} isOpen />);
    expect(screen.getByRole('button', { name: '表情 を閉じる' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    rerender(<ViewerLayerTreeRow {...BASE} node={GROUP_NODE} isOpen={false} />);
    expect(screen.getByRole('button', { name: '表情 を開く' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('クリックで onToggleOpen(id) が呼ばれる', () => {
    const onToggleOpen = vi.fn();
    render(<ViewerLayerTreeRow {...BASE} node={GROUP_NODE} onToggleOpen={onToggleOpen} />);
    fireEvent.click(screen.getByRole('button', { name: '表情 を閉じる' }));
    expect(onToggleOpen).toHaveBeenCalledWith(1);
  });

  it('レイヤー行は開閉シェブロンを出さず、ViewerLayerThumb（role=img）を出す', () => {
    render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} />);
    expect(screen.queryByRole('button', { name: /を開く|を閉じる/ })).toBeNull();
    expect(screen.getByRole('img', { name: '笑顔' })).toBeInTheDocument();
  });

  it('depth に応じて paddingLeft = 16 + depth*24 を付ける', () => {
    const { container, rerender } = render(
      <ViewerLayerTreeRow {...BASE} node={LEAF_NODE} depth={0} />
    );
    const row0 = container.querySelector('.h-9') as HTMLElement;
    expect(row0.style.paddingLeft).toBe('16px');

    rerender(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} depth={1} />);
    const row1 = container.querySelector('.h-9') as HTMLElement;
    expect(row1.style.paddingLeft).toBe('40px');

    rerender(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} depth={2} />);
    const row2 = container.querySelector('.h-9') as HTMLElement;
    expect(row2.style.paddingLeft).toBe('64px');
  });

  it('visible=true は Eye アイコン・aria-pressed=true・通常色の名前', () => {
    render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} visible />);
    const eyeBtn = screen.getByRole('button', { name: '笑顔 の表示を切り替える' });
    expect(eyeBtn).toHaveAttribute('aria-pressed', 'true');
    const name = screen.getByText('笑顔');
    expect(name.className).not.toContain('text-white/50');
  });

  it('visible=false は EyeOff アイコン・aria-pressed=false・muted な名前', () => {
    render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} visible={false} />);
    const eyeBtn = screen.getByRole('button', { name: '笑顔 の表示を切り替える' });
    expect(eyeBtn).toHaveAttribute('aria-pressed', 'false');
    const name = screen.getByText('笑顔');
    expect(name.className).toContain('text-white/50');
  });

  it('renderable:false（disabled）は目のボタンが disabled で押せない', () => {
    const onToggleVisible = vi.fn();
    const disabledNode: PsdLayerNodeDto = { ...LEAF_NODE, renderable: false };
    render(<ViewerLayerTreeRow {...BASE} node={disabledNode} onToggleVisible={onToggleVisible} />);
    const eyeBtn = screen.getByRole('button', { name: '笑顔 の表示を切り替える' });
    expect(eyeBtn).toBeDisabled();
    expect(eyeBtn).toHaveClass('opacity-45');
    fireEvent.click(eyeBtn);
    expect(onToggleVisible).not.toHaveBeenCalled();
  });

  it('目のクリックで onToggleVisible(id) が呼ばれる', () => {
    const onToggleVisible = vi.fn();
    render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} onToggleVisible={onToggleVisible} />);
    fireEvent.click(screen.getByRole('button', { name: '笑顔 の表示を切り替える' }));
    expect(onToggleVisible).toHaveBeenCalledWith(2);
  });

  it('pending 中は小さな読み込み中の表示を出す', () => {
    const { container } = render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} pending />);
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeTruthy();
  });

  it('showDivider=true のとき区切り線を出す', () => {
    const { container } = render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} showDivider />);
    expect(container.querySelector('.border-t')).toBeTruthy();
  });

  it('showDivider=false のとき区切り線を出さない', () => {
    const { container } = render(
      <ViewerLayerTreeRow {...BASE} node={LEAF_NODE} showDivider={false} />
    );
    expect(container.querySelector('.border-t')).toBeNull();
  });

  it('content-visibility:auto の最適化クラスを持つ', () => {
    const { container } = render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} />);
    expect(container.firstChild).toHaveClass('[content-visibility:auto]');
  });

  describe('size="sm"（SP の ViewerLayerSheet 用）', () => {
    it('行高は38px、目のアイコンは17pxになる（既定 size="md" は変えない）', () => {
      const { container, rerender } = render(
        <ViewerLayerTreeRow {...BASE} node={LEAF_NODE} size='sm' />
      );
      expect(container.querySelector('.h-\\[38px\\]')).toBeTruthy();
      const eyeBtn = screen.getByRole('button', { name: '笑顔 の表示を切り替える' });
      expect(eyeBtn).toHaveClass('size-[17px]');

      rerender(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} />); // size 省略 = 'md'
      expect(container.querySelector('.h-9')).toBeTruthy();
      expect(screen.getByRole('button', { name: '笑顔 の表示を切り替える' })).toHaveClass('size-4');
    });

    it('子の左端は42px（16 + depth*26）になる', () => {
      const { container, rerender } = render(
        <ViewerLayerTreeRow {...BASE} node={LEAF_NODE} size='sm' depth={0} />
      );
      const row0 = container.querySelector('.h-\\[38px\\]') as HTMLElement;
      expect(row0.style.paddingLeft).toBe('16px');

      rerender(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} size='sm' depth={1} />);
      const row1 = container.querySelector('.h-\\[38px\\]') as HTMLElement;
      expect(row1.style.paddingLeft).toBe('42px');
    });

    it('文字は14px、サムネは22pxで渡す', () => {
      render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} size='sm' />);
      expect(screen.getByText('笑顔')).toHaveClass('text-[14px]');
      const img = screen.getByRole('img', { name: '笑顔' });
      expect(img.style.width).toBe('22px');
      expect(img.style.height).toBe('22px');
    });

    it('グループの空の枠も22pxになる', () => {
      const { container } = render(<ViewerLayerTreeRow {...BASE} node={GROUP_NODE} size='sm' />);
      const frame = container.querySelector('div.rounded-sm.shrink-0') as HTMLElement;
      expect(frame.style.width).toBe('22px');
      expect(frame.style.height).toBe('22px');
    });

    it('content-visibility の contain-intrinsic-size も 38px 側に切り替わる', () => {
      const { container } = render(<ViewerLayerTreeRow {...BASE} node={LEAF_NODE} size='sm' />);
      expect(container.firstChild).toHaveClass('[contain-intrinsic-size:auto_38px]');
    });
  });
});
