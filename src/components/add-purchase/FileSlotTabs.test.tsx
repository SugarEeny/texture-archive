import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { FileSlotTabs } from './FileSlotTabs';
import { FileSlot } from '../../utils/fileUtils';
import type { useFileSlots } from '../../hooks/useFileSlots';
import { createMockCollectedSlotFiles } from '../../test-utils/mockFileSlot';

const makeSlot = (
  id: string,
  type: 'main' | 'variant',
  label = '',
  files: File[] = [],
  overrides: Partial<FileSlot> = {}
): FileSlot => ({
  id,
  type,
  files,
  label,
  contentTypeId: '',
  thumbnailFile: null,
  thumbnailPreview: '',
  isThumbnailManual: false,
  ...overrides
});

const makeFiles = (slots: FileSlot[], selectedId: string): ReturnType<typeof useFileSlots> =>
  ({
    fileSlots: slots,
    setFileSlots: vi.fn(),
    mainSlotZipHasNonImages: null as boolean | null,
    selectedSlotId: selectedId,
    setSelectedSlotId: vi.fn(),
    addVariantSlot: vi.fn(),
    removeSlot: vi.fn(),
    handleFileDrop: vi.fn(),
    handleDragOver: vi.fn(),
    handleDragLeave: vi.fn(),
    handleDrop: vi.fn(),
    previewUrls: new Map<string, string>(),
    zipContents: new Map(),
    slotListHeights: new Map<string, number>(),
    collapsedZips: new Set<string>(),
    setCollapsedZips: vi.fn(),
    dragOverSlotId: null,
    variantDropZoneDragOver: false,
    setVariantDropZoneDragOver: vi.fn(),
    handleVariantDropZoneDrop: vi.fn(),
    removeFile: vi.fn(),
    updateSlot: vi.fn(),
    startResize: vi.fn(),
    resetSlots: vi.fn(),
    clearSlotFiles: vi.fn()
  }) as unknown as ReturnType<typeof useFileSlots>;

const defaultProps = {
  files: makeFiles([makeSlot('main', 'main', 'main')], 'main'),
  onClearFiles: vi.fn(),
  onPreviewFile: vi.fn(),
  fileList: { open: vi.fn(), openForSelected: vi.fn() }
};

