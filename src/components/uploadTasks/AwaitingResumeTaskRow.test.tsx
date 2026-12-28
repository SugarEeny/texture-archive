import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AwaitingResumeTaskRow } from './AwaitingResumeTaskRow';
import { createJob, type UploadJob } from '../../contexts/uploadQueueJobs';
import { createMockCollectedSlotFiles } from '../../test-utils/mockFileSlot';

function awaiting(over: Partial<UploadJob['fileSlots'][number]>[] = []): UploadJob {
  const slots = over.length
    ? over
    : [{ fileMetas: [{ name: 'a.zip', size: 1024, lastModified: 0, type: '' }] }];
  return {
    ...createJob({
      contentId: 3,
      contentTitle: '再読み込みした作品',
      contentTypeId: 'manga',
      fileSlots: slots.map((o, i) => ({
        id: `s${i}`,
        type: 'main' as const,
        label: '',
        contentTypeId: 'manga',
        files: [],
        ...o
      }))
    }),
    status: 'awaiting_resume'
  };
}

function setup(job: UploadJob) {
  const onAttach = vi.fn();
  const onDismiss = vi.fn();
  render(
    <MemoryRouter>
      <ul>
        <AwaitingResumeTaskRow
          job={job}
          task={null}
          showUser={false}
          onAttach={onAttach}
          onDismiss={onDismiss}
        />
      </ul>
    </MemoryRouter>
  );
  return { onAttach, onDismiss };
}

describe('AwaitingResumeTaskRow', () => {
  it('再選択待ちの文言を warning で出し、枠で囲む', () => {
    setup(awaiting());
    expect(
      screen.getByText('ファイルの再選択待ち（ページを再読み込みしたため）・1 ファイル・1.0 KB')
    ).toHaveClass('text-warning');
    expect(screen.getByRole('listitem').innerHTML).toContain('border-warning');
  });

  it('元のファイルを選ぶと onAttach に渡す', () => {
    const job = awaiting();
    const { onAttach } = setup(job);
    const file = new File(['x'], 'a.zip');
    fireEvent.change(screen.getByTestId(`resume-file-input-${job.id}`), {
      target: { files: [file] }
    });
    expect(onAttach).toHaveBeenCalledTimes(1);
    expect(onAttach.mock.calls[0][0]).toBe(job.id);
    expect(onAttach.mock.calls[0][1][0].files).toEqual([file]);
  });

  it('違うファイルならエラーを出して渡さない', () => {
    const job = awaiting();
    const { onAttach } = setup(job);
    fireEvent.change(screen.getByTestId(`resume-file-input-${job.id}`), {
      target: { files: [new File(['x'], 'other.zip')] }
    });
    expect(onAttach).not.toHaveBeenCalled();
    expect(
      screen.getByText('異なるファイルが選択されました。元のファイルを選択してください。')
    ).toBeInTheDocument();
  });

  it('破棄は onDismiss', async () => {
    const job = awaiting();
    const { onDismiss } = setup(job);
    await userEvent.click(screen.getByRole('button', { name: '破棄' }));
    expect(onDismiss).toHaveBeenCalledWith(job.id);
  });

  it('作品ファイル（束）だけなら「再開」でそのまま続ける', async () => {
    const job = awaiting([{ collectedFiles: createMockCollectedSlotFiles() }]);
    const { onAttach } = setup(job);
    expect(screen.queryByRole('button', { name: 'ファイルを再選択' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '再開' }));
    expect(onAttach).toHaveBeenCalledWith(job.id, job.fileSlots);
  });
});
