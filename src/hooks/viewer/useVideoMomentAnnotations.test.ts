import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useVideoMomentAnnotations } from './useVideoMomentAnnotations';
import { api } from '../../services/api';
import type { MomentAnnotation } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getMomentAnnotations: vi.fn(),
    saveMomentAnnotation: vi.fn()
  }
}));

const mockAnnotations: MomentAnnotation[] = [
  { fileIndex: 0, positionMs: 1000, score: 4, tags: [{ id: 1, title: 'タグA' }] },
  { fileIndex: 1, positionMs: 2000, score: null, tags: [] }
];

beforeEach(() => {
  vi.mocked(api.getMomentAnnotations).mockResolvedValue(mockAnnotations);
  vi.mocked(api.saveMomentAnnotation).mockImplementation(
    async (_id, fileIndex, positionMs, data) => ({
      fileIndex,
      positionMs: positionMs === 'file' ? null : positionMs,
      score: data.score ?? null,
      tags: (data.tags ?? []).map((t, i) => ({ id: t.id ?? i, title: t.name ?? '' }))
    })
  );
});

describe('useVideoMomentAnnotations', () => {
  it('マウント時に getMomentAnnotations を呼び Map に格納する', async () => {
    const { result } = renderHook(() => useVideoMomentAnnotations(42));

    await act(async () => {});

    expect(api.getMomentAnnotations).toHaveBeenCalledWith(42);
    expect(result.current.annotations.get('0:1000')?.score).toBe(4);
    expect(result.current.annotations.get('1:2000')?.score).toBeNull();
  });

  it('save で楽観的更新される', async () => {
    const { result } = renderHook(() => useVideoMomentAnnotations(42));
    await act(async () => {});

    await act(async () => {
      await result.current.save(0, 1000, { score: 5, tags: [] });
    });

    // 楽観的更新 → スコアが 5 になっている
    expect(result.current.annotations.get('0:1000')?.score).toBe(5);
  });

  it('score=null & tags=[] で保存すると Map から削除される', async () => {
    vi.mocked(api.saveMomentAnnotation).mockResolvedValueOnce({
      fileIndex: 0,
      positionMs: 1000,
      score: null,
      tags: []
    });
    const { result } = renderHook(() => useVideoMomentAnnotations(42));
    await act(async () => {});

    await act(async () => {
      await result.current.save(0, 1000, { score: null, tags: [] });
    });

    expect(result.current.annotations.has('0:1000')).toBe(false);
  });

  it('新規 positionMs で save すると Map に追加される', async () => {
    const { result } = renderHook(() => useVideoMomentAnnotations(42));
    await act(async () => {});

    await act(async () => {
      await result.current.save(0, 9999, { score: 3, tags: [] });
    });

    expect(result.current.annotations.has('0:9999')).toBe(true);
    expect(result.current.annotations.get('0:9999')?.score).toBe(3);
  });
});

describe('useVideoMomentAnnotations: 曲単位の注釈', () => {
  it('positionMs が null の注釈は鍵 `${fileIndex}:file` で保持する', async () => {
    vi.mocked(api.getMomentAnnotations).mockResolvedValue([
      { fileIndex: 2, positionMs: null, score: 5, tags: [] }
    ]);
    const { result } = renderHook(() => useVideoMomentAnnotations(42));
    await act(async () => {});

    expect(result.current.annotations.get('2:file')?.score).toBe(5);
  });

  it("save(fileIndex, 'file', …) は api へ 'file' を渡し、鍵 `${fileIndex}:file` に入れる", async () => {
    vi.mocked(api.saveMomentAnnotation).mockResolvedValue({
      fileIndex: 2,
      positionMs: null,
      score: 4,
      tags: []
    });
    const { result } = renderHook(() => useVideoMomentAnnotations(42));
    await act(async () => {});

    await act(async () => {
      await result.current.save(2, 'file', { score: 4, tags: [] });
    });

    expect(api.saveMomentAnnotation).toHaveBeenCalledWith(42, 2, 'file', { score: 4, tags: [] });
    expect(result.current.annotations.get('2:file')?.score).toBe(4);
    expect(result.current.annotations.get('2:file')?.positionMs).toBeNull();
  });

  it('空にして保存すると鍵が消える', async () => {
    vi.mocked(api.getMomentAnnotations).mockResolvedValue([
      { fileIndex: 2, positionMs: null, score: 5, tags: [] }
    ]);
    vi.mocked(api.saveMomentAnnotation).mockResolvedValue({
      fileIndex: 2,
      positionMs: null,
      score: null,
      tags: []
    });
    const { result } = renderHook(() => useVideoMomentAnnotations(42));
    await act(async () => {});

    await act(async () => {
      await result.current.save(2, 'file', { score: null, tags: [] });
    });

    expect(result.current.annotations.has('2:file')).toBe(false);
  });
});
