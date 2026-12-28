import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileListRow } from './FileListRow';
import { buildPickerRows } from './buildPickerRows';
import type { PickerRow, PickerSource } from './pickerTypes';

vi.mock('../../services/api', () => ({
  api: {
    getVideoFrameUrl: vi.fn((id: number, idx: number, ms: number) => `/f/${id}/${idx}/${ms}`),
    getContentPageUrl: vi.fn((id: number, page: number) => `/c/${id}/p/${page}`)
  }
}));

beforeEach(() => {
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
});

const file = (name: string, size = 2048) => {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
const rowsOf = (o: Partial<PickerSource>) =>
  buildPickerRows({ slotId: 's', localFiles: [], zipContents: new Map(), ...o }, null, '');

function setup(row: PickerRow, over: Partial<React.ComponentProps<typeof FileListRow>> = {}) {
  const handlers = {
    onSelect: vi.fn(),
    onEnter: vi.fn(),
    onDoubleClick: vi.fn(),
    onRemove: vi.fn()
  };
  render(
    <FileListRow
      row={row}
      selected={false}
      current={false}
      isNew={false}
      removable={false}
      videoOffsetMs={3000}
      {...handlers}
      {...over}
    />
  );
  return handlers;
}

describe('FileListRow', () => {
  it('名前とサイズを出し、高さは 44px 固定', () => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    setup(row);
    expect(screen.getByText('a.jpg')).toBeInTheDocument();
    expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    expect(screen.getByRole('option')).toHaveStyle({ height: '44px' });
  });

  it('クリックで onSelect(key)・ダブルクリックで onDoubleClick(row)', async () => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    const h = setup(row);
    await userEvent.dblClick(screen.getByRole('option'));
    expect(h.onSelect).toHaveBeenCalledWith(row.key);
    expect(h.onDoubleClick).toHaveBeenCalledWith(row);
  });

  it('選択行は bg-primary-soft text-primary・aria-selected', () => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    setup(row, { selected: true });
    const el = screen.getByRole('option');
    expect(el).toHaveAttribute('aria-selected', 'true');
    expect(el.className).toContain('bg-primary-soft');
    expect(el.className).toContain('text-primary');
    expect(el.className).not.toMatch(/border|ring|outline/);
  });

  it('未選択のホバーは bg-accent（半透明を使わない）', () => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    setup(row);
    expect(screen.getByRole('option').className).toContain('hover:bg-accent');
    expect(screen.getByRole('option').className).not.toMatch(/accent\//);
  });

  it('現在のサムネイル・新規の表示', () => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    setup(row, { current: true, isNew: true });
    expect(screen.getByText('現在のサムネイル')).toBeInTheDocument();
    expect(screen.getByText('新規')).toBeInTheDocument();
  });

  it('削除ボタンは選択行かつ removable の時だけ。押しても行は選択されない', async () => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    const h = setup(row, { selected: true, removable: true });
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(h.onRemove).toHaveBeenCalledWith(row);
    expect(h.onSelect).not.toHaveBeenCalled();
  });

  it.each([
    ['未選択', { selected: false, removable: true }],
    ['removable でない', { selected: true, removable: false }]
  ])('削除ボタンは出ない（%s）', (_n, over) => {
    const [row] = rowsOf({ localFiles: [file('a.jpg')] });
    setup(row, over);
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('サーバー側の行（既存の動画）は removable でも削除ボタンを出さない', () => {
    // 消せるのは手元のファイルだけ（removeRow も local-file / local-archive しか受け付けない）
    const [row] = rowsOf({
      serverVideos: {
        contentId: 1,
        files: [
          { fileIndex: 0, fileName: 'v.mp4', length: 60_000, fileSize: 10 } as NonNullable<
            PickerSource['serverVideos']
          >['files'][number]
        ]
      }
    });
    setup(row, { selected: true, removable: true });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('書庫の行: 件数 · サイズを出し、押すと中へ入る（選択はしない）', async () => {
    const [row] = rowsOf({
      serverArchives: [
        { contentId: 1, fileName: 'a.cbz', entries: [{ name: 'p1.jpg', size: 1, page: 1 }] }
      ]
    });
    const h = setup(row);
    expect(screen.getByText('1 ページ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option'));
    expect(h.onEnter).toHaveBeenCalledWith(row.key);
    expect(h.onSelect).not.toHaveBeenCalled();
  });

  it('サムネ: 画像は previewUrl・サーバー動画はフレーム URL（長さの半分にクランプ）', () => {
    const [img] = rowsOf({ localFiles: [file('a.jpg')] });
    const { unmount } = render(
      <FileListRow
        row={img}
        selected={false}
        current={false}
        isNew={false}
        removable={false}
        previewUrl='blob:pre'
        videoOffsetMs={3000}
        onSelect={vi.fn()}
        onEnter={vi.fn()}
        onDoubleClick={vi.fn()}
        onRemove={vi.fn()}
      />
    );
    expect(document.querySelector('img')).toHaveAttribute('src', 'blob:pre');
    unmount();

    const [vid] = rowsOf({
      serverVideos: {
        contentId: 4,
        files: [{ fileIndex: 1, fileName: 'v.mp4', length: 1000, fileSize: 1 }]
      }
    });
    render(
      <FileListRow
        row={vid}
        selected={false}
        current={false}
        isNew={false}
        removable={false}
        videoOffsetMs={3000}
        onSelect={vi.fn()}
        onEnter={vi.fn()}
        onDoubleClick={vi.fn()}
        onRemove={vi.fn()}
      />
    );
    // 長さ 1 秒 → 半分にクランプ
    expect(document.querySelector('img')).toHaveAttribute('src', '/f/4/1/500');
  });

  it('音声・その他の行は画像でなくアイコン', () => {
    const [row] = rowsOf({ localFiles: [file('a.mp3')] });
    setup(row);
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('svg')).not.toBeNull();
  });
});
