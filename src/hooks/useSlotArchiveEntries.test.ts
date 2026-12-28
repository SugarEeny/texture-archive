import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useSlotArchiveEntries } from './useSlotArchiveEntries';
import type { ContentDetailFile } from '../types/ui';

vi.mock('../services/api', () => ({
  api: {
    getArchiveEntries: vi.fn()
  }
}));

import { api } from '../services/api';
const mockGetArchiveEntries = vi.mocked(api.getArchiveEntries);

beforeEach(() => {
  vi.clearAllMocks();
});

const archiveFile: ContentDetailFile = {
  fileIndex: 0,
  fileName: 'chapter.cbz',
  length: 50,
  fileSize: null
};
const nonArchiveFile: ContentDetailFile = {
  fileIndex: 0,
  fileName: 'video.mp4',
  length: 120000,
  fileSize: null
};

describe('useSlotArchiveEntries', () => {
  it('アーカイブファイルを含むスロットがない場合は API 呼び出しなし', () => {
    const slots = [{ slotId: 'main', contentId: 1, files: [nonArchiveFile] }];
    renderHook(() => useSlotArchiveEntries(slots));
    expect(mockGetArchiveEntries).not.toHaveBeenCalled();
  });

  it('アーカイブファイルを含むスロットがある場合は該当 contentId で呼び出し', async () => {
    mockGetArchiveEntries.mockResolvedValue({
      files: [{ fileIndex: 0, entries: [{ name: 'page001.jpg', size: 1024 }] }]
    });
    const slots = [{ slotId: 'main', contentId: 1, files: [archiveFile] }];
    const { result } = renderHook(() => useSlotArchiveEntries(slots));
    await waitFor(() => {
      expect(mockGetArchiveEntries).toHaveBeenCalledWith(1);
      expect(result.current['main']?.get(0)).toEqual([{ name: 'page001.jpg', size: 1024 }]);
    });
  });

  it('複数スロットがある場合は各 contentId で独立呼び出し、slotId 別マップに格納', async () => {
    mockGetArchiveEntries.mockImplementation((id: number) =>
      Promise.resolve({
        files: [{ fileIndex: 0, entries: [{ name: `entry_${id}.jpg`, size: 512 }] }]
      })
    );
    const slots = [
      { slotId: 'main', contentId: 1, files: [archiveFile] },
      { slotId: 'variant_5', contentId: 5, files: [archiveFile] }
    ];
    const { result } = renderHook(() => useSlotArchiveEntries(slots));
    await waitFor(() => {
      expect(mockGetArchiveEntries).toHaveBeenCalledWith(1);
      expect(mockGetArchiveEntries).toHaveBeenCalledWith(5);
      expect(result.current['main']?.get(0)?.[0].name).toBe('entry_1.jpg');
      expect(result.current['variant_5']?.get(0)?.[0].name).toBe('entry_5.jpg');
    });
  });
});
