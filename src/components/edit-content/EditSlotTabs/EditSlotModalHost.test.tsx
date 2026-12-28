import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EditSlotModalHost } from './EditSlotModalHost';
import { createMockContentDetailFile } from '../../../test-utils/mockContentDetail';
import type { ExistingEditSlot, NewEditVariantSlot } from '../../../hooks/useEditFileSlots/types';

// FileListModal は実体が複雑なためモック（onPick の振り分けだけを検証する）
vi.mock('../../FileListModal', () => ({
  FileListModal: ({
    isOpen,
    onPick,
    source,
    current,
    onRemoveLocalFile
  }: {
    current?: unknown;
    isOpen: boolean;
    onPick?: (choice: unknown) => void;
    onRemoveLocalFile?: (i: number) => void;
    source: { serverVideos?: { contentId: number; files: unknown[] } };
  }) => {
    if (!isOpen) return null;
    const file = new File(['img'], 'thumb.jpg', { type: 'image/jpeg' });
    return (
      <>
        <button
          data-testid='set-thumbnail-btn'
          onClick={() => onPick?.({ kind: 'file', file, previewUrl: 'blob:preview' })}
        >
          サムネイルに設定して閉じる
        </button>
        <button
          data-testid='set-thumbnail-entry-btn'
          onClick={() =>
            onPick?.({ kind: 'file', file, previewUrl: 'blob:entry', entryName: '001.jpg' })
          }
        >
          エントリをサムネイルに
        </button>
        <button
          data-testid='set-page-btn'
          onClick={() =>
            onPick?.({ kind: 'serverPage', page: 3, previewUrl: '/p/3', entryName: '003.jpg' })
          }
        >
          ページをサムネイルに
        </button>
        <button
          data-testid='set-frame-btn'
          onClick={() =>
            onPick?.({ kind: 'serverFrame', fileIndex: 1, ms: 12345, previewUrl: '/f/12345' })
          }
        >
          フレームをサムネイルに
        </button>
        <span data-testid='current'>{JSON.stringify(current)}</span>
        <span data-testid='removable'>{onRemoveLocalFile ? 'yes' : 'no'}</span>
        <span data-testid='server-videos'>
          {source.serverVideos
            ? `${source.serverVideos.contentId}:${source.serverVideos.files.length}`
            : 'none'}
        </span>
      </>
    );
  }
}));

function makeNewVariantSlot(overrides: Partial<NewEditVariantSlot> = {}): NewEditVariantSlot {
  return {
    id: 'new-variant-1',
    label: 'v1',
    files: [new File(['mp4'], 'video.mp4', { type: 'video/mp4' })],
    contentTypeId: 'video',
    maturityRatingId: '',
    score: null,
    creators: [],
    tags: [],
    ...overrides
  };
}

function makeExistingMain(): ExistingEditSlot {
  return {
    kind: 'existing-main',
    id: 'main',
    contentId: 1,
    label: null,
    files: [],
    markedForDeletion: false
  };
}

describe('EditSlotModalHost — 新規バリアントの onSetThumbnail 配線', () => {
  it('新規バリアントスロットのとき FileListModal に onSetThumbnail が渡される', () => {
    const onSetThumbnail = vi.fn();
    const newSlot = makeNewVariantSlot();

    render(
      <EditSlotModalHost
        slotId={newSlot.id}
        existingSlots={[makeExistingMain()]}
        newVariantSlots={[newSlot]}
        newFilesPerSlot={{}}
        newZipContents={new Map()}
        onClose={vi.fn()}
        onSetThumbnail={onSetThumbnail}
      />
    );

    fireEvent.click(screen.getByTestId('set-thumbnail-btn'));

    expect(onSetThumbnail).toHaveBeenCalledWith(
      newSlot.id,
      expect.any(File),
      'blob:preview',
      undefined
    );
  });

  it('onSetThumbnail が渡されない場合はクリックしても呼ばれない', () => {
    const newSlot = makeNewVariantSlot();

    render(
      <EditSlotModalHost
        slotId={newSlot.id}
        existingSlots={[makeExistingMain()]}
        newVariantSlots={[newSlot]}
        newFilesPerSlot={{}}
        newZipContents={new Map()}
        onClose={vi.fn()}
      />
    );

    // モーダルが描画されていること（ボタンが存在する）
    expect(screen.getByTestId('set-thumbnail-btn')).toBeInTheDocument();
  });
});

