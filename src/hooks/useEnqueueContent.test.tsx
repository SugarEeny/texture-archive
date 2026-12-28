import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useEnqueueContent } from './useEnqueueContent';
import { MockAudioProviders, createMockAudioQueueValue } from '../test-utils/mockAudioQueue';
import { createMockPurchaseContent } from '../test-utils/mockContent';
import { createMockContentDetail } from '../test-utils/mockContentDetail';

const queue = createMockAudioQueueValue();

function wrapper({ children }: { children: ReactNode }) {
  return <MockAudioProviders queue={queue}>{children}</MockAudioProviders>;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useEnqueueContent', () => {
  it('enqueueFromContent: カードの files からキューアイテムを組んで追加する', () => {
    const product = createMockPurchaseContent({
      id: 3,
      title: 'アルバムB',
      type: 'audio',
      fileCount: 1,
      updatedAt: '2026-07-02T00:00:00.000Z',
      files: [{ fileIndex: 0, fileName: 'track.mp3', length: 90000 }]
    });
    const { result } = renderHook(() => useEnqueueContent(), { wrapper });
    result.current.enqueueFromContent(product);
    expect(queue.enqueueContent).toHaveBeenCalledWith([
      expect.objectContaining({
        contentId: 3,
        fileIndex: 0,
        fileName: 'track.mp3',
        contentTitle: 'アルバムB',
        version: '2026-07-02T00:00:00.000Z'
      })
    ]);
  });

  it('enqueueFromDetail: ContentDetail の files から追加する', () => {
    const detail = createMockContentDetail({
      id: 7,
      title: 'アルバムA',
      contentTypeId: 'audio',
      files: [{ fileIndex: 0, fileName: '01.mp3', length: 180000, fileSize: null }]
    });
    const { result } = renderHook(() => useEnqueueContent(), { wrapper });
    result.current.enqueueFromDetail(detail);
    expect(queue.enqueueContent).toHaveBeenCalledWith([
      expect.objectContaining({ contentId: 7, fileName: '01.mp3' })
    ]);
  });

  it('enqueueTrack: 指定 fileIndex のトラック 1 件だけを追加する', () => {
    const product = createMockPurchaseContent({
      id: 3,
      title: 'アルバムB',
      type: 'audio',
      fileCount: 2,
      updatedAt: '2026-07-02T00:00:00.000Z',
      files: [
        { fileIndex: 0, fileName: '01.mp3', length: 90000 },
        { fileIndex: 1, fileName: '02.mp3', length: 120000 }
      ]
    });
    const { result } = renderHook(() => useEnqueueContent(), { wrapper });
    result.current.enqueueTrackFromContent(product, 1);
    expect(queue.enqueueContent).toHaveBeenCalledWith([
      expect.objectContaining({ contentId: 3, fileIndex: 1, fileName: '02.mp3' })
    ]);
  });

  it('canEnqueue: 再生装置のある種別かつトラックありのときだけ true', () => {
    const { result } = renderHook(() => useEnqueueContent(), { wrapper });
    expect(result.current.canEnqueue('audio', 2)).toBe(true);
    expect(result.current.canEnqueue('voice', 1)).toBe(true);
    expect(result.current.canEnqueue('audio', 0)).toBe(false);
    // 動画も1本のキューへ入る（装置の振り分けは playQueueDispatch が kind で決める）
    expect(result.current.canEnqueue('video', 2)).toBe(true);
    // 再生装置が無い種別は入れない（入れても無言でスキップされるだけ）
    expect(result.current.canEnqueue('manga', 2)).toBe(false);
    expect(result.current.canEnqueue('novel', 2)).toBe(false);
  });

  it('Provider 外では throw せず canEnqueue が false・追加は no-op', () => {
    const { result } = renderHook(() => useEnqueueContent());
    expect(result.current.canEnqueue('audio', 2)).toBe(false);
    expect(() =>
      result.current.enqueueFromContent(createMockPurchaseContent({ type: 'audio' }))
    ).not.toThrow();
  });
});
