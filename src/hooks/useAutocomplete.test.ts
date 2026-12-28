import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAutocomplete } from './useAutocomplete';

const suggestions = ['Apple', 'Banana', 'Cherry', 'apricot', 'blueberry'];

describe('useAutocomplete', () => {
  describe('filtered', () => {
    it('空入力の場合は全件を maxItems 上限で返す', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn(), maxItems: 3 })
      );
      expect(result.current.filtered).toEqual(['Apple', 'Banana', 'Cherry']);
    });

    it('入力がある場合は部分一致でフィルタリングする', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: 'an', onSelect: vi.fn() })
      );
      expect(result.current.filtered).toContain('Banana');
      expect(result.current.filtered).not.toContain('Cherry');
    });

    it('大文字・小文字を区別しない', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: 'apple', onSelect: vi.fn() })
      );
      expect(result.current.filtered).toContain('Apple');
    });

    it('ひらがなの入力でカタカナの候補に当たる', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: ['カレー', 'Apple'], value: 'かれ', onSelect: vi.fn() })
      );
      expect(result.current.filtered).toEqual(['カレー']);
    });

    it('filtered が空になると isOpen が false になる', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: 'zzz', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      expect(result.current.isOpen).toBe(false);
    });

    // 回帰: 絞り込み前に slice(0, 200) していたため、名前順で201件目以降は何を打っても候補に出なかった
    it('候補が200件を超えても201件目以降を検索でヒットさせる', () => {
      const many = Array.from({ length: 250 }, (_, i) => `Creator${String(i).padStart(3, '0')}`);
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: many, value: 'creator240', onSelect: vi.fn() })
      );
      expect(result.current.filtered).toEqual(['Creator240']);
    });

    it('候補が200件を超えても空入力なら先頭 maxItems 件を返す', () => {
      const many = Array.from({ length: 250 }, (_, i) => `Creator${String(i).padStart(3, '0')}`);
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: many, value: '', onSelect: vi.fn() })
      );
      expect(result.current.filtered).toEqual(many.slice(0, 8));
    });

    it('201件目以降に多数ヒットしても maxItems 件で切る', () => {
      const many = Array.from({ length: 250 }, (_, i) => `Creator${String(i).padStart(3, '0')}`);
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: many, value: 'creator2', onSelect: vi.fn(), maxItems: 5 })
      );
      expect(result.current.filtered).toEqual([
        'Creator200',
        'Creator201',
        'Creator202',
        'Creator203',
        'Creator204'
      ]);
    });
  });

  describe('open / close', () => {
    it('filtered がある場合 open() で isOpen が true になる', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      expect(result.current.isOpen).toBe(true);
    });

    it('close() で isOpen が false、activeIndex が -1 になる', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => {
        result.current.open();
        result.current.setActiveIndex(1);
        result.current.close();
      });
      expect(result.current.isOpen).toBe(false);
      expect(result.current.activeIndex).toBe(-1);
    });
  });

  describe('selectItem', () => {
    it('onSelect を呼び出して閉じる', () => {
      const onSelect = vi.fn();
      const { result } = renderHook(() => useAutocomplete({ suggestions, value: '', onSelect }));
      act(() => {
        result.current.open();
        result.current.selectItem('Apple');
      });
      expect(onSelect).toHaveBeenCalledWith('Apple');
      expect(result.current.isOpen).toBe(false);
    });
  });

  describe('handleKeyDown', () => {
    function makeEvent(key: string, isComposing = false): React.KeyboardEvent<HTMLInputElement> {
      return {
        key,
        nativeEvent: { isComposing },
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        defaultPrevented: false
      } as unknown as React.KeyboardEvent<HTMLInputElement>;
    }

    it('ArrowDown でドロップダウンが開く（閉じているとき）', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      const e = makeEvent('ArrowDown');
      act(() => result.current.handleKeyDown(e));
      expect(result.current.isOpen).toBe(true);
      expect(e.preventDefault).toHaveBeenCalled();
    });

    it('ArrowDown で activeIndex がインクリメントされる', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      act(() => result.current.handleKeyDown(makeEvent('ArrowDown')));
      expect(result.current.activeIndex).toBe(0);
      act(() => result.current.handleKeyDown(makeEvent('ArrowDown')));
      expect(result.current.activeIndex).toBe(1);
    });

    it('ArrowDown は filtered.length - 1 を超えない', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: ['a', 'b'], value: '', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      act(() => result.current.handleKeyDown(makeEvent('ArrowDown')));
      act(() => result.current.handleKeyDown(makeEvent('ArrowDown')));
      act(() => result.current.handleKeyDown(makeEvent('ArrowDown')));
      expect(result.current.activeIndex).toBe(1);
    });

    it('ArrowUp で activeIndex がデクリメントされる', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => {
        result.current.open();
        result.current.setActiveIndex(2);
      });
      act(() => result.current.handleKeyDown(makeEvent('ArrowUp')));
      expect(result.current.activeIndex).toBe(1);
    });

    it('ArrowUp は -1 未満にならない', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      act(() => result.current.handleKeyDown(makeEvent('ArrowUp')));
      expect(result.current.activeIndex).toBe(-1);
    });

    it('Enter かつ activeIndex >= 0 のとき selectItem が呼ばれ preventDefault される', () => {
      const onSelect = vi.fn();
      const { result } = renderHook(() => useAutocomplete({ suggestions, value: '', onSelect }));
      act(() => {
        result.current.open();
        result.current.setActiveIndex(0);
      });
      const e = makeEvent('Enter');
      act(() => result.current.handleKeyDown(e));
      expect(onSelect).toHaveBeenCalledWith(result.current.filtered[0]);
      expect(e.preventDefault).toHaveBeenCalled();
    });

    it('IME変換中のEnterキーでは selectItem が呼ばれない', () => {
      const onSelect = vi.fn();
      const { result } = renderHook(() => useAutocomplete({ suggestions, value: '', onSelect }));
      act(() => {
        result.current.open();
        result.current.setActiveIndex(0);
      });
      const e = makeEvent('Enter', true);
      act(() => result.current.handleKeyDown(e));
      expect(onSelect).not.toHaveBeenCalled();
    });

    it('Enter かつ activeIndex === -1 のとき onSelect は呼ばれず preventDefault もされない', () => {
      const onSelect = vi.fn();
      const { result } = renderHook(() => useAutocomplete({ suggestions, value: '', onSelect }));
      act(() => result.current.open());
      const e = makeEvent('Enter');
      act(() => result.current.handleKeyDown(e));
      expect(onSelect).not.toHaveBeenCalled();
      expect(e.preventDefault).not.toHaveBeenCalled();
    });

    it('Escape で close される', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      const e = makeEvent('Escape');
      act(() => result.current.handleKeyDown(e));
      expect(result.current.isOpen).toBe(false);
      expect(e.stopPropagation).toHaveBeenCalled();
    });

    it('Tab で close される', () => {
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: '', onSelect: vi.fn() })
      );
      act(() => result.current.open());
      act(() => result.current.handleKeyDown(makeEvent('Tab')));
      expect(result.current.isOpen).toBe(false);
    });

    it('filtered が変化すると activeIndex が -1 にリセットされる', async () => {
      const onSelect = vi.fn();
      const value = 'a';
      const { result, rerender } = renderHook(
        ({ v }: { v: string }) => useAutocomplete({ suggestions, value: v, onSelect }),
        { initialProps: { v: value } }
      );
      act(() => {
        result.current.open();
        result.current.setActiveIndex(1);
      });
      expect(result.current.activeIndex).toBe(1);
      rerender({ v: 'xy' }); // filtered が変わる
      expect(result.current.activeIndex).toBe(-1);
    });
  });

  describe('filter 注入', () => {
    it('filter を渡すと既定の部分一致が使われない', () => {
      // 既定の絞り込みなら 'zzz' は 0 件。全件返れば注入した filter が使われている証拠
      const filter = vi.fn((list: readonly string[]) => [...list]);
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions, value: 'zzz', onSelect: vi.fn(), maxItems: 3, filter })
      );
      expect(result.current.filtered).toEqual(suggestions);
      expect(filter).toHaveBeenCalledWith(suggestions, 'zzz', 3);
    });

    it('非 string の候補型でも filter で絞り込め、onSelect にオブジェクトが渡る', () => {
      interface Person {
        id: string;
        name: string;
        count: number;
      }
      const people: Person[] = [
        { id: 'p1', name: '赤井', count: 3 },
        { id: 'p2', name: '青木', count: 1 }
      ];
      const onSelect = vi.fn();
      const filter = (list: readonly Person[], q: string, max: number): Person[] =>
        list.filter((p) => p.name.includes(q)).slice(0, max);

      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: people, value: '青', onSelect, filter })
      );
      expect(result.current.filtered).toEqual([people[1]]);

      act(() => {
        result.current.open();
        result.current.selectItem(result.current.filtered[0]);
      });
      expect(onSelect).toHaveBeenCalledWith(people[1]);
    });

    it('filter を省略して非 string 候補を渡しても例外にならず 0 件になる', () => {
      // 既定 filter は文字列専用。型ガードで弾くので実行時に落ちない（呼び出し側が filter を渡すべきケース）
      const people = [{ id: 'p1', name: '赤井' }];
      const { result } = renderHook(() =>
        useAutocomplete({ suggestions: people, value: '赤', onSelect: vi.fn() })
      );
      expect(result.current.filtered).toEqual([]);
    });
  });
});
