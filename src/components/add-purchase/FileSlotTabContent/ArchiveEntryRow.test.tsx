import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetRowSwipeStoreForTest } from '../../../hooks/rowSwipeOpenStore';
import { ArchiveEntryRow } from './ArchiveEntryRow';

// thumbnailFile は常にサムネ画像本体（小サイズ）でなければならない不変条件を検証する。

vi.mock('@zip.js/zip.js', () => ({
  ZipReader: vi.fn().mockImplementation(function () {
    return {
      getEntries: vi.fn().mockResolvedValue([{ filename: 'page1.jpg', directory: false }]),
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

vi.mock('../../../utils/zipEntry', () => ({
  getZipEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' })),
  extractEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));

beforeEach(() => {
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn().mockReturnValue('blob:entry-preview'),
    revokeObjectURL: vi.fn()
  });
});

describe('ArchiveEntryRow — クリックで小 File が渡る', () => {
  it('画像エントリをクリックすると: onSetThumbnail 第1引数がアーカイブ本体でなく抽出 blob 由来の File', async () => {
    const archiveFile = new File(['BIGZIP_DATA_LARGE'], 'manga.cbz', { type: 'application/zip' });
    const entry = { name: 'page1.jpg', size: 100, directory: false };
    const onSetThumbnail = vi.fn();

    render(
      <ArchiveEntryRow
        archiveFile={archiveFile}
        entry={entry}
        isThumbnail={false}
        hasThumbnail={false}
        onSetThumbnail={onSetThumbnail}
      />
    );

    await userEvent.click(screen.getByTestId('entry-row'));
    await vi.waitFor(() => expect(onSetThumbnail).toHaveBeenCalled(), { timeout: 1000 });

    const [passedFile] = onSetThumbnail.mock.calls[0];
    expect(passedFile).not.toBe(archiveFile);
    expect(passedFile).toBeInstanceOf(File);
    // mock blob は 'img' (3バイト) — アーカイブ本体より小さい
    expect(passedFile.size).toBeLessThan(archiveFile.size);
    expect(passedFile.name).toBe('page1.jpg');
  });

  it('hasThumbnail=true のときシングルクリックは onSetThumbnail を呼ばない', async () => {
    const archiveFile = new File(['ZIP'], 'manga.cbz', { type: 'application/zip' });
    const entry = { name: 'page1.jpg', size: 100, directory: false };
    const onSetThumbnail = vi.fn();

    render(
      <ArchiveEntryRow
        archiveFile={archiveFile}
        entry={entry}
        isThumbnail={false}
        hasThumbnail={true}
        onSetThumbnail={onSetThumbnail}
      />
    );

    await userEvent.click(screen.getByTestId('entry-row'));
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });
});

describe('ArchiveEntryRow — タッチ端末', () => {
  beforeEach(() => {
    resetRowSwipeStoreForTest();
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(hover: none)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const archiveFile = new File(['ZIP'], 'manga.cbz', { type: 'application/zip' });
  const entry = { name: 'page1.jpg', size: 100, directory: false };
  const renderRow = (onSetThumbnail = vi.fn(), isThumbnail = false) =>
    render(
      <ArchiveEntryRow
        archiveFile={archiveFile}
        entry={entry}
        isThumbnail={isThumbnail}
        hasThumbnail={false}
        onSetThumbnail={onSetThumbnail}
      />
    );

  it('タップでは何もしない', async () => {
    const onSetThumbnail = vi.fn();
    renderRow(onSetThumbnail);
    await userEvent.click(screen.getByTestId('entry-row'));
    await userEvent.dblClick(screen.getByTestId('entry-row'));
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('サムネボタンで抽出して onSetThumbnail を呼ぶ', async () => {
    const onSetThumbnail = vi.fn();
    renderRow(onSetThumbnail);
    await userEvent.click(screen.getByRole('button', { name: 'サムネイルに設定 page1.jpg' }));
    await vi.waitFor(() => expect(onSetThumbnail).toHaveBeenCalled(), { timeout: 1000 });
  });

  it('サムネ済みのエントリにはボタンを出さない', () => {
    renderRow(vi.fn(), true);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
