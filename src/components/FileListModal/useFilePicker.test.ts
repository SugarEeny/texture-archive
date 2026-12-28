import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { useFilePicker } from './useFilePicker';
import { localArchiveContentKey } from './buildPickerRows';
import type { PickerSource } from './pickerTypes';

vi.mock('../../utils/zipEntry', () => ({
  extractEntryBlob: vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }))
}));
vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: vi.fn((id: number, page: number) => `/c/${id}/p/${page}`),
    getVideoFrameUrl: vi.fn((id: number, idx: number, ms: number) => `/f/${id}/${idx}/${ms}`)
  }
}));

const file = (name: string) => new File(['x'], name);
let seq = 0;
beforeEach(() => {
  vi.clearAllMocks();
  seq = 0;
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => `blob:n${++seq}`),
    revokeObjectURL: vi.fn()
  });
});

function setup(source: PickerSource, extra: Partial<Parameters<typeof useFilePicker>[0]> = {}) {
  const onPick = vi.fn();
  const onClose = vi.fn();
  const hook = renderHook(
    (p: { isOpen: boolean }) =>
      useFilePicker({ isOpen: p.isOpen, source, onPick, onClose, ...extra }),
    { initialProps: { isOpen: true } }
  );
  return { onPick, onClose, ...hook };
}
const src = (o: Partial<PickerSource> = {}): PickerSource => ({
  slotId: 's',
  localFiles: [],
  zipContents: new Map(),
  ...o
});
const keyEvent = (key: string) => ({ key, preventDefault: vi.fn() }) as unknown as KeyboardEvent;

