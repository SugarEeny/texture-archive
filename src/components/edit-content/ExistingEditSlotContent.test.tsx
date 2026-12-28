import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExistingEditSlotContent } from './ExistingEditSlotContent';
import type { ExistingEditSlot } from '../../hooks/useEditFileSlots';
import type { ArchiveEntry } from '../../types/ui';

const slot: ExistingEditSlot = {
  kind: 'existing-main',
  id: 'main',
  label: null,
  files: [
    { fileIndex: 0, fileName: 'img1.jpg', length: null, fileSize: 1024 },
    { fileIndex: 1, fileName: 'img2.jpg', length: null, fileSize: null }
  ],
  markedForDeletion: false
};

const emptySlot: ExistingEditSlot = {
  kind: 'existing-main',
  id: 'main',
  label: null,
  files: [],
  markedForDeletion: false
};

const archiveSlot: ExistingEditSlot = {
  kind: 'existing-main',
  id: 'main',
  label: null,
  files: [{ fileIndex: 0, fileName: 'book.cbz', length: null, fileSize: 2048 }],
  markedForDeletion: false
};

const newFile = new File(['x'], 'new.png', { type: 'image/png' });

const baseProps = {
  slot,
  newFiles: [] as File[],
  deletedFileIndices: new Set<number>(),
  onDeleteExistingFile: vi.fn(),
  onRestoreExistingFile: vi.fn(),
  onAddFiles: vi.fn(),
  onRemoveNewFile: vi.fn()
};

