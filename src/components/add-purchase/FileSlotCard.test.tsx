import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileSlotCard } from './FileSlotCard';
import type { FileSlot } from '../../utils/fileUtils';

vi.mock('../FileListModal', () => ({
  FileListModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='file-list-modal' /> : null
}));

const baseSlot: FileSlot = {
  id: 'slot-1',
  type: 'main',
  files: [],
  label: '',
  contentTypeId: ''
};

const baseProps = {
  slot: baseSlot,
  index: 0,
  isSelected: false,
  isDragOver: false,
  previewUrls: new Map<string, string>(),
  zipContents: new Map(),
  collapsedZips: new Set<string>(),
  publisherName: 'TestPublisher',
  title: 'TestTitle',
  onSelect: vi.fn(),
  onDragOver: vi.fn(),
  onDragLeave: vi.fn(),
  onDrop: vi.fn(),
  onFileDrop: vi.fn(),
  onRemoveFile: vi.fn(),
  onRemoveSlot: vi.fn(),
  onZipToggle: vi.fn(),
  onClearFiles: vi.fn()
};

function renderWithFile() {
  const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' });
  const onSelect = vi.fn();
  const onClearFiles = vi.fn();
  render(
    <FileSlotCard
      {...baseProps}
      slot={{ ...baseSlot, files: [file] }}
      onSelect={onSelect}
      onClearFiles={onClearFiles}
    />
  );
  return { onSelect, onClearFiles };
}

describe('FileSlotCard', () => {
  it('ファイルサマリーをシングルクリックするとonSelectが呼ばれ、モーダルは開かない', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderWithFile();

    // ファイルサマリーエリア（サムネイルやメタデータ部分）をクリック
    await user.click(screen.getByText('ファイル数: 1'));

    expect(onSelect).toHaveBeenCalled();
    expect(screen.queryByTestId('file-list-modal')).not.toBeInTheDocument();
  });

  it('ファイルサマリーをダブルクリックするとモーダルが開く', async () => {
    const user = userEvent.setup();
    renderWithFile();

    await user.dblClick(screen.getByText('ファイル数: 1'));

    expect(screen.getByTestId('file-list-modal')).toBeInTheDocument();
  });

  it('ファイル一覧ボタンをクリックするとモーダルが開く', async () => {
    const user = userEvent.setup();
    renderWithFile();

    await user.click(screen.getByRole('button', { name: 'ファイル一覧を見る' }));

    expect(screen.getByTestId('file-list-modal')).toBeInTheDocument();
  });

  it('クリアボタンをクリックするとonClearFilesが呼ばれ、onSelectは呼ばれない', async () => {
    const user = userEvent.setup();
    const { onSelect, onClearFiles } = renderWithFile();

    await user.click(screen.getByTitle('ファイルをクリア'));

    expect(onClearFiles).toHaveBeenCalledWith('slot-1');
    expect(onSelect).not.toHaveBeenCalled();
  });
});
