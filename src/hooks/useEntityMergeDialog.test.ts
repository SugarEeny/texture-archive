import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useEntityMergeDialog } from './useEntityMergeDialog';
import type { MergeCandidateEntity } from '@/utils/entityMerge';
import type { EntityMergePreview } from '@/services/api';

function entity(overrides: Partial<MergeCandidateEntity> & { id: number; name: string }) {
  return { usageCount: 0, aliases: [], ...overrides };
}

const FROM: MergeCandidateEntity = entity({ id: 1, name: '山田太郎' });
const OTHER: MergeCandidateEntity = entity({ id: 2, name: '鈴木花子', usageCount: 5 });
const SAME_NAME_OTHER: MergeCandidateEntity = entity({ id: 3, name: '山田太郎', usageCount: 1 });

function makePreview(overrides: Partial<EntityMergePreview> = {}): EntityMergePreview {
  return {
    from: { id: FROM.id, name: FROM.name, distinguishingText: null },
    to: { id: OTHER.id, name: OTHER.name, distinguishingText: null },
    finalName: OTHER.name,
    newAliases: [FROM.name],
    counts: { contents: 1, favorites: 0, aliases: 0 },
    ...overrides
  };
}

function setup(overrides: Partial<Parameters<typeof useEntityMergeDialog>[0]> = {}) {
  const onPreview = vi.fn().mockResolvedValue(makePreview());
  const onApply = vi.fn().mockResolvedValue(makePreview());
  const onDone = vi.fn();
  const candidates = [FROM, OTHER, SAME_NAME_OTHER];
  const { result } = renderHook(() =>
    useEntityMergeDialog({
      kind: 'creator',
      from: FROM,
      candidates,
      onPreview,
      onApply,
      onDone,
      ...overrides
    })
  );
  return { result, onPreview, onApply, onDone };
}

describe('useEntityMergeDialog — 初期状態', () => {
  it('相手が未選択で、下見も実行もできない', () => {
    const { result } = setup();
    expect(result.current.selectedToId).toBeNull();
    expect(result.current.keepName).toBe('to');
    expect(result.current.preview).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.canPreview).toBe(false);
    expect(result.current.canApply).toBe(false);
  });

  it('候補は自分自身を除いて絞り込まれる', () => {
    const { result } = setup();
    expect(result.current.rankedCandidates.map((r) => r.entity.id)).toEqual([2, 3]);
  });
});

describe('useEntityMergeDialog — 相手の選択', () => {
  it('相手を選ぶと canPreview が true になる', () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    expect(result.current.selectedToId).toBe(OTHER.id);
    expect(result.current.canPreview).toBe(true);
  });

  it('検索で絞られて一覧から消えても、選択中の相手は保持する', () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    act(() => result.current.setSearchText('山田')); // OTHER（鈴木花子）は一覧から消える
    expect(result.current.rankedCandidates.some((r) => r.entity.id === OTHER.id)).toBe(false);
    expect(result.current.selectedToId).toBe(OTHER.id);
    expect(result.current.selectedCandidate?.id).toBe(OTHER.id);
  });
});

describe('useEntityMergeDialog — showNameChoice', () => {
  it('相手が未選択なら false', () => {
    const { result } = setup();
    expect(result.current.showNameChoice).toBe(false);
  });

  it('名前が違う相手を選ぶと true', () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    expect(result.current.showNameChoice).toBe(true);
  });

  it('名前が同じ（NFC比較）相手を選ぶと false（同名別人の統合）', () => {
    const { result } = setup();
    act(() => result.current.selectTarget(SAME_NAME_OTHER.id));
    expect(result.current.showNameChoice).toBe(false);
  });
});