describe('ExistingEditSlotContent', () => {
  it('空の場合は大型 DropZone（"作品ファイルをドラッグ&ドロップ"）を表示する', () => {
    render(<ExistingEditSlotContent {...baseProps} slot={emptySlot} />);
    expect(screen.getByText(/作品ファイルを/)).toBeInTheDocument();
    expect(screen.getByText(/またはファイルを選択/)).toBeInTheDocument();
  });

  it('ファイルありの場合は大型 DropZone を表示しない', () => {
    render(<ExistingEditSlotContent {...baseProps} />);
    expect(screen.queryByText(/作品ファイルを/)).not.toBeInTheDocument();
  });

  it('slot.files の各ファイル名を表示する', () => {
    render(<ExistingEditSlotContent {...baseProps} />);
    expect(screen.getByText('img1.jpg')).toBeInTheDocument();
    expect(screen.getByText('img2.jpg')).toBeInTheDocument();
  });

  it('fileSize が設定されている場合は formatSize 結果を表示する', () => {
    render(<ExistingEditSlotContent {...baseProps} />);
    // 1024 bytes → '1.0 KB'
    expect(screen.getByText('1.0 KB')).toBeInTheDocument();
  });

  it('deletedFileIndices に含まれるファイルが line-through スタイルを持つ', () => {
    render(<ExistingEditSlotContent {...baseProps} deletedFileIndices={new Set([0])} />);
    const el = screen.getByText('img1.jpg');
    // テキストは内側 span に移動したので、祖先要素に line-through があることを確認
    expect(el.closest('[class*="line-through"]')).not.toBeNull();
  });

  it('削除マーク済みファイルの復元ボタンクリック → onRestoreExistingFile(slotId, fileIndex)', async () => {
    const onRestore = vi.fn();
    render(
      <ExistingEditSlotContent
        {...baseProps}
        deletedFileIndices={new Set([0])}
        onRestoreExistingFile={onRestore}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '復元 img1.jpg' }));
    expect(onRestore).toHaveBeenCalledWith('main', 0);
  });

  it('通常ファイル行の削除ボタンクリック → onDeleteExistingFile(slotId, fileIndex)', async () => {
    const onDelete = vi.fn();
    render(<ExistingEditSlotContent {...baseProps} onDeleteExistingFile={onDelete} />);
    await userEvent.click(screen.getByRole('button', { name: '削除 img1.jpg' }));
    expect(onDelete).toHaveBeenCalledWith('main', 0);
  });

  it('newFiles の各ファイル名を表示する', () => {
    render(<ExistingEditSlotContent {...baseProps} newFiles={[newFile]} />);
    expect(screen.getByText('new.png')).toBeInTheDocument();
  });

  it('newFiles の削除ボタンクリック → onRemoveNewFile(slotId, fileIndex)', async () => {
    const onRemove = vi.fn();
    render(
      <ExistingEditSlotContent {...baseProps} newFiles={[newFile]} onRemoveNewFile={onRemove} />
    );
    await userEvent.click(screen.getByRole('button', { name: '新規ファイルを削除 new.png' }));
    expect(onRemove).toHaveBeenCalledWith('main', 0);
  });

  it('アーカイブファイルにエントリがある場合はエントリ行（pl-8）が表示される', () => {
    const entries: ArchiveEntry[] = [
      { name: 'pages/001.jpg', size: 500 },
      { name: 'pages/002.jpg', size: 600 }
    ];
    const archiveEntriesMap = new Map([[0, entries]]);
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slot={archiveSlot}
        archiveEntriesMap={archiveEntriesMap}
      />
    );
    expect(screen.getByText('001.jpg')).toBeInTheDocument();
    expect(screen.getByText('002.jpg')).toBeInTheDocument();
  });

  it('アーカイブエントリがない場合はヘッダーに "…" を表示する', () => {
    render(<ExistingEditSlotContent {...baseProps} slot={archiveSlot} />);
    expect(screen.getByText('…')).toBeInTheDocument();
  });

  it('ファイルありの場合はコンパクト DropZone（"ドロップまたは"）を表示しない', () => {
    render(<ExistingEditSlotContent {...baseProps} />);
    expect(screen.queryByText(/ドロップまたは/)).not.toBeInTheDocument();
  });

  it('新規アーカイブファイルに newZipContents のエントリが表示される', () => {
    const cbzFile = new File(['x'], 'new.cbz', { type: 'application/zip' });
    const key = `main_new.cbz_${cbzFile.size}`;
    const newZipContents = new Map([
      [
        key,
        [
          { name: 'pages/001.jpg', size: 200 },
          { name: 'pages/002.jpg', size: 300 }
        ]
      ]
    ]);
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slot={emptySlot}
        newFiles={[cbzFile]}
        newZipContents={newZipContents}
      />
    );
    expect(screen.getByText('001.jpg')).toBeInTheDocument();
    expect(screen.getByText('002.jpg')).toBeInTheDocument();
  });

  it('新規アーカイブファイルに newZipContents がない場合は "…" を表示する', () => {
    const cbzFile = new File(['x'], 'new.cbz', { type: 'application/zip' });
    render(<ExistingEditSlotContent {...baseProps} slot={emptySlot} newFiles={[cbzFile]} />);
    expect(screen.getByText('…')).toBeInTheDocument();
  });

  it('新規追加 PDF ファイルに newZipContents のページエントリが表示される', () => {
    const pdfFile = new File(['%PDF'], 'book.pdf', { type: 'application/pdf' });
    const key = `main_book.pdf_${pdfFile.size}`;
    const newZipContents = new Map([
      [
        key,
        [
          { name: 'ページ 1', size: 0, pdfPage: 1 },
          { name: 'ページ 2', size: 0, pdfPage: 2 }
        ]
      ]
    ]);
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slot={emptySlot}
        newFiles={[pdfFile]}
        newZipContents={newZipContents}
      />
    );
    // PDF も NewFileArchiveGroup で展開表示される（現状は NewFileRow のため RED）
    expect(screen.getByTestId('new-archive-header')).toBeInTheDocument();
    expect(screen.getByText('ページ 1')).toBeInTheDocument();
    expect(screen.getByText('ページ 2')).toBeInTheDocument();
  });

  it('新規追加 PDF のページエントリ行にバイトサイズ（"0 B"）は表示されない', () => {
    const pdfFile = new File(['%PDF'], 'book.pdf', { type: 'application/pdf' });
    const key = `main_book.pdf_${pdfFile.size}`;
    const newZipContents = new Map([[key, [{ name: 'ページ 1', size: 0, pdfPage: 1 }]]]);
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slot={emptySlot}
        newFiles={[pdfFile]}
        newZipContents={newZipContents}
      />
    );
    expect(screen.queryByText('0 B')).not.toBeInTheDocument();
  });

  it('ファイルあり時、コンテナへのドロップで onAddFiles が呼ばれる', () => {
    const onAddFiles = vi.fn();
    const { container } = render(
      <ExistingEditSlotContent {...baseProps} onAddFiles={onAddFiles} />
    );
    const dropTarget = container.firstChild as HTMLElement;
    const file = new File(['x'], 'new.cbz');
    fireEvent.drop(dropTarget, { dataTransfer: { files: [file] } });
    expect(onAddFiles).toHaveBeenCalledWith('main', [file]);
  });

  it('既存アーカイブのヘッダーをクリックするとエントリが非表示になる', () => {
    const entries: ArchiveEntry[] = [{ name: 'page1.jpg', size: 1000 }];
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slot={archiveSlot}
        archiveEntriesMap={new Map([[0, entries]])}
      />
    );
    expect(screen.getByText('page1.jpg')).toBeInTheDocument();
    fireEvent.click(
      screen.getByText('book.cbz').closest('[data-testid="existing-archive-header"]')!
    );
    expect(screen.queryByText('page1.jpg')).not.toBeInTheDocument();
  });

  it('新規追加アーカイブのヘッダーをクリックするとエントリが非表示になる', () => {
    const cbz = new File(['data'], 'new.cbz', { type: 'application/zip' });
    const zipContents = new Map([['main_new.cbz_4', [{ name: 'page1.jpg', size: 1000 }]]]);
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slot={emptySlot}
        newFiles={[cbz]}
        newZipContents={zipContents}
      />
    );
    expect(screen.getByText('page1.jpg')).toBeInTheDocument();
    fireEvent.click(screen.getByText('new.cbz').closest('[data-testid="new-archive-header"]')!);
    expect(screen.queryByText('page1.jpg')).not.toBeInTheDocument();
  });
});

