import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { UploadJob } from '../contexts/UploadQueueContext';

// useUploadQueue のモック
const mockJobs: UploadJob[] = [];
const mockRetryJob = vi.fn();
const mockDismissJob = vi.fn();
const mockAttachFilesToJob = vi.fn();
const mockPauseJob = vi.fn();
const mockResumeJob = vi.fn();
const mockCancelJob = vi.fn().mockResolvedValue(undefined);

vi.mock('../hooks/useUploadQueue', () => ({
  useUploadQueue: () => ({
    jobs: mockJobs,
    retryJob: mockRetryJob,
    dismissJob: mockDismissJob,
    attachFilesToJob: mockAttachFilesToJob,
    enqueueUpload: vi.fn(),
    pauseJob: mockPauseJob,
    resumeJob: mockResumeJob,
    cancelJob: mockCancelJob
  })
}));

import UploadQueueIcon from './UploadQueueIcon';

// ポップオーバーに「すべて見る」（Link）があるので Router の中で描く
function renderIcon() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path='/' element={<UploadQueueIcon />} />
        <Route path='/uploads' element={<p>アップロードタスクのページ</p>} />
      </Routes>
    </MemoryRouter>
  );
}

// テスト用ジョブファクトリ
function makeJob(overrides: Partial<UploadJob> = {}): UploadJob {
  return {
    id: 'job-1',
    contentId: 1,
    contentTitle: 'テストコンテンツ',
    fileSlots: [],
    contentTypeId: null,
    mode: 'create',
    status: 'pending',
    progress: 0,
    error: null,
    createdAt: new Date(),
    ...overrides
  };
}