describe('useEntityMergeDialog — 下見を捨てる規則', () => {
  it('相手を変えたら下見を捨てる', async () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    await act(async () => {
      await result.current.runPreview();
    });
    expect(result.current.preview).not.toBeNull();

    act(() => result.current.selectTarget(SAME_NAME_OTHER.id));
    expect(result.current.preview).toBeNull();
  });

  it('keepName を変えたら下見を捨てる', async () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    await act(async () => {
      await result.current.runPreview();
    });
    expect(result.current.preview).not.toBeNull();

    act(() => result.current.setKeepName('from'));
    expect(result.current.preview).toBeNull();
  });

  it('相手を選び直すと keepName は既定の "to" に戻る', async () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    act(() => result.current.setKeepName('from'));
    expect(result.current.keepName).toBe('from');

    act(() => result.current.selectTarget(SAME_NAME_OTHER.id));
    expect(result.current.keepName).toBe('to');
  });

  it('検索文字列を変えても下見は捨てない', async () => {
    const { result } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    await act(async () => {
      await result.current.runPreview();
    });
    expect(result.current.preview).not.toBeNull();

    act(() => result.current.setSearchText('鈴木'));
    expect(result.current.preview).not.toBeNull();
  });
});

describe('useEntityMergeDialog — 下見の実行', () => {
  it('成功すると preview が入り、canApply が true になる', async () => {
    const { result, onPreview } = setup();
    act(() => result.current.selectTarget(OTHER.id));

    await act(async () => {
      await result.current.runPreview();
    });

    expect(onPreview).toHaveBeenCalledWith({ fromId: FROM.id, toId: OTHER.id, keepName: 'to' });
    expect(result.current.preview).not.toBeNull();
    expect(result.current.canApply).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('相手を選んでいなければ何もしない', async () => {
    const { result, onPreview } = setup();
    await act(async () => {
      await result.current.runPreview();
    });
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('失敗（409 など）すると文言を保持し、下見結果は空のまま（実行ボタンが有効にならない）', async () => {
    const onPreview = vi.fn().mockRejectedValue(new Error('同じ名前の購読プランが両方にあります'));
    const { result } = setup({ onPreview });
    act(() => result.current.selectTarget(OTHER.id));

    await act(async () => {
      await result.current.runPreview();
    });

    expect(result.current.error).toBe('同じ名前の購読プランが両方にあります');
    expect(result.current.preview).toBeNull();
    expect(result.current.canApply).toBe(false);
  });
});

describe('useEntityMergeDialog — 実行', () => {
  it('下見の前は実行できない（何もしない）', async () => {
    const { result, onApply, onDone } = setup();
    act(() => result.current.selectTarget(OTHER.id));

    await act(async () => {
      await result.current.runApply();
    });

    expect(onApply).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('成功すると onDone を呼ぶ', async () => {
    const { result, onApply, onDone } = setup();
    act(() => result.current.selectTarget(OTHER.id));
    await act(async () => {
      await result.current.runPreview();
    });

    await act(async () => {
      await result.current.runApply();
    });

    expect(onApply).toHaveBeenCalledWith({ fromId: FROM.id, toId: OTHER.id, keepName: 'to' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('失敗しても閉じない（onDone を呼ばず、エラー文言を保持する）', async () => {
    const onApply = vi.fn().mockRejectedValue(new Error('統合に失敗しました（サーバーエラー）'));
    const { result, onDone } = setup({ onApply });
    act(() => result.current.selectTarget(OTHER.id));
    await act(async () => {
      await result.current.runPreview();
    });

    await act(async () => {
      await result.current.runApply();
    });

    expect(onDone).not.toHaveBeenCalled();
    expect(result.current.error).toBe('統合に失敗しました（サーバーエラー）');
    // 下見結果は保持したまま（実行だけが失敗しており、再実行できるようにする）
    expect(result.current.preview).not.toBeNull();
  });

  it('相手や名前を変えるとエラー文言が消える', async () => {
    const onApply = vi.fn().mockRejectedValue(new Error('失敗しました'));
    const { result } = setup({ onApply });
    act(() => result.current.selectTarget(OTHER.id));
    await act(async () => {
      await result.current.runPreview();
    });
    await act(async () => {
      await result.current.runApply();
    });
    expect(result.current.error).not.toBeNull();

    act(() => result.current.selectTarget(SAME_NAME_OTHER.id));
    expect(result.current.error).toBeNull();
  });
});
