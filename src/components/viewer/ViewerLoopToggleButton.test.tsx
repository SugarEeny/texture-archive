import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLoopToggleButton } from './ViewerLoopToggleButton';

describe('ViewerLoopToggleButton', () => {
  it('off: 面が付くクラスを持たず aria-label は「A 点を打つ」', () => {
    render(<ViewerLoopToggleButton phase='off' onClick={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'A 点を打つ' });
    expect(btn).not.toHaveClass('bg-primary-soft');
    expect(btn).not.toHaveClass('border-warning');
  });

  it('armed: text-warning + border-warning・aria-label は「B 点を打つ」', () => {
    render(<ViewerLoopToggleButton phase='armed' onClick={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'B 点を打つ' });
    expect(btn).toHaveClass('text-warning');
    expect(btn).toHaveClass('border-warning');
    expect(btn).toHaveClass('border');
  });

  it('looping: bg-primary-soft + text-primary・aria-label は「ループを解除」・Repeat アイコン表示', () => {
    const { container } = render(<ViewerLoopToggleButton phase='looping' onClick={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'ループを解除' });
    expect(btn).toHaveClass('bg-primary-soft');
    expect(btn).toHaveClass('text-primary');
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('ラベルは常に A-B', () => {
    render(<ViewerLoopToggleButton phase='armed' onClick={vi.fn()} />);
    expect(screen.getByText('A-B')).toBeInTheDocument();
  });

  it('off/armed では Repeat アイコンを描画しない', () => {
    const { container: offContainer } = render(
      <ViewerLoopToggleButton phase='off' onClick={vi.fn()} />
    );
    expect(offContainer.querySelector('svg')).not.toBeInTheDocument();
    const { container: armedContainer } = render(
      <ViewerLoopToggleButton phase='armed' onClick={vi.fn()} />
    );
    expect(armedContainer.querySelector('svg')).not.toBeInTheDocument();
  });

  it('クリックで onClick が呼ばれる', () => {
    const onClick = vi.fn();
    render(<ViewerLoopToggleButton phase='off' onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('tone=surface の off は text-foreground + hover:bg-accent', () => {
    render(<ViewerLoopToggleButton phase='off' onClick={vi.fn()} tone='surface' />);
    const btn = screen.getByRole('button', { name: 'A 点を打つ' });
    expect(btn).toHaveClass('text-foreground');
    expect(btn).toHaveClass('hover:bg-accent');
  });

  it('className を渡すと合成される', () => {
    render(<ViewerLoopToggleButton phase='off' onClick={vi.fn()} className='shrink-0' />);
    expect(screen.getByRole('button')).toHaveClass('shrink-0');
  });

  describe('compact（動画スマホ横画面）', () => {
    it('「A-B」文字を出さずアイコンのみになる', () => {
      const { container } = render(
        <ViewerLoopToggleButton phase='off' onClick={vi.fn()} compact />
      );
      expect(screen.queryByText('A-B')).not.toBeInTheDocument();
      expect(container.querySelector('svg')).toBeInTheDocument();
    });

    it('off/armed/looping のいずれでもアイコンが出る（文字が無い代わりに色/aria-label で状態を示す）', () => {
      const { container: offC } = render(
        <ViewerLoopToggleButton phase='off' onClick={vi.fn()} compact />
      );
      expect(offC.querySelector('svg')).toBeInTheDocument();
      const { container: armedC } = render(
        <ViewerLoopToggleButton phase='armed' onClick={vi.fn()} compact />
      );
      expect(armedC.querySelector('svg')).toBeInTheDocument();
      const { container: loopingC } = render(
        <ViewerLoopToggleButton phase='looping' onClick={vi.fn()} compact />
      );
      expect(loopingC.querySelector('svg')).toBeInTheDocument();
    });

    it('looping では compact でも bg-primary-soft + text-primary が付く', () => {
      render(<ViewerLoopToggleButton phase='looping' onClick={vi.fn()} compact />);
      const btn = screen.getByRole('button', { name: 'ループを解除' });
      expect(btn).toHaveClass('bg-primary-soft');
      expect(btn).toHaveClass('text-primary');
    });

    it('クリックで onClick が呼ばれる', () => {
      const onClick = vi.fn();
      render(<ViewerLoopToggleButton phase='off' onClick={onClick} compact />);
      fireEvent.click(screen.getByRole('button'));
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });
});
