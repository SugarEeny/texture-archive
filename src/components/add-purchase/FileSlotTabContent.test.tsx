import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { resetRowSwipeStoreForTest } from '../../hooks/rowSwipeOpenStore';
import { FileSlotTabContent } from './FileSlotTabContent';
import { FileSlot, ZipEntryInfo } from '../../utils/fileUtils';

vi.mock('@zip.js/zip.js', () => ({
  ZipReader: vi.fn().mockImplementation(function () {
    return {
      getEntries: vi.fn().mockResolvedValue([
        {
          filename: 'page1.jpg',
          directory: false,
          getData: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
        }
      ]),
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

const makeSlot = (files: File[] = [], overrides: Partial<FileSlot> = {}): FileSlot => ({
  id: 'main',
  type: 'main',
  files,
  label: 'main',
  contentTypeId: '',
  thumbnailFile: null,
  thumbnailPreview: '',
  isThumbnailManual: false,
  ...overrides
});

const defaultProps = {
  slot: makeSlot(),
  previewUrls: new Map<string, string>(),
  zipContents: new Map(),
  collapsedZips: new Set<string>(),
  onFileDrop: vi.fn(),
  onSetThumbnail: vi.fn(),
  onOpenFileModal: vi.fn(),
  onPreviewFile: vi.fn(),
  onRemoveFile: vi.fn(),
  onZipToggle: vi.fn(),
  onRemoveCollected: vi.fn()
};

describe('FileSlotTabContent', () => {
  it('ファイルがないときドロップゾーンが表示される', () => {
    render(<FileSlotTabContent {...defaultProps} slot={makeSlot([])} />);
    expect(screen.getByText('作品ファイルをドラッグ&ドロップ')).toBeInTheDocument();
  });

  it('ファイルがあるときファイル名が表示される', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    render(<FileSlotTabContent {...defaultProps} slot={makeSlot([file])} />);
    expect(screen.getByText('cover.jpg')).toBeInTheDocument();
  });

  it('ファイルサイズが表示される', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    render(<FileSlotTabContent {...defaultProps} slot={makeSlot([file])} />);
    expect(screen.getByText(/B$/)).toBeInTheDocument();
  });

  // thumbnailPreview は長寿命なスロット state に入るため、usePreviewUrls 所有の
  // URL（スロット切替・ページ離脱で revoke される）を流用してはいけない
  it('画像ファイルをシングルクリックすると独立 URL で onSetThumbnail が呼ばれる', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:preview']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file])}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    fireEvent.click(screen.getByText('cover.jpg').closest('[data-testid="file-row"]')!);
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:preview');
  });

  it('サムネイル設定済みの場合、単一クリックで変更されない', () => {
    const onSetThumbnail = vi.fn();
    const existing = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    const other = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:preview']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([other], { thumbnailFile: existing })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    fireEvent.click(screen.getByText('cover.jpg').closest('[data-testid="file-row"]')!);
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('サムネイル設定済みの場合、ダブルクリックで上書きできる', () => {
    const onSetThumbnail = vi.fn();
    const existing = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    const other = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:preview']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([other], { thumbnailFile: existing })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    fireEvent.dblClick(screen.getByText('cover.jpg').closest('[data-testid="file-row"]')!);
    expect(onSetThumbnail).toHaveBeenCalledWith(other, expect.any(String));
    expect(onSetThumbnail).not.toHaveBeenCalledWith(other, 'blob:preview');
  });

  it('動画ファイルをダブルクリックすると onOpenFileModal が呼ばれる', () => {
    const onOpenFileModal = vi.fn();
    const file = new File(['data'], 'video.mp4', { type: 'video/mp4' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file])}
        onOpenFileModal={onOpenFileModal}
      />
    );
    fireEvent.dblClick(screen.getByText('video.mp4').closest('[data-testid="file-row"]')!);
    expect(onOpenFileModal).toHaveBeenCalledWith('main', file);
  });

  it('画像ファイルのサムネイルアイコンをクリックすると onSetThumbnail が呼ばれる', () => {
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:preview']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file])}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    fireEvent.click(screen.getByTitle('サムネイルに設定'));
    expect(onSetThumbnail).toHaveBeenCalledWith(file, expect.any(String));
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:preview');
  });

  it('x ボタンをクリックすると onRemoveFile が呼ばれる', () => {
    const onRemoveFile = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([file])} onRemoveFile={onRemoveFile} />
    );
    fireEvent.click(screen.getByTitle('削除'));
    expect(onRemoveFile).toHaveBeenCalledWith('main', 0);
  });

  it('サムネイル未設定のとき最初の画像が自動でサムネイル固定される', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file])}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    // previewUrls 所有の URL ではなく独立生成した URL を渡すこと
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:auto');
  });

  it('variant スロットでも自動サムネイル設定が動く', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['v1_cover.jpg_4', 'blob:auto']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file], { id: 'v1', type: 'variant' })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    // previewUrls 所有の URL ではなく独立生成した URL を渡すこと
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:auto');
  });

  it('サムネイル設定済みのとき新しい画像で onPreviewFile は呼ばれない', () => {
    const onPreviewFile = vi.fn();
    const existing = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    const newFile = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([newFile], { thumbnailFile: existing })}
        previewUrls={previewUrls}
        onPreviewFile={onPreviewFile}
      />
    );
    expect(onPreviewFile).not.toHaveBeenCalled();
  });

  it('thumbnailFile と一致するファイル行に bg-primary/10 クラスが付かない', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const { container } = render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([file], { thumbnailFile: file })} />
    );
    const row = container.querySelector('[data-testid="file-row"]');
    expect(row?.className).not.toContain('bg-primary/10');
  });

  it('thumbnailFile と一致する行に thumbnail-inline-icon が表示される', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([file], { thumbnailFile: file })} />
    );
    expect(screen.getByTestId('thumbnail-inline-icon')).toBeInTheDocument();
  });

  it('thumbnailFile と一致する行に thumbnail-locked-icon は表示されない', () => {
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const { container } = render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([file], { thumbnailFile: file })} />
    );
    expect(container.querySelector('[data-testid="thumbnail-locked-icon"]')).toBeNull();
  });

  it('CBZファイルを含むスロットで archive-header が表示される', () => {
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    render(<FileSlotTabContent {...defaultProps} slot={makeSlot([cbz])} />);
    expect(screen.getByTestId('archive-header')).toBeInTheDocument();
    expect(screen.getByText('comic.cbz')).toBeInTheDocument();
  });

  it('zipContents にエントリがあるとき entry-row が表示される', () => {
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [
      { name: 'page1.jpg', size: 1000 },
      { name: 'page2.jpg', size: 2000 }
    ];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    // thumbnailFile を設定して auto-thumbnail effect の非同期チェーンが後続テストに漏れないようにする
    const existingThumbnail = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: existingThumbnail })}
        zipContents={zipContents}
      />
    );
    expect(screen.getAllByTestId('entry-row')).toHaveLength(2);
    expect(screen.getByText('page1.jpg')).toBeInTheDocument();
    expect(screen.getByText('page2.jpg')).toBeInTheDocument();
  });

  it('thumbnailEntryName が一致するエントリに thumbnail-inline-icon が表示される', () => {
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: cbz, thumbnailEntryName: 'page1.jpg' })}
        zipContents={zipContents}
      />
    );
    expect(screen.getByTestId('thumbnail-inline-icon')).toBeInTheDocument();
  });

  it('thumbnailEntryName が一致するエントリに thumbnail-locked-icon は表示されない', () => {
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    const { container } = render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: cbz, thumbnailEntryName: 'page1.jpg' })}
        zipContents={zipContents}
      />
    );
    expect(container.querySelector('[data-testid="thumbnail-locked-icon"]')).toBeNull();
  });

  it('CBZがあるときドロップを受け付けない', () => {
    const onFileDrop = vi.fn();
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const { container } = render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([cbz])} onFileDrop={onFileDrop} />
    );
    const dropTarget = container.firstChild as HTMLElement;
    const newFile = new File(['data'], 'extra.jpg', { type: 'image/jpeg' });
    fireEvent.drop(dropTarget, { dataTransfer: { files: [newFile] } });
    expect(onFileDrop).not.toHaveBeenCalled();
  });

  it('CBZエントリの最初の画像が自動でサムネイルに設定される', async () => {
    const onSetThumbnail = vi.fn();
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz])}
        zipContents={zipContents}
        onSetThumbnail={onSetThumbnail}
      />
    );
    await waitFor(() => {
      expect(onSetThumbnail).toHaveBeenCalledWith(cbz, expect.any(String), 'page1.jpg');
    });
  });

  it('スロットが空になった後に再ドロップすると auto-selection が動く', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:cover']]);
    // ファイルあり・サムネイル設定済みでマウント
    const { rerender } = render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file], { thumbnailFile: file })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    // スロット空 + サムネイルクリア
    rerender(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([], { thumbnailFile: null })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    // 再ドロップ
    rerender(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file], { thumbnailFile: null })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    // previewUrls 所有の URL ではなく独立生成した URL を渡すこと
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    expect(onSetThumbnail).not.toHaveBeenCalledWith(file, 'blob:cover');
  });

  it('thumbnailFile が null になっても他ファイルの auto-selection は起動しない', () => {
    const onSetThumbnail = vi.fn();
    const existing = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    const other = new File(['data'], 'other.jpg', { type: 'image/jpeg' });
    // 初期は previewUrls 空（effect が other.jpg を処理しない状態で開始）
    const { rerender } = render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([other], { thumbnailFile: existing })}
        previewUrls={new Map()}
        onSetThumbnail={onSetThumbnail}
      />
    );
    // thumbnailFile=null + previewUrls 追加で effect を再トリガー
    rerender(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([other], { thumbnailFile: null })}
        previewUrls={new Map([['main_other.jpg_4', 'blob:other']])}
        onSetThumbnail={onSetThumbnail}
      />
    );
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('isThumbnailManual=true のとき、ファイル追加しても onSetThumbnail が呼ばれない', () => {
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const previewUrls = new Map([['main_cover.jpg_4', 'blob:auto']]);
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file], { isThumbnailManual: true })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('collapsedZips が空のときアーカイブエントリが表示される（デフォルト展開）', () => {
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    const existingThumbnail = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: existingThumbnail })}
        zipContents={zipContents}
        collapsedZips={new Set()}
      />
    );
    expect(screen.getAllByTestId('entry-row')).toHaveLength(1);
  });

  it('collapsedZips にキーがあるときアーカイブエントリが非表示になる', () => {
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    const existingThumbnail = new File(['x'], 'existing.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: existingThumbnail })}
        zipContents={zipContents}
        collapsedZips={new Set(['main_comic.cbz_4'])}
      />
    );
    expect(screen.queryAllByTestId('entry-row')).toHaveLength(0);
  });

  it('アーカイブヘッダーをクリックすると onZipToggle がキーで呼ばれる', () => {
    const onZipToggle = vi.fn();
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([cbz])} onZipToggle={onZipToggle} />
    );
    fireEvent.click(screen.getByTestId('archive-header'));
    expect(onZipToggle).toHaveBeenCalledWith('main_comic.cbz_4');
  });

  // 以下2テストは非同期チェーンの漏洩防止のため末尾に配置
  it('画像エントリをダブルクリックすると onSetThumbnail が呼ばれる', async () => {
    const onSetThumbnail = vi.fn();
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    const existingThumbnail = new File(['x'], 'other.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: existingThumbnail })}
        zipContents={zipContents}
        onSetThumbnail={onSetThumbnail}
      />
    );
    fireEvent.dblClick(screen.getByTestId('entry-row'));
    await waitFor(() => {
      expect(onSetThumbnail).toHaveBeenCalledWith(cbz, expect.any(String), 'page1.jpg');
    });
  });

  it('CBZエントリ: サムネイル設定済みの場合、単一クリックで変更されない', async () => {
    const onSetThumbnail = vi.fn();
    const cbz = new File(['data'], 'comic.cbz', { type: 'application/zip' });
    const entries: ZipEntryInfo[] = [{ name: 'page1.jpg', size: 1000 }];
    const zipContents = new Map([['main_comic.cbz_4', entries]]);
    const existingThumbnail = new File(['x'], 'other.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([cbz], { thumbnailFile: existingThumbnail })}
        zipContents={zipContents}
        onSetThumbnail={onSetThumbnail}
      />
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('entry-row'));
      for (let i = 0; i < 8; i++) await Promise.resolve();
    });
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });
});

