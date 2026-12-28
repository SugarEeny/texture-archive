import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { HistoryRow } from './HistoryRow';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

const local = (h: number, min: number) => new Date(2026, 10, 21, h, min).toISOString();

function setup(over: Partial<UploadTaskDto>, showUser = false) {
  const task = createMockUploadTask({
    title: '履歴の作品',
    startedAt: local(21, 14),
    finishedAt: local(21, 31),
    slots: [{ type: 'main', label: null, files: [{ name: 'a.cbz', size: 1024 }], omittedCount: 0 }],
    ...over
  });
  render(
    <MemoryRouter>
      <ul>
        <HistoryRow task={task} showUser={showUser} />
      </ul>
    </MemoryRouter>
  );
}

describe('HistoryRow', () => {
  it('作品名リンク・ファイル数・サイズ・開始 → 終了（所要）を出す', () => {
    setup({ status: 'completed', contentId: 10 });
    expect(screen.getByRole('link', { name: '履歴の作品' })).toHaveAttribute(
      'href',
      '/contents/10'
    );
    expect(
      screen.getByText('3 ファイル・1.0 KB・2026/11/21 21:14 → 21:31（17 分）')
    ).toBeInTheDocument();
  });

  it('結果: 完了は success、失敗は destructive、取り消しは muted', () => {
    setup({ status: 'completed' });
    expect(screen.getByTestId('history-result')).toHaveClass('text-success');
    expect(screen.getByTestId('history-result')).toHaveTextContent('完了');
  });

  it('失敗は destructive', () => {
    setup({ status: 'failed' });
    expect(screen.getByTestId('history-result')).toHaveClass('text-destructive');
  });

  it('取り消しは muted', () => {
    setup({ status: 'cancelled' });
    expect(screen.getByTestId('history-result')).toHaveClass('text-muted-foreground');
    expect(screen.getByTestId('history-result')).toHaveTextContent('取り消し');
  });

  it('展開すると失敗文言（destructive）とファイル内訳。閉じている間は出さない', async () => {
    setup({ status: 'failed', errorMessage: '容量が足りません' });
    expect(screen.queryByText('容量が足りません')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '内訳を開く' }));
    expect(screen.getByText('容量が足りません')).toHaveClass('text-destructive');
    expect(screen.getByText('a.cbz')).toBeInTheDocument();
  });

  it('完了でも文言があれば muted で出す（取り込み済みなど）', async () => {
    setup({ status: 'completed', errorMessage: '取り込み済みでした' });
    await userEvent.click(screen.getByRole('button', { name: '内訳を開く' }));
    expect(screen.getByText('取り込み済みでした')).toHaveClass('text-muted-foreground');
  });

  it('ユーザー名 tag は showUser のときだけ', () => {
    setup({ username: 'bob' }, true);
    expect(screen.getByText('bob')).toBeInTheDocument();
  });

  it('作品が無ければ作品名はリンクにしない', () => {
    setup({ contentId: null });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('履歴の作品')).toBeInTheDocument();
  });
});
