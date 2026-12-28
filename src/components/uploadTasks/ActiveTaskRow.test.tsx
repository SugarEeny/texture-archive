import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ActiveTaskRow, type ActiveTaskActions } from './ActiveTaskRow';
import { createJob, type UploadJob } from '../../contexts/uploadQueueJobs';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';

function makeJob(over: Partial<UploadJob> = {}): UploadJob {
  return {
    ...createJob({
      contentId: 12,
      contentTitle: '夏の本',
      contentTypeId: 'manga',
      fileSlots: [
        {
          id: 's',
          type: 'main',
          label: '',
          contentTypeId: 'manga',
          files: [new File([new Uint8Array(2048)], 'a.cbz')]
        }
      ]
    }),
    ...over
  };
}

function actions(): ActiveTaskActions {
  return {
    onPause: vi.fn(),
    onResume: vi.fn(),
    onCancel: vi.fn(),
    onRetry: vi.fn(),
    onDismiss: vi.fn()
  };
}

function renderRow(job: UploadJob, a = actions(), opts: { showUser?: boolean } = {}) {
  render(
    <MemoryRouter>
      <ul>
        <ActiveTaskRow
          job={job}
          task={createMockUploadTask({ id: job.id, username: 'alice' })}
          showUser={opts.showUser ?? false}
          actions={a}
        />
      </ul>
    </MemoryRouter>
  );
  return a;
}

describe('ActiveTaskRow', () => {
  it('作品名は作品詳細へのリンク。種類 tag と 2 行目を出す', () => {
    renderRow(makeJob({ status: 'uploading', progress: 42 }));
    expect(screen.getByRole('link', { name: '夏の本' })).toHaveAttribute('href', '/contents/12');
    expect(screen.getByText('追加')).toBeInTheDocument();
    expect(screen.getByText(/^1 ファイル・2\.0 KB・開始 \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(screen.getByTestId('task-status-label')).toHaveTextContent('送信中 42%');
  });

  it('ユーザー名 tag は admin（showUser）のときだけ', () => {
    renderRow(makeJob(), actions(), { showUser: false });
    expect(screen.queryByText('alice')).not.toBeInTheDocument();
  });

  it('showUser なら tag を出す', () => {
    renderRow(makeJob(), actions(), { showUser: true });
    expect(screen.getByText('alice')).toBeInTheDocument();
  });

  it('送信中は 一時停止 / 取り消し。取り消しは job を渡す', async () => {
    const job = makeJob({ status: 'uploading' });
    const a = renderRow(job);
    await userEvent.click(screen.getByRole('button', { name: '一時停止' }));
    expect(a.onPause).toHaveBeenCalledWith(job.id);
    await userEvent.click(screen.getByRole('button', { name: '取り消し' }));
    expect(a.onCancel).toHaveBeenCalledWith(job);
  });

  it('一時停止中は 再開 / 取り消し', async () => {
    const job = makeJob({ status: 'paused' });
    const a = renderRow(job);
    await userEvent.click(screen.getByRole('button', { name: '再開' }));
    expect(a.onResume).toHaveBeenCalledWith(job.id);
    expect(screen.getByRole('button', { name: '取り消し' })).toBeInTheDocument();
  });

  it('失敗は 再試行 / 破棄 と失敗文言', async () => {
    const job = makeJob({ status: 'failed', error: '容量が足りません' });
    const a = renderRow(job);
    expect(screen.getByText('容量が足りません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(a.onRetry).toHaveBeenCalledWith(job.id);
    await userEvent.click(screen.getByRole('button', { name: '破棄' }));
    expect(a.onDismiss).toHaveBeenCalledWith(job.id);
  });

  it('仕上げ中は操作ボタンが無く、工程を出す', () => {
    renderRow(
      makeJob({
        status: 'finalizing',
        progress: 35,
        finalizeProgress: { step: 'hashing', done: 120, total: 340, slotOrdinal: 1, slotCount: 1 }
      })
    );
    expect(screen.queryByRole('button', { name: '取り消し' })).not.toBeInTheDocument();
    expect(screen.getByText('ハッシュを計算中 120/340')).toBeInTheDocument();
  });

  it('シェブロンでスロットの内訳を開閉する', async () => {
    renderRow(makeJob({ status: 'uploading' }));
    expect(screen.queryByText('本体')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '内訳を開く' }));
    expect(screen.getByText('本体')).toBeInTheDocument();
    expect(screen.getByText('a.cbz')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '内訳を閉じる' }));
    expect(screen.queryByText('a.cbz')).not.toBeInTheDocument();
  });

  it('content-visibility を使う（仮想化の代わり）', () => {
    renderRow(makeJob());
    expect(screen.getByRole('listitem').className).toContain('[content-visibility:auto]');
  });
});
