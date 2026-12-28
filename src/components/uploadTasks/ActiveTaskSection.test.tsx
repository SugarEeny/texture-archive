import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ActiveTaskSection, type ActiveTaskQueueOps } from './ActiveTaskSection';
import { createJob, type UploadJob } from '../../contexts/uploadQueueJobs';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

function makeJob(title: string, over: Partial<UploadJob> = {}): UploadJob {
  return {
    ...createJob({ contentId: 1, contentTitle: title, fileSlots: [], contentTypeId: 'manga' }),
    status: 'uploading',
    ...over
  };
}

function queue(): ActiveTaskQueueOps {
  return {
    pauseJob: vi.fn(),
    resumeJob: vi.fn(),
    cancelJob: vi.fn().mockResolvedValue(undefined),
    retryJob: vi.fn(),
    dismissJob: vi.fn(),
    attachFilesToJob: vi.fn()
  };
}

function setup(jobs: UploadJob[], tasks: UploadTaskDto[] = [], q = queue(), showUser = false) {
  render(
    <MemoryRouter>
      <ActiveTaskSection jobs={jobs} tasks={tasks} showUser={showUser} queue={q} />
    </MemoryRouter>
  );
  return q;
}

describe('ActiveTaskSection', () => {
  it('何も無ければ「転送中のファイルはありません」と件数 0', () => {
    setup([]);
    expect(screen.getByText('転送中のファイルはありません')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('ローカル・再選択待ち・別の端末の行を件数付きで並べる', () => {
    const now = new Date().toISOString();
    setup(
      [makeJob('ローカル作品'), makeJob('再選択作品', { status: 'awaiting_resume' })],
      [createMockUploadTask({ id: 'r1', title: '別端末の作品', heartbeatAt: now })]
    );
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText('ローカル作品')).toBeInTheDocument();
    expect(within(items[1]).getByText('再選択作品')).toBeInTheDocument();
    expect(within(items[2]).getByText('別端末の作品')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('サーバーに同じ id の行があればローカルが優先（二重に出ない）', () => {
    const job = makeJob('同じ作品');
    setup([job], [createMockUploadTask({ id: job.id, title: '同じ作品' })]);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('このブラウザのジョブにサーバーの行が無くても、admin には自分の名前を出す', () => {
    // 失敗したジョブはサーバー側で終了済み（active に来ない）ので、名前の出どころが無くなる
    render(
      <MemoryRouter>
        <ActiveTaskSection
          jobs={[makeJob('失敗した作品', { status: 'failed', error: 'x' })]}
          tasks={[]}
          showUser
          localUsername='alice'
          queue={queue()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('alice')).toBeInTheDocument();
  });

  it('一般ユーザー（showUser なし）には自分の名前も出さない', () => {
    render(
      <MemoryRouter>
        <ActiveTaskSection
          jobs={[makeJob('自分の作品')]}
          tasks={[]}
          showUser={false}
          localUsername='alice'
          queue={queue()}
        />
      </MemoryRouter>
    );
    expect(screen.queryByText('alice')).not.toBeInTheDocument();
  });

  it('外枠が @container（行の PC / SP 切り替えの基準）', () => {
    setup([]);
    expect(screen.getByRole('region', { name: '進行中・要対応' }).className).toContain(
      '@container'
    );
  });

  it('取り消し: 一時停止してモーダルを開き、確定でキャンセルする（作成なら削除も）', async () => {
    const job = makeJob('消す作品', { mode: 'create' });
    const q = setup([job]);
    await userEvent.click(screen.getByRole('button', { name: '取り消し' }));
    expect(q.pauseJob).toHaveBeenCalledWith(job.id);
    await userEvent.click(await screen.findByRole('button', { name: '削除する' }));
    expect(q.cancelJob).toHaveBeenCalledWith(job.id, { deleteContent: true });
  });

  it('モーダルを閉じる（アップロード再開）と resume する', async () => {
    const job = makeJob('続ける作品');
    const q = setup([job]);
    await userEvent.click(screen.getByRole('button', { name: '取り消し' }));
    await userEvent.click(await screen.findByRole('button', { name: 'アップロード再開' }));
    expect(q.resumeJob).toHaveBeenCalledWith(job.id);
    expect(q.cancelJob).not.toHaveBeenCalled();
  });
});
