import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PillButton } from './PillButton';

describe('PillButton', () => {
  it('選択中は aria-pressed=true で、面は primary-soft・文字は primary', () => {
    render(
      <PillButton selected onClick={() => {}}>
        漫画
      </PillButton>
    );
    const btn = screen.getByRole('button', { name: '漫画' });
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn.className).toContain('bg-primary-soft');
    expect(btn.className).toContain('text-primary');
    expect(btn.className).not.toMatch(/(^|\s)bg-primary(\s|$)/);
  });

  it('未選択は aria-pressed=false で muted の面、押すと onClick が呼ばれる', () => {
    const onClick = vi.fn();
    render(
      <PillButton selected={false} onClick={onClick}>
        漫画
      </PillButton>
    );
    const btn = screen.getByRole('button', { name: '漫画' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn.className).toContain('bg-muted');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('無効は disabled で押しても呼ばれない', () => {
    const onClick = vi.fn();
    render(
      <PillButton selected={false} disabled onClick={onClick}>
        DLsite
      </PillButton>
    );
    const btn = screen.getByRole('button', { name: 'DLsite' });
    expect(btn).toBeDisabled();
    expect(btn.className).toContain('opacity-45');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('size=sm は小さい高さになる', () => {
    render(
      <PillButton selected={false} size='sm' onClick={() => {}}>
        購入
      </PillButton>
    );
    expect(screen.getByRole('button', { name: '購入' }).className).toContain('h-6');
  });
});
