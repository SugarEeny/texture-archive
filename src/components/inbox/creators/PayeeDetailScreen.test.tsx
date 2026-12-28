import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PayeeDetailScreen } from './PayeeDetailScreen';

describe('PayeeDetailScreen', () => {
  it('region「支払先の詳細」に、上部バーの「一覧」と支払先名・本文を出す', () => {
    render(
      <PayeeDetailScreen title='サークルみかん' onBack={vi.fn()}>
        <p>本文</p>
      </PayeeDetailScreen>
    );
    const region = screen.getByRole('region', { name: '支払先の詳細' });
    expect(region).toHaveClass('absolute', 'inset-0');
    expect(screen.getByText('サークルみかん')).toBeInTheDocument();
    expect(screen.getByText('本文')).toBeInTheDocument();
  });

  it('「一覧へ戻る」で onBack', async () => {
    const onBack = vi.fn();
    render(
      <PayeeDetailScreen title='x' onBack={onBack}>
        <p>本文</p>
      </PayeeDetailScreen>
    );
    await userEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('Esc でも戻る。ただし詳細の外（ダイアログ等）にフォーカスがあるときは戻らない', async () => {
    const onBack = vi.fn();
    render(
      <>
        <button type='button'>外</button>
        <PayeeDetailScreen title='x' onBack={onBack}>
          <p>本文</p>
        </PayeeDetailScreen>
      </>
    );
    await userEvent.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(1);
    screen.getByRole('button', { name: '外' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('本文はスクロール領域で、safe area のガターを持つ', () => {
    render(
      <PayeeDetailScreen title='x' onBack={vi.fn()}>
        <p>本文</p>
      </PayeeDetailScreen>
    );
    const body = screen.getByText('本文').parentElement as HTMLElement;
    expect(body).toHaveClass('overflow-y-auto');
    expect(body.className).toContain('env(safe-area-inset-left)');
  });

  it('ariaLabel で region の名前を差し替えられる', () => {
    render(
      <PayeeDetailScreen title='x' onBack={vi.fn()} ariaLabel='クリエイターの詳細'>
        <p>本文</p>
      </PayeeDetailScreen>
    );
    expect(screen.getByRole('region', { name: 'クリエイターの詳細' })).toBeInTheDocument();
  });
});