describe('FileSlotTabContent — タッチ端末', () => {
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
  const previewUrls = new Map([
    ['main_cover.jpg_4', 'blob:preview'],
    ['main_clip.mp4_4', 'blob:video']
  ]);

  it('画像のタップではサムネイルにならない', () => {
    const onSetThumbnail = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file], { thumbnailFile: new File(['t'], 't.jpg') })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
      />
    );
    fireEvent.click(screen.getByTestId('file-row'));
    fireEvent.doubleClick(screen.getByTestId('file-row'));
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('動画のタップで onOpenFileModal が呼ばれる（ダブルタップでは何もしない）', () => {
    const onOpenFileModal = vi.fn();
    const file = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file])}
        onOpenFileModal={onOpenFileModal}
      />
    );
    fireEvent.doubleClick(screen.getByTestId('file-row'));
    expect(onOpenFileModal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('file-row'));
    expect(onOpenFileModal).toHaveBeenCalledWith('main', file);
  });

  it('種類ごとのボタン: 画像 = サムネ + 削除 / サムネ済みの画像 = 削除 / 動画 = 再生 + 削除', () => {
    const img = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    const vid = new File(['data'], 'clip.mp4', { type: 'video/mp4' });
    const { rerender } = render(
      <FileSlotTabContent {...defaultProps} slot={makeSlot([img])} previewUrls={previewUrls} />
    );
    expect(screen.getByRole('button', { name: 'サムネイルに設定 cover.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '削除 cover.jpg' })).toBeInTheDocument();
    rerender(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([img], { thumbnailFile: img })}
        previewUrls={previewUrls}
      />
    );
    expect(screen.queryByRole('button', { name: 'サムネイルに設定 cover.jpg' })).toBeNull();
    expect(screen.getByRole('button', { name: '削除 cover.jpg' })).toBeInTheDocument();
    rerender(<FileSlotTabContent {...defaultProps} slot={makeSlot([vid])} />);
    expect(screen.getByRole('button', { name: '再生 clip.mp4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '削除 clip.mp4' })).toBeInTheDocument();
    expect(screen.queryByTitle('削除')).toBeNull();
  });

  it('サムネボタンで onSetThumbnail（独立 URL）/ 削除ボタンで onRemoveFile', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:independent');
    const onSetThumbnail = vi.fn();
    const onRemoveFile = vi.fn();
    const file = new File(['data'], 'cover.jpg', { type: 'image/jpeg' });
    render(
      <FileSlotTabContent
        {...defaultProps}
        slot={makeSlot([file], { thumbnailFile: new File(['t'], 't.jpg') })}
        previewUrls={previewUrls}
        onSetThumbnail={onSetThumbnail}
        onRemoveFile={onRemoveFile}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'サムネイルに設定 cover.jpg' }));
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:independent');
    fireEvent.click(screen.getByRole('button', { name: '削除 cover.jpg' }));
    expect(onRemoveFile).toHaveBeenCalledWith('main', 0);
  });
});
