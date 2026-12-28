import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LayerPill } from './LayerPill';

const BASE = {
  id: 1,
  label: '笑顔',
  visible: false,
  parentVisible: true,
  pending: false,
  disabled: false
};

describe('LayerPill', () => {
  it('ラベルを表示し aria-pressed を付ける', () => {
    render(<LayerPill {...BASE} visible onToggle={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '笑顔' });
    expect(btn).toHaveAttribute('aria-pressed', 'true');
  });

  it('ON（visible）は bg-primary-soft text-primary font-semibold', () => {
    render(<LayerPill {...BASE} visible onToggle={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '笑顔' });
    expect(btn).toHaveClass('bg-primary-soft', 'text-primary', 'font-semibold');
  });

  it('OFF（非 visible）は FLOATING_INSET（bg-black/[0.04] 相当）で bg-primary-soft は付かない', () => {
    render(<LayerPill {...BASE} visible={false} onToggle={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '笑顔' });
    expect(btn).not.toHaveClass('bg-primary-soft');
    expect(btn.className).toContain('bg-black/[0.04]');
  });

  it('親が非表示（parentVisible=false）なら淡色 opacity-50 を重ねる', () => {
    render(<LayerPill {...BASE} visible={false} parentVisible={false} onToggle={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '笑顔' });
    expect(btn).toHaveClass('opacity-50');
  });

  it('renderable:false（disabled）は無効表示で押せない', () => {
    const onToggle = vi.fn();
    render(<LayerPill {...BASE} disabled onToggle={onToggle} />);
    const btn = screen.getByRole('button', { name: '笑顔' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveClass('opacity-45');
    fireEvent.click(btn);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('disabled のときは parentVisible=false の opacity-50 を重ねない（opacity-45 だけ）', () => {
    render(<LayerPill {...BASE} disabled parentVisible={false} onToggle={vi.fn()} />);
    const btn = screen.getByRole('button', { name: '笑顔' });
    expect(btn).toHaveClass('opacity-45');
    expect(btn).not.toHaveClass('opacity-50');
  });

  it('pending 中はピル内に 11px の読み込み中の表示を出す', () => {
    const { container } = render(<LayerPill {...BASE} pending onToggle={vi.fn()} />);
    const spinner = container.querySelector<HTMLElement>('[data-slot="brand-spinner"]');
    expect(spinner?.style.width).toBe('11px');
  });

  it('pending でなければスピナーを出さない', () => {
    const { container } = render(<LayerPill {...BASE} pending={false} onToggle={vi.fn()} />);
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeNull();
  });

  it('クリックで onToggle(id) が呼ばれる', () => {
    const onToggle = vi.fn();
    render(<LayerPill {...BASE} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: '笑顔' }));
    expect(onToggle).toHaveBeenCalledWith(1);
  });
});