describe('useFilePicker', () => {
  it('開いた時の初期選択は先頭のサムネにできる行', () => {
    const { result } = setup(src({ localFiles: [file('a.jpg'), file('b.jpg')] }));
    expect(result.current.selectedRow?.name).toBe('a.jpg');
    expect(result.current.subject).toMatchObject({ kind: 'file' });
  });

  it('上下キーで pickable な行を渡り preventDefault する', () => {
    const { result } = setup(src({ localFiles: [file('a.jpg'), file('b.txt'), file('c.jpg')] }));
    const e = keyEvent('ArrowDown');
    act(() => result.current.handleKeyDown(e));
    expect(result.current.selectedRow?.name).toBe('c.jpg');
    expect(e.preventDefault).toHaveBeenCalled();
    act(() => result.current.handleKeyDown(keyEvent('ArrowUp')));
    expect(result.current.selectedRow?.name).toBe('a.jpg');
  });

  it('他のキーは無視', () => {
    const { result } = setup(src({ localFiles: [file('a.jpg'), file('c.jpg')] }));
    const e = keyEvent('Enter');
    act(() => result.current.handleKeyDown(e));
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(result.current.selectedRow?.name).toBe('a.jpg');
  });

  it('openPreview は選択して pane を preview へ・showList で戻る', () => {
    const { result } = setup(src({ localFiles: [file('a.jpg'), file('b.jpg')] }));
    const key = result.current.rows[1].key;
    act(() => result.current.openPreview(key));
    expect(result.current.state).toMatchObject({ selectedKey: key, pane: 'preview' });
    act(() => result.current.showList());
    expect(result.current.state.pane).toBe('list');
  });

  it('絞り込み: query で rows が減り、書庫の出入りで空に戻る・選択は保持', async () => {
    const zip = file('book.cbz');
    const zipContents = new Map([
      [
        localArchiveContentKey('s', zip),
        [
          { name: 'p1.jpg', size: 1 },
          { name: 'p2.jpg', size: 1 }
        ]
      ]
    ]);
    const { result } = setup(src({ localFiles: [zip, file('z.jpg')], zipContents }));
    const archiveKey = result.current.rows.find((r) => r.kind === 'local-archive')!.key;
    act(() => result.current.enterArchive(archiveKey));
    act(() => result.current.setQuery('p2'));
    expect(result.current.rows.map((r) => r.name)).toEqual(['p2.jpg']);
    act(() => result.current.selectRow(result.current.rows[0].key));
    act(() => result.current.exitArchive());
    expect(result.current.state).toMatchObject({ containerKey: null, query: '' });
    // 出ても選択（書庫の中のエントリ）は残る
    expect(result.current.selectedRow?.name).toBe('p2.jpg');
    await waitFor(() => expect(result.current.entryPreview.status).toBe('ready'));
  });

  it('pick: 画像を設定して onPick → onClose', async () => {
    const f = file('a.jpg');
    const { result, onPick, onClose } = setup(src({ localFiles: [f] }));
    let ok = false;
    await act(async () => {
      ok = await result.current.pick();
    });
    expect(ok).toBe(true);
    expect(onPick).toHaveBeenCalledWith({ kind: 'file', file: f, previewUrl: 'blob:n1' });
    expect(onClose).toHaveBeenCalled();
  });

  it('pick: サーバー動画は video 要素の currentTime から serverFrame', async () => {
    const { result, onPick } = setup(
      src({
        serverVideos: {
          contentId: 4,
          files: [{ fileIndex: 1, fileName: 'v.mp4', length: 1000, fileSize: 1 }]
        }
      })
    );
    result.current.videoRef.current = { currentTime: 2.5 } as HTMLVideoElement;
    await act(async () => {
      await result.current.pick();
    });
    expect(onPick).toHaveBeenCalledWith({
      kind: 'serverFrame',
      fileIndex: 1,
      ms: 2500,
      previewUrl: '/f/4/1/2500'
    });
  });

  it('pick: videoFpsRef の fps があればサーバー動画の ms を表示中フレームの先頭にそろえる', async () => {
    const { result, onPick } = setup(
      src({
        serverVideos: {
          contentId: 4,
          files: [{ fileIndex: 1, fileName: 'v.mp4', length: 1000, fileSize: 1 }]
        }
      })
    );
    result.current.videoRef.current = { currentTime: 0.1234 } as HTMLVideoElement;
    result.current.videoFpsRef.current = 30;
    await act(async () => {
      await result.current.pick();
    });
    expect(onPick).toHaveBeenCalledWith({
      kind: 'serverFrame',
      fileIndex: 1,
      ms: 100,
      previewUrl: '/f/4/1/100'
    });
  });

  it('pick: 選択なし / 50MB 超は何も渡さず false', async () => {
    const big = file('big.png');
    Object.defineProperty(big, 'size', { value: 60 * 1024 * 1024 });
    const { result, onPick, onClose } = setup(src({ localFiles: [big] }));
    expect(result.current.pickability).toMatchObject({ ok: false });
    let ok = true;
    await act(async () => {
      ok = await result.current.pick();
    });
    expect(ok).toBe(false);
    expect(onPick).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('pickRow（ダブルクリック）: 画像は即設定して閉じる・動画は選択だけ', async () => {
    const { result, onPick, onClose } = setup(src({ localFiles: [file('a.jpg'), file('b.mp4')] }));
    const video = result.current.rows.find((r) => r.name === 'b.mp4')!;
    act(() => result.current.pickRow(video));
    expect(result.current.selectedRow?.name).toBe('b.mp4');
    expect(onPick).not.toHaveBeenCalled();
    const image = result.current.rows.find((r) => r.name === 'a.jpg')!;
    await act(async () => result.current.pickRow(image));
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
  });

  it('pickRow: 書庫の行は何もしない', () => {
    const zip = file('a.cbz');
    const { result, onPick } = setup(src({ localFiles: [zip, file('b.jpg')] }));
    const archive = result.current.rows.find((r) => r.kind === 'local-archive')!;
    act(() => result.current.pickRow(archive));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('isCurrentSelected: current と一致すれば true', () => {
    const f = file('a.jpg');
    const { result } = setup(src({ localFiles: [f] }), { current: { file: f } });
    expect(result.current.isCurrentSelected).toBe(true);
  });

  it('removeRow: onRemoveLocalFile に localFiles の添字を渡す（書庫の中のエントリは無視）', () => {
    const onRemoveLocalFile = vi.fn();
    const files = [file('a.jpg'), file('b.jpg')];
    const { result } = setup(src({ localFiles: files }), { onRemoveLocalFile });
    act(() => result.current.removeRow(result.current.rows[1]));
    expect(onRemoveLocalFile).toHaveBeenCalledWith(1);
  });

  it('removeRow: onRemoveLocalFile が無ければ何もしない', () => {
    const { result } = setup(src({ localFiles: [file('a.jpg')] }));
    expect(() => act(() => result.current.removeRow(result.current.rows[0]))).not.toThrow();
  });

  it('閉じて開き直すと状態を初期化する', () => {
    const { result, rerender } = setup(src({ localFiles: [file('a.jpg'), file('b.jpg')] }));
    act(() => result.current.setQuery('b'));
    act(() => result.current.openPreview(result.current.rows[0].key));
    rerender({ isOpen: false });
    rerender({ isOpen: true });
    expect(result.current.state).toMatchObject({ query: '', pane: 'list' });
    expect(result.current.selectedRow?.name).toBe('a.jpg');
  });

  it('操作関数は再レンダーしても参照が変わらない', () => {
    const { result, rerender } = setup(src({ localFiles: [file('a.jpg')] }));
    const before = result.current;
    rerender({ isOpen: true });
    for (const k of [
      'selectRow',
      'openPreview',
      'pickRow',
      'enterArchive',
      'exitArchive',
      'setQuery',
      'showList',
      'showPreview',
      'removeRow'
    ] as const) {
      expect(result.current[k]).toBe(before[k]);
    }
  });
});
