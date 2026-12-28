import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmAllBar } from './ConfirmAllBar';

const base = { total: 3, progress: null, canConfirmAll: true, onConfirmAll: vi.fn() };

describe('ConfirmAllBar', () => {
  it('待機中は「0 / n 件を確定」と「この支払先をすべて確定」', async () => {
    const onConfirmAll = vi.fn();
    render(<ConfirmAllBar {...base} onConfirmAll={onConfirmAll} />);
    expect(screen.getByText('0 / 3 件を確定')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'この支払先をすべて確定' }));
    expect(onConfirmAll).toHaveBeenCalledTimes(1);
  });

  it('実行中は進捗バーと「k / n 件を確定」で、ボタンは押せない', () => {
    render(<ConfirmAllBar {...base} progress={{ done: 1, total: 3 }} />);
    expect(screen.getByText('1 / 3 件を確定')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByRole('button', { name: 'この支払先をすべて確定' })).toBeDisabled();
  });

  it('プラン未選択などで確定できないときはボタンが無効', () => {
    render(<ConfirmAllBar {...base} canConfirmAll={false} />);
    expect(screen.getByRole('button', { name: 'この支払先をすべて確定' })).toBeDisabled();
  });

  it('クリエイター未対応（missingCreator）なら押せない理由を出す。プラン未選択だけなら出さない', () => {
    const { rerender } = render(<ConfirmAllBar {...base} canConfirmAll={false} missingCreator />);
    expect(screen.getByText('先にマスタのクリエイターを選ぶか作ってください。')).toHaveClass(
      'text-warning'
    );
    rerender(<ConfirmAllBar {...base} canConfirmAll={false} />);
    expect(
      screen.queryByText('先にマスタのクリエイターを選ぶか作ってください。')
    ).not.toBeInTheDocument();
  });

  it('確定できる案が無く実行中でもなければ何も出さない', () => {
    const { container } = render(<ConfirmAllBar {...base} total={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('SP の variant は下端に固定（sticky）、PC は流れの中', () => {
    const { rerender } = render(<ConfirmAllBar {...base} variant='fixed' />);
    expect(screen.getByTestId('confirm-all-bar')).toHaveClass('sticky', 'bottom-0');
    // 下端の safe area（ホームバー）に潜らない
    expect(screen.getByTestId('confirm-all-bar').className).toContain(
      'env(safe-area-inset-bottom)'
    );
    rerender(<ConfirmAllBar {...base} variant='inline' />);
    expect(screen.getByTestId('confirm-all-bar')).not.toHaveClass('sticky');
  });
});
