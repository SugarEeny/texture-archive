import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

import { useCardVariantModal } from './useCardVariantModal';
import { registerModal } from '../utils/modalHistoryStack';
import { createMockPurchaseContent, createMockCardVariantMember } from '../test-utils/mockContent';

const product = createMockPurchaseContent({
  id: 1,
  title: '本体タイトル',
  type: 'manga',
  variantGroup: [
    createMockCardVariantMember({ id: 1, title: '本体タイトル', isMain: true }),
    createMockCardVariantMember({ id: 10, title: 'バリアント', contentTypeId: 'manga' })
  ]
});

describe('useCardVariantModal', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('初期状態は閉じていてメンバーも空', () => {
    const { result } = renderHook(() => useCardVariantModal());
    expect(result.current.open).toBe(false);
    expect(result.current.members).toEqual([]);
  });

  it('openVariantModal で開き、カード表記のラベルでメンバーが解決される', () => {
    const { result } = renderHook(() => useCardVariantModal());
    act(() => result.current.openVariantModal(product));
    expect(result.current.open).toBe(true);
    expect(result.current.members.map((m) => m.displayLabel)).toEqual(['main', 'variant1']);
  });

  it('closeModal で閉じる', () => {
    const { result } = renderHook(() => useCardVariantModal());
    act(() => result.current.openVariantModal(product));
    act(() => result.current.closeModal());
    expect(result.current.open).toBe(false);
  });

  it('本体を選ぶと本体のビューアーへ遷移して閉じる', () => {
    const { result } = renderHook(() => useCardVariantModal());
    act(() => result.current.openVariantModal(product));
    act(() => result.current.handleSelect(1));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
    expect(result.current.open).toBe(false);
  });

  it('バリアントを選ぶとそのバリアントの進捗から開く', () => {
    const withProgress = createMockPurchaseContent({
      id: 1,
      type: 'manga',
      variantGroup: [
        createMockCardVariantMember({ id: 1, isMain: true }),
        createMockCardVariantMember({ id: 10, lastReadPosition: 7 })
      ]
    });
    const { result } = renderHook(() => useCardVariantModal());
    act(() => result.current.openVariantModal(withProgress));
    act(() => result.current.handleSelect(10));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/10/view?page=7');
  });

  it('ビューアー非対応のバリアントは詳細ページへ遷移する', () => {
    const withGame = createMockPurchaseContent({
      id: 1,
      variantGroup: [
        createMockCardVariantMember({ id: 1, isMain: true }),
        createMockCardVariantMember({ id: 20, contentTypeId: 'game' })
      ]
    });
    const { result } = renderHook(() => useCardVariantModal());
    act(() => result.current.openVariantModal(withGame));
    act(() => result.current.handleSelect(20));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/20');
  });

  it('モーダルの履歴が積まれていると、巻き戻しの着地後に push で 1 回だけ遷移する', async () => {
    // 先に navigate すると、後から来る巻き戻し go が遷移先を打ち消してしまう（履歴が二重に戻る）
    history.pushState({}, '');
    const { result } = renderHook(() => useCardVariantModal());
    act(() => result.current.openVariantModal(product));
    // ViewerVariantModal（UnifiedModal）が開いた状態を履歴スタックに作る
    registerModal(() => undefined);
    expect(history.state).toEqual(expect.objectContaining({ __modalDepth: 1 }));

    act(() => result.current.handleSelect(10));
    expect(mockNavigate).not.toHaveBeenCalled();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
    // replace ではなく push（第 2 引数なし）
    expect(mockNavigate).toHaveBeenCalledWith('/contents/10/view');
    expect((history.state as { __modalDepth?: number } | null)?.__modalDepth).toBeUndefined();
  });
});
