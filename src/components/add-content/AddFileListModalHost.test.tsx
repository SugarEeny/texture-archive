import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMockFileSlot } from '../../test-utils/mockFileSlot';
import type { ThumbnailChoice } from '../FileListModal';
import { AddFileListModalHost } from './AddFileListModalHost';

type ModalProps = {
  onPick: (c: ThumbnailChoice) => void;
  onRemoveLocalFile: (i: number) => void;
};
let captured: ModalProps | null = null;
vi.mock('../FileListModal', () => ({
  FileListModal: (props: ModalProps) => {
    captured = props;
    return <div>FileListModal</div>;
  }
}));

const file = new File(['a'], 'a.jpg');

function setup(state: { slotId: string } | null) {
  const files = {
    fileSlots: [createMockFileSlot({ id: 'main', files: [file] })],
    zipContents: new Map(),
    previewUrls: new Map<string, string>(),
    updateSlot: vi.fn(),
    removeFile: vi.fn()
  };
  render(<AddFileListModalHost state={state} files={files} onClose={vi.fn()} />);
  return files;
}

describe('AddFileListModalHost', () => {
  it('state が null なら何も描かない', () => {
    setup(null);
    expect(screen.queryByText('FileListModal')).toBeNull();
  });

  it('file の選択でサムネイルを手動でない状態で更新する', () => {
    const files = setup({ slotId: 'main' });
    captured?.onPick({ kind: 'file', file, previewUrl: 'blob:x', entryName: 'e.jpg' });
    expect(files.updateSlot).toHaveBeenCalledWith('main', {
      thumbnailFile: file,
      thumbnailPreview: 'blob:x',
      thumbnailEntryName: 'e.jpg',
      isThumbnailManual: false
    });
  });

  it('file 以外の choice は無視する', () => {
    const files = setup({ slotId: 'main' });
    captured?.onPick({ kind: 'none' } as unknown as ThumbnailChoice);
    expect(files.updateSlot).not.toHaveBeenCalled();
  });

  it('削除で removeFile を呼ぶ', () => {
    const files = setup({ slotId: 'main' });
    captured?.onRemoveLocalFile(2);
    expect(files.removeFile).toHaveBeenCalledWith('main', 2);
  });
});
