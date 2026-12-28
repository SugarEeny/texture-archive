import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AudioTrackBookmarkToggle } from './AudioTrackBookmarkToggle';

describe('AudioTrackBookmarkToggle', () => {
  it('labeled: 未済は「ブックマーク」、aria-pressed=false', () => {
    render(
      <AudioTrackBookmarkToggle variant='labeled' pressed={false} busy={false} onToggle={vi.fn()} />
    );
    const btn = screen.getByRole('button', { name: 'ブックマーク' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
  });

  it('labeled: 済は「ブックマーク済み」、aria-pressed=true', () => {
    render(<AudioTrackBookmarkToggle variant='labeled' pressed busy={false} onToggle={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'ブックマーク済み' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('icon: 文字を出さず aria-label と title が「この曲をブックマーク」、44px', () => {
    render(
      <AudioTrackBookmarkToggle variant='icon' pressed={false} busy={false} onToggle={vi.fn()} />
    );
    const btn = screen.getByRole('button', { name: 'この曲をブックマーク' });
    expect(btn).toHaveAttribute('title', 'この曲をブックマーク');
    expect(btn).toHaveTextContent('');
    expect(btn).toHaveClass('size-11');
  });

  it('押すと onToggle が呼ばれ、busy の間は disabled', () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <AudioTrackBookmarkToggle variant='icon' pressed={false} busy={false} onToggle={onToggle} />
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<AudioTrackBookmarkToggle variant='icon' pressed={false} busy onToggle={onToggle} />);
    expect(screen.getByRole('button')).toBeDisabled();
  });
  // 背景にジャケットのぼかしを敷くので、地を不透明にし枠を濃くして背景から浮かせる（承認済みデザイン 案 1）
  it.each(['labeled', 'icon'] as const)('%s: 未済は不透明な card の地 + 濃い枠', (variant) => {
    render(
      <AudioTrackBookmarkToggle variant={variant} pressed={false} busy={false} onToggle={vi.fn()} />
    );
    const btn = screen.getByRole('button');
    expect(btn).toHaveClass('bg-card', 'dark:bg-card', 'border-muted-foreground');
    expect(btn).not.toHaveClass('bg-primary-soft');
  });

  // 明るい背景では primary-soft が地とほぼ同じ明るさになるので、済でも枠を残して形を保つ
  it.each(['labeled', 'icon'] as const)(
    '%s: 済は primary-soft + primary の文字 + 塗りのアイコン、枠は残す',
    (variant) => {
      render(
        <AudioTrackBookmarkToggle variant={variant} pressed busy={false} onToggle={vi.fn()} />
      );
      const btn = screen.getByRole('button');
      expect(btn).toHaveClass(
        'bg-primary-soft',
        'dark:bg-primary-soft',
        'text-primary',
        'border-muted-foreground'
      );
      expect(btn).not.toHaveClass('bg-card');
      expect(btn.querySelector('svg')).toHaveClass('fill-current');
    }
  );
});