describe('UploadQueueIcon', () => {
  beforeEach(() => {
    mockJobs.length = 0;
    vi.clearAllMocks();
  });

  // --- awaiting_resume ---

  it('awaiting_resume ジョブがある場合、警告のバッジが表示される', () => {
    mockJobs.push(makeJob({ status: 'awaiting_resume' }));
    renderIcon();
    const badge = screen.getByTestId('badge');
    expect(badge).toHaveAttribute('data-tone', 'warning');
  });

  it('failed が混在する場合は失敗のバッジが awaiting_resume より優先される', () => {
    mockJobs.push(makeJob({ id: 'j1', status: 'awaiting_resume' }));
    mockJobs.push(makeJob({ id: 'j2', status: 'failed', error: 'err' }));
    renderIcon();
    expect(screen.getByTestId('badge')).toHaveAttribute('data-tone', 'danger');
  });

  it('ポップオーバーで awaiting_resume ジョブに期待ファイル名が表示される', () => {
    mockJobs.push(
      makeJob({
        status: 'awaiting_resume',
        fileSlots: [
          {
            id: 's1',
            type: 'main',
            files: [],
            label: 'main',
            contentTypeId: '',
            fileMetas: [
              { name: 'bigfile.zip', size: 999999, lastModified: 0, type: 'application/zip' }
            ]
          }
        ]
      })
    );
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    expect(screen.getByText('再開待ち')).toBeInTheDocument();
    expect(screen.getByText(/bigfile\.zip/)).toBeInTheDocument();
  });

  it('awaiting_resume ジョブの破棄ボタンで dismissJob が呼ばれる', () => {
    mockJobs.push(makeJob({ id: 'job-resume', status: 'awaiting_resume' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: /破棄/ }));
    expect(mockDismissJob).toHaveBeenCalledWith('job-resume');
  });

  it('ファイル選択でメタが一致するとき attachFilesToJob が呼ばれる', () => {
    mockJobs.push(
      makeJob({
        id: 'job-resume',
        status: 'awaiting_resume',
        fileSlots: [
          {
            id: 's1',
            type: 'main',
            files: [],
            label: 'main',
            contentTypeId: '',
            fileMetas: [{ name: 'match.zip', size: 5, lastModified: 0, type: 'application/zip' }]
          }
        ]
      })
    );
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));

    const input = screen.getByTestId('resume-file-input-job-resume') as HTMLInputElement;
    const file = new File(['12345'], 'match.zip', { type: 'application/zip' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(mockAttachFilesToJob).toHaveBeenCalledWith(
      'job-resume',
      expect.arrayContaining([expect.objectContaining({ id: 's1' })])
    );
  });

  it('ファイル名が不一致のとき attachFilesToJob は呼ばれず警告が表示される', () => {
    mockJobs.push(
      makeJob({
        id: 'job-resume',
        status: 'awaiting_resume',
        fileSlots: [
          {
            id: 's1',
            type: 'main',
            files: [],
            label: 'main',
            contentTypeId: '',
            fileMetas: [{ name: 'expected.zip', size: 5, lastModified: 0, type: 'application/zip' }]
          }
        ]
      })
    );
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));

    const input = screen.getByTestId('resume-file-input-job-resume') as HTMLInputElement;
    const wrongFile = new File(['12345'], 'wrong.zip', { type: 'application/zip' });
    fireEvent.change(input, { target: { files: [wrongFile] } });

    expect(mockAttachFilesToJob).not.toHaveBeenCalled();
    expect(screen.getByText(/異なるファイル/)).toBeInTheDocument();
  });

  it('ジョブがない場合、バッジなしでアイコンが表示される', () => {
    renderIcon();
    const button = screen.getByRole('button', { name: /アップロード/i });
    expect(button).toBeInTheDocument();
    expect(screen.queryByTestId('badge')).not.toBeInTheDocument();
  });

  it('uploading ジョブがある場合、進行中のバッジが表示される', () => {
    mockJobs.push(makeJob({ status: 'uploading' }));
    renderIcon();
    const badge = screen.getByTestId('badge');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute('data-tone', 'progress');
  });

  it('pending ジョブがある場合、進行中のバッジが表示される', () => {
    mockJobs.push(makeJob({ status: 'pending' }));
    renderIcon();
    const badge = screen.getByTestId('badge');
    expect(badge).toHaveAttribute('data-tone', 'progress');
  });

  it('failed ジョブがある場合、失敗のバッジが表示される', () => {
    mockJobs.push(makeJob({ status: 'failed', error: 'エラー' }));
    renderIcon();
    const badge = screen.getByTestId('badge');
    expect(badge).toHaveAttribute('data-tone', 'danger');
  });

  it('failed と uploading が混在する場合、失敗のバッジが優先される', () => {
    mockJobs.push(makeJob({ id: 'j1', status: 'uploading' }));
    mockJobs.push(makeJob({ id: 'j2', status: 'failed', error: 'エラー' }));
    renderIcon();
    const badge = screen.getByTestId('badge');
    expect(badge).toHaveAttribute('data-tone', 'danger');
  });

  it('アイコンをクリックするとポップオーバーが表示される', () => {
    mockJobs.push(makeJob({ status: 'uploading', progress: 50 }));
    renderIcon();
    const button = screen.getByRole('button', { name: /アップロード/i });
    fireEvent.click(button);
    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.getByText('テストコンテンツ')).toBeInTheDocument();
  });

  it('ポップオーバーに uploading ジョブの進捗が表示される', () => {
    mockJobs.push(makeJob({ status: 'uploading', progress: 42 }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    expect(screen.getByText('42%')).toBeInTheDocument();
  });

  it('ポップオーバーに failed ジョブの再開ボタンが表示される', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'failed', error: 'エラー発生' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    expect(screen.getByRole('button', { name: /再開/i })).toBeInTheDocument();
  });

  it('再開ボタンをクリックすると retryJob が呼ばれる', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'failed', error: 'エラー' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: /再開/i }));
    expect(mockRetryJob).toHaveBeenCalledWith('job-1');
  });

  it('削除ボタンをクリックすると dismissJob が呼ばれる', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'failed', error: 'エラー' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: /削除/i }));
    expect(mockDismissJob).toHaveBeenCalledWith('job-1');
  });

  it('uploading ジョブは failed より先に表示される', () => {
    const t0 = new Date(Date.now() - 2000);
    const t1 = new Date(Date.now() - 1000);
    // failed が先に投入されたが、uploading が先頭に来るべき
    mockJobs.push(makeJob({ id: 'job-failed', status: 'failed', error: 'err', createdAt: t0 }));
    mockJobs.push(
      makeJob({ id: 'job-uploading', status: 'uploading', progress: 50, createdAt: t1 })
    );
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    const listItems = screen.getAllByRole('listitem');
    expect(listItems[0]).toHaveTextContent('アップロード中 50%…');
    expect(listItems[1]).toHaveTextContent('失敗');
  });

  it('再度アイコンをクリックするとポップオーバーが閉じる', () => {
    mockJobs.push(makeJob({ status: 'uploading' }));
    renderIcon();
    const button = screen.getByRole('button', { name: /アップロード/i });
    fireEvent.click(button);
    expect(screen.getByRole('list')).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  // --- 一時停止 / キャンセルボタン ---

  it('uploading ジョブで「一時停止」「キャンセル」ボタンが表示される', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'uploading', progress: 30 }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    expect(screen.getByRole('button', { name: '一時停止' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeInTheDocument();
  });

  it('paused ジョブで「再開」「キャンセル」ボタンと「一時停止中」ラベルが表示される', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'paused' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    expect(screen.getByRole('button', { name: '再開' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeInTheDocument();
    expect(screen.getByText('一時停止中')).toBeInTheDocument();
  });

  it('「一時停止」クリックで pauseJob が呼ばれる', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'uploading', progress: 30 }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: '一時停止' }));
    expect(mockPauseJob).toHaveBeenCalledWith('job-1');
  });

  it('paused ジョブの「再開」クリックで resumeJob が呼ばれる', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'paused' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: '再開' }));
    expect(mockResumeJob).toHaveBeenCalledWith('job-1');
  });

  it('uploading ジョブの「キャンセル」クリックで pauseJob が呼ばれキャンセルモーダルが開く', () => {
    mockJobs.push(makeJob({ id: 'job-1', status: 'uploading', progress: 30, mode: 'create' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(mockPauseJob).toHaveBeenCalledWith('job-1');
    expect(screen.getByText('アップロードをキャンセル')).toBeInTheDocument();
  });

  it('キャンセルモーダルで「アップロード再開」をクリックすると resumeJob が呼ばれモーダルが閉じる', async () => {
    const userEvent = await import('@testing-library/user-event');
    mockJobs.push(makeJob({ id: 'job-1', status: 'uploading', progress: 30, mode: 'create' }));
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: /アップロード/i }));
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.getByText('アップロードをキャンセル')).toBeInTheDocument();
    await userEvent.default.click(screen.getByRole('button', { name: 'アップロード再開' }));
    expect(mockResumeJob).toHaveBeenCalledWith('job-1');
    expect(screen.queryByText('アップロードをキャンセル')).not.toBeInTheDocument();
  });

  // --- アップロードタスク画面への入口 ---

  it('「すべて見る」でアップロードタスクの画面へ移り、ポップオーバーを閉じる', () => {
    renderIcon();
    fireEvent.click(screen.getByRole('button', { name: 'アップロードキュー' }));
    fireEvent.click(screen.getByRole('link', { name: 'すべて見る' }));
    expect(screen.getByText('アップロードタスクのページ')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'すべて見る' })).not.toBeInTheDocument();
  });
});
