import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useVideoTrackNav } from './useVideoTrackNav';

type Params = Parameters<typeof useVideoTrackNav>[0];

const setup = (over: Partial<Params> = {}) => {
  const seek = vi.fn();
  const setSearchParams = vi.fn();
  const params: Params = {
    fileCount: 1,
    fileIndex: 0,
    currentTime: 0,
    duration: 100,
    seek,
    searchParams: new URLSearchParams(),
    setSearchParams,
    ...over
  };
  const { result } = renderHook(() => useVideoTrackNav(params));
  return { result, seek, setSearchParams };
};

describe('useVideoTrackNav', () => {
  describe('単体動画 (fileCount=1)', () => {
    it('onPrev は先頭(0)へ seek、onNext は末尾(duration)へ seek', () => {
      const { result, seek } = setup({ fileCount: 1, currentTime: 42, duration: 100 });
      result.current.onPrev();
      expect(seek).toHaveBeenCalledWith(0);
      result.current.onNext();
      expect(seek).toHaveBeenCalledWith(100);
    });

    it('ラベルは 頭出し / 末尾へ、nextDisabled=false', () => {
      const { result } = setup({ fileCount: 1 });
      expect(result.current.prevLabel).toBe('頭出し');
      expect(result.current.nextLabel).toBe('末尾へ');
      expect(result.current.nextDisabled).toBe(false);
    });
  });

  describe('複数ファイル動画 (fileCount>1)', () => {
    it('ラベルは 前へ / 次へ', () => {
      const { result } = setup({ fileCount: 3, fileIndex: 1 });
      expect(result.current.prevLabel).toBe('前へ');
      expect(result.current.nextLabel).toBe('次へ');
    });

    it('先頭付近でないとき onPrev は現在動画の先頭へ seek（ファイル切替しない）', () => {
      const { result, seek, setSearchParams } = setup({
        fileCount: 3,
        fileIndex: 1,
        currentTime: 30
      });
      result.current.onPrev();
      expect(seek).toHaveBeenCalledWith(0);
      expect(setSearchParams).not.toHaveBeenCalled();
    });

    it('先頭付近(≤3s)で onPrev は前のファイルへ切替（file-1 / restart=1 / t 削除 / replace）', () => {
      const sp = new URLSearchParams('file=1&t=30000');
      const { result, seek, setSearchParams } = setup({
        fileCount: 3,
        fileIndex: 1,
        currentTime: 2,
        searchParams: sp
      });
      result.current.onPrev();
      expect(seek).not.toHaveBeenCalled();
      expect(setSearchParams).toHaveBeenCalledTimes(1);
      const [next, opts] = setSearchParams.mock.calls[0];
      expect(next.get('file')).toBe('0');
      expect(next.get('restart')).toBe('1');
      expect(next.get('t')).toBeNull();
      expect(opts).toEqual({ replace: true });
    });

    it('先頭ファイル＆先頭付近では onPrev は切替せず seek(0)', () => {
      const { result, seek, setSearchParams } = setup({
        fileCount: 3,
        fileIndex: 0,
        currentTime: 1
      });
      result.current.onPrev();
      expect(seek).toHaveBeenCalledWith(0);
      expect(setSearchParams).not.toHaveBeenCalled();
    });

    it('onNext は次のファイルへ切替（file+1 / restart=1）', () => {
      const { result, setSearchParams } = setup({ fileCount: 3, fileIndex: 1 });
      result.current.onNext();
      expect(setSearchParams).toHaveBeenCalledTimes(1);
      const [next] = setSearchParams.mock.calls[0];
      expect(next.get('file')).toBe('2');
      expect(next.get('restart')).toBe('1');
    });

    it('最後のファイルでは nextDisabled=true', () => {
      const { result } = setup({ fileCount: 3, fileIndex: 2 });
      expect(result.current.nextDisabled).toBe(true);
    });
  });
});
