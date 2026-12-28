import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NewVariantBody } from './NewVariantBody';
import type { NewEditVariantSlot } from '../../../hooks/useEditFileSlots/types';
import type { ZipEntryInfo } from '../../../utils/fileUtils';

// pdfjs / zip.js は jsdom では動作しないためモック
vi.mock('@zip.js/zip.js', () => ({
  ZipReader: vi.fn().mockImplementation(function () {
    return {
      getEntries: vi.fn().mockResolvedValue([]),
      close: vi.fn().mockResolvedValue(undefined)
    };
  }),
  BlobReader: vi.fn().mockImplementation(function () {
    return {};
  }),
  BlobWriter: vi.fn().mockImplementation(function () {
    return {};
  })
}));

// pdfClient はページ描画不要なためモック
vi.mock('../../../utils/pdfClient', () => ({
  getPdfPageCountClient: vi.fn().mockResolvedValue(3),
  renderPdfPageToBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));

// extractEntryBlob もモック（ArchiveEntryRow のクリック処理が使うため）
vi.mock('../../../utils/zipEntry', () => ({
  extractEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));

function makeSlot(overrides: Partial<NewEditVariantSlot> = {}): NewEditVariantSlot {
  return {
    id: 'new-variant-1',
    label: 'v1',
    files: [],
    contentTypeId: 'files',
    maturityRatingId: '',
    score: null,
    creators: [],
    tags: [],
    ...overrides
  };
}

describe('NewVariantBody', () => {
  it('アーカイブファイル（CBZ）のとき archive-header とエントリ行が表示される', () => {
    const cbzFile = new File(['x'], 'manga.cbz', { type: 'application/zip' });
    const key = `new-variant-1_manga.cbz_${cbzFile.size}`;
    const zipContents = new Map<string, ZipEntryInfo[]>([
      [
        key,
        [
          { name: 'pages/001.jpg', size: 200 },
          { name: 'pages/002.jpg', size: 300 }
        ]
      ]
    ]);
    const slot = makeSlot({ files: [cbzFile] });
    render(
      <NewVariantBody
        slot={slot}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        zipContents={zipContents}
        collapsedZips={new Set()}
        onZipToggle={vi.fn()}
        onSetThumbnail={vi.fn()}
      />
    );
    expect(screen.getByTestId('archive-header')).toBeInTheDocument();
  });

  it('PDF ファイルのとき archive-header とページエントリ行が表示される', () => {
    const pdfFile = new File(['%PDF'], 'book.pdf', { type: 'application/pdf' });
    const key = `new-variant-1_book.pdf_${pdfFile.size}`;
    // buildPdfEntries 相当: pdfPage フィールド付きの合成エントリ
    const pdfEntries: ZipEntryInfo[] = [
      { name: 'ページ 1', size: 0, pdfPage: 1 },
      { name: 'ページ 2', size: 0, pdfPage: 2 }
    ];
    const zipContents = new Map<string, ZipEntryInfo[]>([[key, pdfEntries]]);
    const slot = makeSlot({ files: [pdfFile] });
    render(
      <NewVariantBody
        slot={slot}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        zipContents={zipContents}
        collapsedZips={new Set()}
        onZipToggle={vi.fn()}
        onSetThumbnail={vi.fn()}
      />
    );
    // PDF も ArchiveFileGroup で展開表示される（現状は FileRow のため RED）
    expect(screen.getByTestId('archive-header')).toBeInTheDocument();
    expect(screen.getAllByTestId('entry-row')).toHaveLength(2);
  });

  it('PDF ページエントリ行にバイトサイズ（"0 B"）は表示されない', () => {
    const pdfFile = new File(['%PDF'], 'book.pdf', { type: 'application/pdf' });
    const key = `new-variant-1_book.pdf_${pdfFile.size}`;
    const pdfEntries: ZipEntryInfo[] = [{ name: 'ページ 1', size: 0, pdfPage: 1 }];
    const zipContents = new Map<string, ZipEntryInfo[]>([[key, pdfEntries]]);
    const slot = makeSlot({ files: [pdfFile] });
    render(
      <NewVariantBody
        slot={slot}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        zipContents={zipContents}
        collapsedZips={new Set()}
        onZipToggle={vi.fn()}
        onSetThumbnail={vi.fn()}
      />
    );
    expect(screen.queryByText('0 B')).not.toBeInTheDocument();
  });
});
