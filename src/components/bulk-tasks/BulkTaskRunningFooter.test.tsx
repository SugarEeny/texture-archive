import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BulkTaskRunningFooter } from './BulkTaskRunningFooter';

describe('BulkTaskRunningFooter', () => {
  it('文言と件数、進捗バーの幅を出す', () => {
    render(
      <BulkTaskRunningFooter
        label='書き込んでいます'
        done={3}
        total={12}
        detail={null}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('書き込んでいます')).toBeInTheDocument();
    expect(screen.getByText('3 / 12')).toBeInTheDocument();
    expect(screen.getByTestId('bulk-task-running-footer-bar')).toHaveStyle({ width: '25%' });
  });

  it('detail があれば案内文の前に付く', () => {
    render(
      <BulkTaskRunningFooter
        label='書き込んでいます'
        done={1}
        total={2}
        detail='灰色のメモ'
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText(/^灰色のメモ ·/)).toBeInTheDocument();
  });

  it('detail が無ければ案内文だけ', () => {
    render(
      <BulkTaskRunningFooter
        label='書き込んでいます'
        done={1}
        total={2}
        detail={null}
        onCancel={vi.fn()}
      />
    );
    expect(
      screen.getByText(
        '進捗と中断はヘッダーのバックグラウンドタスクからもできます。この画面を離れても続きます。'
      )
    ).toBeInTheDocument();
  });

  it('「中断」を押すと onCancel が呼ばれる', async () => {
    const onCancel = vi.fn();
    render(
      <BulkTaskRunningFooter
        label='書き込んでいます'
        done={1}
        total={2}
        detail={null}
        onCancel={onCancel}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '中断' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('busy なら「中断」が disabled', () => {
    render(
      <BulkTaskRunningFooter
        label='書き込んでいます'
        done={1}
        total={2}
        detail={null}
        onCancel={vi.fn()}
        busy
      />
    );
    expect(screen.getByRole('button', { name: '中断' })).toBeDisabled();
  });

  it('total=0 でも落ちずバー幅は0%', () => {
    render(
      <BulkTaskRunningFooter
        label='書き込んでいます'
        done={0}
        total={0}
        detail={null}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('0 / 0')).toBeInTheDocument();
    expect(screen.getByTestId('bulk-task-running-footer-bar')).toHaveStyle({ width: '0%' });
  });
});
