import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UploadJob } from '../../contexts/UploadQueueContext';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';
import { AwaitingResumeRow } from './AwaitingResumeRow';

function makeJob(overrides: Partial<UploadJob> = {}): UploadJob {
  return {
    id: 'job-1',
    contentId: 1,
    contentTitle: '再開する作品',
    fileSlots: [],
    contentTypeId: null,
    mode: 'create',
    status: 'awaiting_resume',
    progress: 0,
    error: null,
    createdAt: new Date(),
    ...overrides
  };
}

describe('AwaitingResumeRow', () => {
  it('手元のファイルがあるジョブは元のファイル名を並べ、選び直しを求める', () => {
    const job = makeJob({
      fileSlots: [
        createMockFileSlot({ fileMetas: [{ name: 'a.zip', size: 10, lastModified: 0, type: '' }] })
      ]
    });
    render(<AwaitingResumeRow job={job} onDismiss={vi.fn()} onAttach={vi.fn()} />);

    expect(screen.getByText('a.zip')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ファイルを選択' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '再開' })).not.toBeInTheDocument();
  });

  // 作品ファイルはサーバーの置き場にあるので、リロード後も選び直すものが無い
  it('作品ファイルだけのジョブは選び直さずに「再開」で続けられる', async () => {
    const onAttach = vi.fn();
    const slot = createMockFileSlot({
      collectedFiles: createMockCollectedSlotFiles({ kind: 'images', fileCount: 40 })
    });
    const job = makeJob({ fileSlots: [slot] });
    render(<AwaitingResumeRow job={job} onDismiss={vi.fn()} onAttach={onAttach} />);

    expect(screen.getByText('作品ファイル（画像 40 枚）')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ファイルを選択' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '再開' }));
    expect(onAttach).toHaveBeenCalledWith([slot]);
  });

  it('本文の作品ファイルは「本文 1 件」と出す', () => {
    const job = makeJob({
      fileSlots: [
        createMockFileSlot({
          collectedFiles: createMockCollectedSlotFiles({ kind: 'text', fileCount: 1 })
        })
      ]
    });
    render(<AwaitingResumeRow job={job} onDismiss={vi.fn()} onAttach={vi.fn()} />);

    expect(screen.getByText('作品ファイル（本文 1 件）')).toBeInTheDocument();
  });

  it.each([
    ['images', 40, '作品ファイル（画像 40 枚）'],
    ['text', 1, '作品ファイル（本文 1 件）'],
    ['audio', 2, '作品ファイル（音声 2 本）'],
    ['video', 1, '作品ファイル（動画 1 本）'],
    ['other', 3, '作品ファイル（その他 3 件）']
  ] as const)('%s の作品ファイルは呼び名と単位で出す', (kind, fileCount, text) => {
    const job = makeJob({
      fileSlots: [
        createMockFileSlot({
          collectedFiles: createMockCollectedSlotFiles({ kind, fileCount })
        })
      ]
    });
    render(<AwaitingResumeRow job={job} onDismiss={vi.fn()} onAttach={vi.fn()} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
