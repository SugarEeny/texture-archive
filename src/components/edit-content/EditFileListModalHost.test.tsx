import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { EditFileListModalHost } from './EditFileListModalHost';

vi.mock('../../hooks/useZipContents', () => ({
  useZipContents: vi.fn(() => ({
    zipContents: new Map(),
    collapsedZips: new Set(),
    setCollapsedZips: vi.fn(),
    resetZipContents: vi.fn()
  }))
}));

type ModalProps = {
  isOpen: boolean;
  current?: { entryName?: string; entrySource?: string };
  onPick?: (c: unknown) => void;
};
let lastModal: ModalProps | null = null;
vi.mock('../FileListModal', () => ({
  FileListModal: (props: ModalProps) => {
    lastModal = props;
    return props.isOpen ? <div data-testid='file-list-modal' /> : null;
  }
}));
vi.mock('../UnifiedModal', () => ({
  UnifiedModal: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role='dialog'>{children}</div> : null
}));

type Tabs = Parameters<typeof EditFileListModalHost>[0]['tabs'];

function makeTabs(overrides: Partial<Tabs> = {}): Tabs {
  return {
    slots: {
      existingSlots: [
        {
          kind: 'existing-main',
          id: 'main',
          label: 'test',
          contentId: undefined,
          files: [{ fileIndex: 0, fileName: '第01話.mp4', length: 60_000, fileSize: 1024 }],
          markedForDeletion: false
        }
      ],
      newVariantSlots: [],
      newFilesPerSlot: {}
    } as unknown as Tabs['slots'],
    mainContentId: 7,
    mainContentTypeId: 'video',
    mainThumbnailPreview: 'blob:main',
    ...overrides
  };
}

describe('EditFileListModalHost', () => {
  it('slotId が null なら描かない', () => {
    render(<EditFileListModalHost slotId={null} tabs={makeTabs()} onClose={vi.fn()} />);
    expect(screen.queryByTestId('file-list-modal')).toBeNull();
  });

  it('動画作品の既存スロットも、共通のファイル一覧モーダルで開く（専用ピッカーは使わない）', () => {
    render(<EditFileListModalHost slotId='main' tabs={makeTabs()} onClose={vi.fn()} />);
    expect(screen.getByTestId('file-list-modal')).toBeInTheDocument();
  });

  it('手元のエントリを選ぶ → 閉じる → 開き直すと、選んだエントリ名が残る', () => {
    const onSetThumbnailFromFile = vi.fn();
    const tabs = makeTabs({ onSetThumbnailFromFile });
    const { rerender } = render(
      <EditFileListModalHost slotId='main' tabs={tabs} onClose={vi.fn()} />
    );
    const file = new File(['x'], 'z.zip');
    act(() => {
      lastModal?.onPick?.({ kind: 'file', file, previewUrl: 'blob:main', entryName: 'p1.jpg' });
    });
    expect(onSetThumbnailFromFile).toHaveBeenCalledWith('main', file, 'blob:main');

    rerender(<EditFileListModalHost slotId={null} tabs={tabs} onClose={vi.fn()} />);
    expect(screen.queryByTestId('file-list-modal')).toBeNull();
    rerender(<EditFileListModalHost slotId='main' tabs={tabs} onClose={vi.fn()} />);
    expect(lastModal?.current).toEqual({ entryName: 'p1.jpg', entrySource: 'local' });
  });
});