describe('EditSlotModalHost — 既存スロットに足した新しいファイルからのサムネ', () => {
  const renderExisting = (props: {
    onSetThumbnailFromFile?: (
      slotId: string,
      file: File,
      preview: string,
      entryName?: string
    ) => void;
    onSetThumbnail?: (slotId: string, file: File, preview: string, entryName?: string) => void;
  }) =>
    render(
      <EditSlotModalHost
        slotId='main'
        existingSlots={[makeExistingMain()]}
        newVariantSlots={[]}
        newFilesPerSlot={{ main: [new File(['img'], 'new.png', { type: 'image/png' })] }}
        newZipContents={new Map()}
        onClose={vi.fn()}
        {...props}
      />
    );

  it('既存スロットで選んだファイルは onSetThumbnailFromFile へ送られ、エントリ名は渡さない', () => {
    const onSetThumbnailFromFile = vi.fn();
    const onSetThumbnail = vi.fn();
    renderExisting({ onSetThumbnailFromFile, onSetThumbnail });

    fireEvent.click(screen.getByTestId('set-thumbnail-btn'));

    expect(onSetThumbnailFromFile).toHaveBeenCalledTimes(1);
    expect(onSetThumbnailFromFile).toHaveBeenCalledWith(
      'main',
      expect.any(File),
      'blob:preview',
      undefined
    );
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('既存スロットで entryName 付きで選ばれたら、エントリ名も onSetThumbnailFromFile へ渡す', () => {
    // 照合側（current の entrySource）で local / server を分けるので、名前を捨てる必要はない
    const onSetThumbnailFromFile = vi.fn();
    renderExisting({ onSetThumbnailFromFile });

    fireEvent.click(screen.getByTestId('set-thumbnail-entry-btn'));

    expect(onSetThumbnailFromFile).toHaveBeenCalledWith(
      'main',
      expect.any(File),
      'blob:entry',
      '001.jpg'
    );
  });
});

describe('EditSlotModalHost — current の entrySource', () => {
  const renderWith = (props: {
    existing: boolean;
    thumbnailEntryName?: string;
    localThumbnailEntryName?: string;
  }) =>
    render(
      <EditSlotModalHost
        slotId={props.existing ? 'main' : 'new-variant-1'}
        existingSlots={props.existing ? [makeExistingMain()] : []}
        newVariantSlots={props.existing ? [] : [makeNewVariantSlot()]}
        newFilesPerSlot={props.existing ? { main: [new File(['i'], 'n.png')] } : {}}
        newZipContents={new Map()}
        thumbnailEntryName={props.thumbnailEntryName}
        localThumbnailEntryName={props.localThumbnailEntryName}
        onClose={vi.fn()}
      />
    );
  const current = () => JSON.parse(screen.getByTestId('current').textContent ?? 'null');

  it('既存スロット: 新しいファイルから選んだエントリは local の名前で照合する', () => {
    renderWith({
      existing: true,
      thumbnailEntryName: 'old.jpg',
      localThumbnailEntryName: '001.jpg'
    });
    expect(current()).toEqual({ entryName: '001.jpg', entrySource: 'local' });
  });

  it('既存スロット: サーバーのページを選んでいれば server の名前で照合する', () => {
    renderWith({ existing: true, thumbnailEntryName: '003.jpg' });
    expect(current()).toEqual({ entryName: '003.jpg', entrySource: 'server' });
  });

  it('新規バリアント: 従来どおり印なし（両方と照合）', () => {
    renderWith({ existing: false, thumbnailEntryName: '001.jpg' });
    expect(current()).toEqual({ entryName: '001.jpg' });
  });
});

describe('EditSlotModalHost — サーバーのページ', () => {
  it('serverPage は onSetThumbnailFromPage へ送られる', () => {
    const onSetThumbnailFromPage = vi.fn();
    render(
      <EditSlotModalHost
        slotId='main'
        existingSlots={[makeExistingMain()]}
        newVariantSlots={[]}
        newFilesPerSlot={{ main: [new File(['img'], 'new.png', { type: 'image/png' })] }}
        newZipContents={new Map()}
        onClose={vi.fn()}
        onSetThumbnailFromPage={onSetThumbnailFromPage}
      />
    );
    fireEvent.click(screen.getByTestId('set-page-btn'));
    expect(onSetThumbnailFromPage).toHaveBeenCalledWith('main', 3, '/p/3', '003.jpg');
  });
});

describe('EditSlotModalHost — 動画スロット', () => {
  const videoMain = (): ExistingEditSlot => ({
    ...makeExistingMain(),
    files: [
      createMockContentDetailFile({ fileIndex: 0, fileName: '第01話.mp4', length: 60_000 }),
      createMockContentDetailFile({ fileIndex: 1, fileName: '第02話.mp4', length: 60_000 })
    ]
  });
  const renderVideo = (props: Partial<React.ComponentProps<typeof EditSlotModalHost>> = {}) =>
    render(
      <EditSlotModalHost
        slotId='main'
        existingSlots={[videoMain()]}
        newVariantSlots={[]}
        newFilesPerSlot={{}}
        newZipContents={new Map()}
        mainContentId={7}
        mainContentTypeId='video'
        onClose={vi.fn()}
        {...props}
      />
    );

  it('新しいファイルが無くても、既存の動画をサーバー動画として渡してモーダルを開く', () => {
    renderVideo();
    expect(screen.getByTestId('server-videos')).toHaveTextContent('7:2');
  });

  it('動画でない作品にはサーバー動画を渡さない', () => {
    render(
      <EditSlotModalHost
        slotId='main'
        existingSlots={[makeExistingMain()]}
        newVariantSlots={[]}
        newFilesPerSlot={{ main: [new File(['img'], 'new.png', { type: 'image/png' })] }}
        newZipContents={new Map()}
        mainContentId={7}
        mainContentTypeId='manga'
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('server-videos')).toHaveTextContent('none');
  });

  it('選んだフレームは onSetThumbnailFromFrame へ送られる', () => {
    const onSetThumbnailFromFrame = vi.fn();
    renderVideo({ onSetThumbnailFromFrame });
    fireEvent.click(screen.getByTestId('set-frame-btn'));
    expect(onSetThumbnailFromFrame).toHaveBeenCalledWith('main', 1, 12345, '/f/12345');
  });
});

describe('EditSlotModalHost — 削除', () => {
  it('編集ページのモーダルには削除の手段を渡さない（新しいファイルの削除はスロットの本文で行う）', () => {
    render(
      <EditSlotModalHost
        slotId='main'
        existingSlots={[makeExistingMain()]}
        newVariantSlots={[]}
        newFilesPerSlot={{ main: [new File(['img'], 'new.png', { type: 'image/png' })] }}
        newZipContents={new Map()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('removable')).toHaveTextContent('no');
  });
});
