import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoFileListBody } from './VideoFileListBody';
import type { ContentDetailFile } from '../../../types/ui';

vi.mock('../video/VideoFileRow', () => ({
  VideoFileRow: ({
    file,
    index,
    isCurrent,
    onSelect
  }: {
    file: ContentDetailFile;
    index: number;
    isCurrent: boolean;
    onSelect: (i: number) => void;
  }) => (
    <li data-testid={`file-row-${index}`} data-current={isCurrent} onClick={() => onSelect(index)}>
      {file.fileName}
    </li>
  )
}));

vi.mock('../../../hooks/viewer/useVideoThumbnailOffset', () => ({
  useVideoThumbnailOffset: () => ({ offsetMs: 0 })
}));

const files: ContentDetailFile[] = [
  { fileIndex: 0, fileName: 'ep01.mp4', length: 1800, fileSize: 1024 },
  { fileIndex: 1, fileName: 'ep02.mp4', length: 1900, fileSize: 2048 }
];

describe('VideoFileListBody', () => {
  it('ファイル行を件数分描画する', () => {
    render(
      <VideoFileListBody
        contentId={1}
        files={files}
        currentFileIndex={0}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('file-row-0')).toBeInTheDocument();
    expect(screen.getByTestId('file-row-1')).toBeInTheDocument();
  });

  it('currentFileIndex の行が isCurrent=true になる', () => {
    render(
      <VideoFileListBody
        contentId={1}
        files={files}
        currentFileIndex={1}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('file-row-1')).toHaveAttribute('data-current', 'true');
    expect(screen.getByTestId('file-row-0')).toHaveAttribute('data-current', 'false');
  });

  it('同じファイルを選択すると onClose が呼ばれる', () => {
    const onClose = vi.fn();
    render(
      <VideoFileListBody
        contentId={1}
        files={files}
        currentFileIndex={0}
        onSelect={vi.fn()}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByTestId('file-row-0'));
    expect(onClose).toHaveBeenCalled();
  });

  it('別ファイルを選択すると onSelect が呼ばれる', () => {
    const onSelect = vi.fn();
    render(
      <VideoFileListBody
        contentId={1}
        files={files}
        currentFileIndex={0}
        onSelect={onSelect}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('file-row-1'));
    expect(onSelect).toHaveBeenCalledWith(1);
  });
});
