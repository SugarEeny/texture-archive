import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { api } from '../services/api';
import { useComicInfoWrite } from './useComicInfoWrite';

vi.mock('../services/api');

const WRITTEN_RESULT = {
  status: 'written' as const,
  writtenHash: 'a'.repeat(64),
  writtenAt: '2024-03-08T00:00:00.000Z',
  fileSize: 1234,
  existingBefore: 'none' as const
};

beforeEach(() => {
  vi.mocked(api.writeComicInfo).mockReset();
});

describe('useComicInfoWrite', () => {
  it('begin() で confirm へ進む', () => {
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    expect(result.current.phase).toBe('idle');
    act(() => result.current.begin());
    expect(result.current.phase).toBe('confirm');
  });

  it('cancel() で idle へ戻り、チェックも戻る', () => {
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    act(() => result.current.begin());
    act(() => result.current.setOverwriteForeign(true));
    expect(result.current.overwriteForeign).toBe(true);
    act(() => result.current.cancel());
    expect(result.current.phase).toBe('idle');
    expect(result.current.overwriteForeign).toBe(false);
  });

  it('idle で write() しても API を呼ばない', () => {
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    act(() => result.current.write());
    expect(api.writeComicInfo).not.toHaveBeenCalled();
    expect(result.current.phase).toBe('idle');
  });

  it('confirm から write() すると writing → done になり onWritten が呼ばれる', async () => {
    vi.mocked(api.writeComicInfo).mockResolvedValue(WRITTEN_RESULT);
    const onWritten = vi.fn();
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten }));
    act(() => result.current.begin());
    act(() => result.current.write());
    expect(result.current.phase).toBe('writing');
    await waitFor(() => expect(result.current.phase).toBe('done'));
    expect(result.current.result).toEqual(WRITTEN_RESULT);
    expect(onWritten).toHaveBeenCalledTimes(1);
    expect(api.writeComicInfo).toHaveBeenCalledWith(1, { overwriteForeign: false });
  });

  it('overwriteForeign を付けて write() する', async () => {
    vi.mocked(api.writeComicInfo).mockResolvedValue(WRITTEN_RESULT);
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    act(() => result.current.begin());
    act(() => result.current.setOverwriteForeign(true));
    act(() => result.current.write());
    await waitFor(() => expect(result.current.phase).toBe('done'));
    expect(api.writeComicInfo).toHaveBeenCalledWith(1, { overwriteForeign: true });
  });

  it('skipped-foreign が返ったら confirm に戻り notice を出す（onWritten は呼ばない）', async () => {
    vi.mocked(api.writeComicInfo).mockResolvedValue({ status: 'skipped-foreign' });
    const onWritten = vi.fn();
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten }));
    act(() => result.current.begin());
    act(() => result.current.write());
    await waitFor(() => expect(result.current.phase).toBe('confirm'));
    expect(result.current.notice).toBe(
      '他のツールの ComicInfo.xml があるためスキップしました。上書きするにはチェックを入れてください'
    );
    expect(onWritten).not.toHaveBeenCalled();
  });

  it('失敗したら error になり文言を持つ', async () => {
    vi.mocked(api.writeComicInfo).mockRejectedValue(new Error('サーバーで失敗しました'));
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    act(() => result.current.begin());
    act(() => result.current.write());
    await waitFor(() => expect(result.current.phase).toBe('error'));
    expect(result.current.error).toBe('サーバーで失敗しました');
  });

  it('reset() で done から idle に戻る', async () => {
    vi.mocked(api.writeComicInfo).mockResolvedValue(WRITTEN_RESULT);
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    act(() => result.current.begin());
    act(() => result.current.write());
    await waitFor(() => expect(result.current.phase).toBe('done'));
    act(() => result.current.reset());
    expect(result.current.phase).toBe('idle');
  });

  it('reset() で error から idle に戻る', async () => {
    vi.mocked(api.writeComicInfo).mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useComicInfoWrite(1, { onWritten: vi.fn() }));
    act(() => result.current.begin());
    act(() => result.current.write());
    await waitFor(() => expect(result.current.phase).toBe('error'));
    act(() => result.current.reset());
    expect(result.current.phase).toBe('idle');
    expect(result.current.error).toBeNull();
  });
});
