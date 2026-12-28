import { forwardRef, useImperativeHandle, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileListModal } from './FileListModal';
import { localArchiveContentKey } from './FileListModal/buildPickerRows';

// 部品ごとの振る舞いは FileListModal/ 配下のテストが持つ。ここは外枠（UnifiedModal・source / current の安定化）と
// 呼び出し側から見た受け渡しだけを確かめる

vi.mock('react-virtuoso', () => ({
  Virtuoso: forwardRef(function V(
    {
      data,
      itemContent,
      context,
      components
    }: {
      data: unknown[];
      itemContent: (i: number, item: unknown, ctx: unknown) => React.ReactNode;
      context: unknown;
      components: { List: React.ComponentType<{ children: React.ReactNode }> };
    },
    ref
  ) {
    useImperativeHandle(ref, () => ({ scrollIntoView: vi.fn() }));
    const List = components.List;
    return (
      <List>
        {data.map((item, i) => (
          <div key={i}>{itemContent(i, item, context)}</div>
        ))}
      </List>
    );
  })
}));
vi.mock('../utils/zipEntry', () => ({
  extractEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));
vi.mock('../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn(() => new Promise(() => {})),
    getVideoFrameUrl: vi.fn(() => '/f'),
    getContentPageUrl: vi.fn((id: number, p: number) => `/c/${id}/p/${p}`)
  }
}));

let urlSeq = 0;
beforeEach(() => {
  vi.clearAllMocks();
  urlSeq = 0;
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => `blob:${++urlSeq}`),
    revokeObjectURL: vi.fn()
  });
});

const file = (name: string) => new File(['x'], name);

describe('FileListModal', () => {
  it('isOpen=false なら何も描画しない', () => {
    render(
      <FileListModal
        isOpen={false}
        onClose={vi.fn()}
        source={{ slotId: 's', localFiles: [file('a.jpg')], zipContents: new Map() }}
      />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('開くと「ファイル一覧」の見出しと行が出る', () => {
    render(
      <FileListModal
        isOpen
        onClose={vi.fn()}
        source={{ slotId: 's', localFiles: [file('a.jpg'), file('b.png')], zipContents: new Map() }}
      />
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('ファイル一覧')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('SP では UnifiedModal の外枠の余白から抜け出して全画面になる', () => {
    render(
      <FileListModal
        isOpen
        onClose={vi.fn()}
        source={{ slotId: 's', localFiles: [file('a.jpg')], zipContents: new Map() }}
      />
    );
    const content = screen.getByTestId('unified-modal-content');
    expect(content.className).toContain('max-sm:fixed');
    expect(content.className).toContain('max-sm:h-[var(--app-height)]');
  });

  it('呼び出し側が毎回 source / current を作り直しても、選択が初期化されない', async () => {
    // 親が再描画のたびに新しい source を渡しても、行の組み直しや選択のリセットが起きないこと
    const files = [file('a.jpg'), file('b.jpg')];
    const zipContents = new Map();
    function Parent() {
      const [, setTick] = useState(0);
      return (
        <>
          <button type='button' onClick={() => setTick((t) => t + 1)}>
            再描画
          </button>
          <FileListModal
            isOpen
            onClose={vi.fn()}
            source={{ slotId: 's', localFiles: files, zipContents }}
            current={{ file: null }}
          />
        </>
      );
    }
    render(<Parent />);
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByText('b.jpg'));
    expect(within(dialog).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');

    // モーダルの背面は pointer-events が止まるので、親の再描画は fireEvent で起こす
    fireEvent.click(screen.getByRole('button', { name: '再描画', hidden: true }));
    expect(within(dialog).getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
  });

  it('zip のエントリを選ぶと、展開した画像と新しい URL とエントリ名が onPick に渡り閉じる', async () => {
    const zip = file('book.cbz');
    const zipContents = new Map([
      [
        localArchiveContentKey('s', zip),
        [
          { name: '002.jpg', size: 10 },
          { name: '001.jpg', size: 10 }
        ]
      ]
    ]);
    const onPick = vi.fn();
    const onClose = vi.fn();
    render(
      <FileListModal
        isOpen
        onClose={onClose}
        source={{ slotId: 's', localFiles: [zip], zipContents }}
        onPick={onPick}
      />
    );
    // 書庫 1 つだけなら中から開き、自然順の先頭（001.jpg）が選ばれている
    const button = await screen.findByRole('button', { name: 'サムネイルに設定して閉じる' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);

    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    const choice = onPick.mock.calls[0][0];
    expect(choice.kind).toBe('file');
    expect(choice.entryName).toBe('001.jpg');
    expect(choice.file).not.toBe(zip);
    expect(choice.previewUrl).toMatch(/^blob:/);
    expect(onClose).toHaveBeenCalled();
  });

  it('current のエントリ名が一致する行に「現在のサムネイル」が出る', () => {
    render(
      <FileListModal
        isOpen
        onClose={vi.fn()}
        source={{
          slotId: 's',
          localFiles: [],
          zipContents: new Map(),
          serverArchives: [
            {
              contentId: 1,
              fileName: 'book.cbz',
              entries: [
                { name: '001.jpg', size: 1, page: 1 },
                { name: '002.jpg', size: 1, page: 2 }
              ]
            }
          ]
        }}
        current={{ entryName: '002.jpg' }}
      />
    );
    const options = screen.getAllByRole('option');
    expect(within(options[0]).queryByText(/現在のサムネイル/)).not.toBeInTheDocument();
    expect(within(options[1]).getByText(/現在のサムネイル/)).toBeInTheDocument();
  });

  it('onRemoveLocalFile を渡さなければ削除ボタンを出さない（編集ページの既存スロット）', () => {
    render(
      <FileListModal
        isOpen
        onClose={vi.fn()}
        source={{ slotId: 's', localFiles: [file('a.jpg')], zipContents: new Map() }}
      />
    );
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });
});