describe('FileSlotTabs', () => {
  it('タブの帯は持たない(タブ行は Shell の全幅の行)', () => {
    const files = makeFiles(
      [makeSlot('main', 'main', 'main'), makeSlot('v1', 'variant', '差分1')],
      'main'
    );
    render(<FileSlotTabs {...defaultProps} files={files} />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByTitle('差分を追加')).toBeNull();
  });

  it('選択中のスロットのファイルだけを表示する', () => {
    const a = new File(['a'], 'main-file.jpg', { type: 'image/jpeg' });
    const b = new File(['b'], 'variant-file.jpg', { type: 'image/jpeg' });
    const slots = [makeSlot('main', 'main', '', [a]), makeSlot('v1', 'variant', '', [b])];
    render(<FileSlotTabs {...defaultProps} files={makeFiles(slots, 'v1')} />);
    expect(screen.getByText('variant-file.jpg')).toBeInTheDocument();
    expect(screen.queryByText('main-file.jpg')).toBeNull();
  });

  it('main にファイルがないとき「すべて削除」は出ない', () => {
    render(<FileSlotTabs {...defaultProps} />);
    expect(screen.queryByTitle('ファイルをすべて削除')).not.toBeInTheDocument();
  });

  it('main にファイルがあるとき「すべて削除」で onClearFiles が呼ばれる', () => {
    const onClearFiles = vi.fn();
    const file = new File(['data'], 'a.jpg', { type: 'image/jpeg' });
    const files = makeFiles([makeSlot('main', 'main', 'Main', [file])], 'main');
    render(<FileSlotTabs {...defaultProps} files={files} onClearFiles={onClearFiles} />);
    fireEvent.click(screen.getByRole('button', { name: /すべて削除/ }));
    expect(onClearFiles).toHaveBeenCalledWith('main');
  });

  it('バリアントを選んでいるときは「すべて削除」を出さない(バリアントはタブの × で消す)', () => {
    const file = new File(['data'], 'a.jpg', { type: 'image/jpeg' });
    const files = makeFiles(
      [makeSlot('main', 'main', ''), makeSlot('v1', 'variant', '', [file])],
      'v1'
    );
    render(<FileSlotTabs {...defaultProps} files={files} />);
    expect(screen.queryByRole('button', { name: /すべて削除/ })).toBeNull();
  });

  it('アクティブタブのコンテンツが表示される（ドロップゾーン）', () => {
    render(<FileSlotTabs {...defaultProps} />);
    expect(screen.getByText('作品ファイルをドラッグ&ドロップ')).toBeInTheDocument();
  });

  it('画像ファイルをシングルクリックすると updateSlot でサムネイルが設定される', () => {
    const updateSlot = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:preview']]);
    const files = makeFiles([makeSlot('main', 'main', 'main', [file])], 'main');
    files.previewUrls = previewUrls;
    files.updateSlot = updateSlot;
    render(<FileSlotTabs {...defaultProps} files={files} />);
    fireEvent.click(screen.getByText('cover.jpg').closest('[data-testid="file-row"]')!);
    // thumbnailPreview は usePreviewUrls 所有の URL を流用せず独立生成する
    expect(updateSlot).toHaveBeenCalledWith(
      'main',
      expect.objectContaining({ thumbnailFile: file, thumbnailPreview: expect.any(String) })
    );
    expect(updateSlot).not.toHaveBeenCalledWith(
      'main',
      expect.objectContaining({ thumbnailPreview: 'blob:preview' })
    );
  });

  it('SP のボトムシートでもファイル一覧ボタンを出す（新しいモーダルは SP で全画面になる）', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const files = makeFiles([makeSlot('main', 'main', 'main', [file])], 'main');
    render(<FileSlotTabs {...defaultProps} files={files} />);
    expect(screen.getByRole('button', { name: 'リストを拡大表示' })).toBeInTheDocument();
  });

  it('openForSelected が無ければフッターの拡大ボタンを隠す', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const files = makeFiles([makeSlot('main', 'main', 'main', [file])], 'main');
    const fileList = { open: vi.fn(), openForSelected: undefined };
    render(<FileSlotTabs {...defaultProps} files={files} fileList={fileList} />);
    expect(screen.queryByRole('button', { name: 'リストを拡大表示' })).toBeNull();
  });

  it('フッターの拡大ボタンで fileList.openForSelected を呼ぶ', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const files = makeFiles([makeSlot('main', 'main', 'main', [file])], 'main');
    const openForSelected = vi.fn();
    const fileList = { open: vi.fn(), openForSelected };
    render(<FileSlotTabs {...defaultProps} files={files} fileList={fileList} />);
    fireEvent.click(screen.getByRole('button', { name: 'リストを拡大表示' }));
    expect(openForSelected).toHaveBeenCalledTimes(1);
  });

  describe('採録の作品ファイルが載ったメインスロット', () => {
    const collectedSlot = () =>
      makeSlot('main', 'main', 'main', [], {
        collectedFiles: createMockCollectedSlotFiles({
          fileCount: 40,
          platformName: 'サンプル書店'
        })
      });

    it('手元ファイルの一覧の代わりにまとめカードを出し、「外す」で作品ファイルだけを外す', () => {
      const files = makeFiles([collectedSlot()], 'main');
      render(<FileSlotTabs {...defaultProps} files={files} />);

      expect(screen.getByText(/サンプル書店/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '外す' }));
      // サムネイルと作品形式は残す（ユーザー合意）ので、作品ファイルの欄だけを外す
      expect(files.updateSlot).toHaveBeenCalledWith('main', { collectedFiles: undefined });
    });

    // 外側のドロップの受け口を付けると、まとめカードの置き換え確認を通らずに手元ファイルへ
    // 差し替わってしまう
    it('作品ファイルがあるスロットではドロップしても確認なしに差し替えない', () => {
      const files = makeFiles([collectedSlot()], 'main');
      render(<FileSlotTabs {...defaultProps} files={files} />);
      const dropped = new File(['x'], 'a.zip');
      fireEvent.drop(screen.getByText(/サンプル書店/), {
        dataTransfer: { files: [dropped], types: ['Files'] }
      });

      expect(files.handleFileDrop).not.toHaveBeenCalled();
    });

    it('作品ファイルだけでも「すべて削除」で全部消せる', () => {
      const onClearFiles = vi.fn();
      const files = makeFiles([collectedSlot()], 'main');
      render(<FileSlotTabs {...defaultProps} files={files} onClearFiles={onClearFiles} />);

      fireEvent.click(screen.getByRole('button', { name: /すべて削除/ }));
      expect(onClearFiles).toHaveBeenCalledWith('main');
    });
  });
});
