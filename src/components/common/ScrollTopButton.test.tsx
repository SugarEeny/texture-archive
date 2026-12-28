import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ScrollTopButton } from './ScrollTopButton';

describe('ScrollTopButton', () => {
  it('visible=true のとき操作可能で見えている', () => {
    render(<ScrollTopButton visible onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: '先頭に戻る' });
    expect(button).toBeInTheDocument();
    expect(button.className).toContain('opacity-100');
  });

  it('visible=false のとき透明かつクリックを受け付けない', () => {
    render(<ScrollTopButton visible={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: '先頭に戻る' });
    expect(button.className).toContain('opacity-0');
    expect(button.className).toContain('pointer-events-none');
  });

  it('クリックで onClick が呼ばれる', async () => {
    const onClick = vi.fn();
    render(<ScrollTopButton visible onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: '先頭に戻る' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  // ボトムタブバー（fixed）より下の z-index に居るため、バーの高さ分だけ持ち上げないと裏に隠れる
  it('ボトムタブバーの高さ分だけ底上げされる', () => {
    render(<ScrollTopButton visible onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: '先頭に戻る' }).className).toContain(
      'var(--ta-bottom-nav-h,0px)'
    );
  });

  it('className を追加で受け取れる', () => {
    render(<ScrollTopButton visible onClick={vi.fn()} className='bottom-20' />);
    expect(screen.getByRole('button', { name: '先頭に戻る' }).className).toContain('bottom-20');
  });
});
