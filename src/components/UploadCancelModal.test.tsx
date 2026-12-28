import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { UploadCancelModal } from './UploadCancelModal';
import type { UploadJob } from '../contexts/UploadQueueContext';

function makeJob(mode: 'create' | 'edit'): UploadJob {
  return {
    id: 'job-1',
    contentId: 1,
    contentTitle: 'テストコンテンツ',
    fileSlots: [],
    contentTypeId: null,
    mode,
    status: 'paused',
    progress: 0,
    error: null,
    createdAt: new Date()
  };
}

describe('UploadCancelModal', () => {
  it('mode=create で「削除する」「アップロード再開」ボタンが表示される', () => {
    render(
      <UploadCancelModal
        open={true}
        job={makeJob('create')}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '削除する' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'アップロード再開' })).toBeInTheDocument();
  });

  it('mode=create で「作品も削除しますか?」の本文が表示される', () => {
    render(
      <UploadCancelModal
        open={true}
        job={makeJob('create')}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText(/作品も削除しますか/)).toBeInTheDocument();
  });

  it('mode=edit で「中止する」「アップロード再開」ボタンが表示される', () => {
    render(
      <UploadCancelModal open={true} job={makeJob('edit')} onConfirm={vi.fn()} onCancel={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: '中止する' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'アップロード再開' })).toBeInTheDocument();
  });

  it('mode=edit で「作品も削除しますか?」が表示されない', () => {
    render(
      <UploadCancelModal open={true} job={makeJob('edit')} onConfirm={vi.fn()} onCancel={vi.fn()} />
    );
    expect(screen.queryByText(/作品も削除しますか/)).not.toBeInTheDocument();
  });

  it('mode=create で「削除する」クリックで onConfirm(true) が呼ばれる', async () => {
    const onConfirm = vi.fn();
    render(
      <UploadCancelModal
        open={true}
        job={makeJob('create')}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '削除する' }));
    expect(onConfirm).toHaveBeenCalledWith(true);
  });

  it('mode=edit で「中止する」クリックで onConfirm(false) が呼ばれる', async () => {
    const onConfirm = vi.fn();
    render(
      <UploadCancelModal
        open={true}
        job={makeJob('edit')}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '中止する' }));
    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it('「アップロード再開」クリックで onCancel が呼ばれる', async () => {
    const onCancel = vi.fn();
    render(
      <UploadCancelModal
        open={true}
        job={makeJob('create')}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'アップロード再開' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('open=false のとき内容が表示されない', () => {
    render(
      <UploadCancelModal
        open={false}
        job={makeJob('create')}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: '削除する' })).not.toBeInTheDocument();
  });
});
