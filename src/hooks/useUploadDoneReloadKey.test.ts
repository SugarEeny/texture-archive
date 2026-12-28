import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ProcessingInfo } from './useProcessingStatus';

const mockProcessing = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('./useProcessingStatus', () => ({ useProcessingStatus: () => mockProcessing() }));

import { useUploadDoneReloadKey } from './useUploadDoneReloadKey';

const blocking: ProcessingInfo = {
  status: 'uploading',
  progress: 10,
  label: 'x',
  blocksAccess: true
};
const editUploading: ProcessingInfo = { ...blocking, blocksAccess: false };

describe('useUploadDoneReloadKey', () => {
  beforeEach(() => {
    mockProcessing.mockReturnValue(null);
  });

  // 開いている詳細は id が変わらないと読み直さない。止めていた状態が解けた瞬間に合図を出す
  it('止める状態から抜けたら（完了でジョブが消える）合図を進める', () => {
    mockProcessing.mockReturnValue(blocking);
    const { result, rerender } = renderHook(() => useUploadDoneReloadKey(1));
    expect(result.current).toBe(0);

    mockProcessing.mockReturnValue(null);
    rerender();
    expect(result.current).toBe(1);
  });

  it('編集の転送中 → finalize → 完了でも 1 回だけ進める', () => {
    mockProcessing.mockReturnValue(editUploading);
    const { result, rerender } = renderHook(() => useUploadDoneReloadKey(1));
    mockProcessing.mockReturnValue({ ...blocking, status: 'finalizing' });
    rerender();
    expect(result.current).toBe(0);
    mockProcessing.mockReturnValue(null);
    rerender();
    expect(result.current).toBe(1);
  });

  it('処理中でないまま再描画しても進めない', () => {
    const { result, rerender } = renderHook(() => useUploadDoneReloadKey(1));
    rerender();
    expect(result.current).toBe(0);
  });
});