describe('ExistingEditSlotContent - image タイプのサムネ設定', () => {
  // baseProps の slot は img1.jpg(idx=0) / img2.jpg(idx=1) の 2 ファイル
  // image タイプ: page 1 = img1.jpg, page 2 = img2.jpg

  it('slotContentTypeId=image・hasThumbnail=false → click で onSetThumbnailFromPage が呼ばれる', () => {
    const onSet = vi.fn();
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slotContentTypeId='image'
        thumbnailContentId={42}
        hasThumbnail={false}
        onSetThumbnailFromPage={onSet}
      />
    );
    fireEvent.click(screen.getByText('img1.jpg'));
    expect(onSet).toHaveBeenCalledWith('main', 1, '/api/contents/42/page/1?q=light', 'img1.jpg');
  });

  it('slotContentTypeId=image・hasThumbnail=true → click では onSetThumbnailFromPage が呼ばれない', () => {
    const onSet = vi.fn();
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slotContentTypeId='image'
        thumbnailContentId={42}
        hasThumbnail={true}
        onSetThumbnailFromPage={onSet}
      />
    );
    fireEvent.click(screen.getByText('img1.jpg'));
    expect(onSet).not.toHaveBeenCalled();
  });

  it('slotContentTypeId=image・dblclick は hasThumbnail=true でも onSetThumbnailFromPage が呼ばれる（上書き）', () => {
    const onSet = vi.fn();
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slotContentTypeId='image'
        thumbnailContentId={42}
        hasThumbnail={true}
        onSetThumbnailFromPage={onSet}
      />
    );
    fireEvent.dblClick(screen.getByText('img2.jpg'));
    expect(onSet).toHaveBeenCalledWith('main', 2, '/api/contents/42/page/2?q=light', 'img2.jpg');
  });

  it('slotContentTypeId=image・thumbnailEntryName 一致の行に CheckCircle が表示される', () => {
    render(
      <ExistingEditSlotContent
        {...baseProps}
        slotContentTypeId='image'
        thumbnailEntryName='img1.jpg'
      />
    );
    expect(screen.getByTestId('thumbnail-inline-icon')).toBeInTheDocument();
  });

  it('slotContentTypeId なし（非 image）→ 画像行をクリックしても onSetThumbnailFromPage が呼ばれない', () => {
    const onSet = vi.fn();
    render(
      <ExistingEditSlotContent
        {...baseProps}
        thumbnailContentId={42}
        onSetThumbnailFromPage={onSet}
      />
    );
    fireEvent.click(screen.getByText('img1.jpg'));
    expect(onSet).not.toHaveBeenCalled();
  });

  it('元の名前があれば表示に使い、削除・復元の操作は従来どおりその行の fileIndex を指す', async () => {
    const onDelete = vi.fn();
    const originalSlot: ExistingEditSlot = {
      ...slot,
      files: [
        { fileIndex: 0, fileName: '0001.bin', originalName: '資料.bin', length: null, fileSize: 1 }
      ]
    };
    render(
      <ExistingEditSlotContent {...baseProps} slot={originalSlot} onDeleteExistingFile={onDelete} />
    );
    expect(screen.getByText('資料.bin')).toBeInTheDocument();
    expect(screen.queryByText('0001.bin')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '削除 資料.bin' }));
    expect(onDelete).toHaveBeenCalledWith('main', 0);
  });
});
