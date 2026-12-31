import { describe, expect, it, afterEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useInboxDetailView } from './useInboxDetailView';

interface Item {
  id: number;
}

function mockMatchMedia(narrow: boolean) {
  const mql = {
    matches: narrow,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
  return mql;
}

function fireNarrowChange(
  mql: { matches: boolean; addEventListener: ReturnType<typeof vi.fn> },
  narrow: boolean
) {
  act(() => {
    mql.matches = narrow;
    const handler = mql.addEventListener.mock.calls[0]?.[1];
    handler?.({ matches: narrow });
  });
}

function wrapperFor(initialEntries: Parameters<typeof MemoryRouter>[0]['initialEntries']) {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
  );
}

/** フックと同じ Router の中で URL / 履歴の種類を読むプローブ */
function useProbe(props: { items: readonly Item[]; listReady: boolean }) {
  const view = useInboxDetailView(props.items, props.listReady);
  const location = useLocation();
  const navigationType = useNavigationType();
  return {
    ...view,
    pathname: location.pathname,
    search: location.search,
    state: location.state as { inboxDetail?: boolean } | null,
    navigationType
  };
}

describe('useInboxDetailView', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('SP', () => {
    it('moveTo は詳細を開いたまま ?id を差し替え、state を保つ（履歴は積まない）', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        initialProps: { items, listReady: true },
        wrapper: wrapperFor(['/inbox'])
      });
      act(() => result.current.open(items[0]));
      act(() => result.current.moveTo(items[1]));
      expect(result.current).toMatchObject({
        search: '?id=2',
        selectedId: 2,
        detailOpen: true,
        navigationType: 'REPLACE',
        state: { inboxDetail: true }
      });
    });

    it('open で ?id=N を PUSH し、state.inboxDetail を付ける', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox']),
        initialProps: { items, listReady: true }
      });

      act(() => result.current.open({ id: 2 }));

      expect(result.current.navigationType).toBe('PUSH');
      expect(result.current.search).toBe('?id=2');
      expect(result.current.state?.inboxDetail).toBe(true);
      expect(result.current.selectedId).toBe(2);
      expect(result.current.detailOpen).toBe(true);
    });

    it('open → close で POP して一覧に戻り、selectedId は開いていた id のまま', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox']),
        initialProps: { items, listReady: true }
      });

      act(() => result.current.open({ id: 2 }));
      act(() => result.current.close());

      expect(result.current.navigationType).toBe('POP');
      expect(result.current.pathname).toBe('/inbox');
      expect(result.current.search).toBe('');
      expect(result.current.selectedId).toBe(2);
      expect(result.current.detailOpen).toBe(false);
    });

    it('state 無しで ?id 付きの入口から close すると REPLACE（他のクエリは保つ）', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=1&foo=bar']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.detailOpen).toBe(true);

      act(() => result.current.close());

      expect(result.current.navigationType).toBe('REPLACE');
      expect(result.current.search).toBe('?foo=bar');
      expect(result.current.detailOpen).toBe(false);
    });

    it('listReady 後に items に無い id は REPLACE で外れる', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result, rerender } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=99']),
        initialProps: { items, listReady: false }
      });

      // 読み込み中は stale 扱いしない（剥がさない）
      expect(result.current.search).toBe('?id=99');
      expect(result.current.detailOpen).toBe(false);

      act(() => rerender({ items, listReady: true }));

      expect(result.current.navigationType).toBe('REPLACE');
      expect(result.current.search).toBe('');
    });

    it('詳細を開いている間に行が items から消えると閉じる', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result, rerender } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=2']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.detailOpen).toBe(true);

      act(() => rerender({ items: [{ id: 1 }], listReady: true }));

      expect(result.current.detailOpen).toBe(false);
      expect(result.current.search).toBe('');
      expect(result.current.navigationType).toBe('REPLACE');
    });

    it('close の二連打で /inbox より前へ戻らない', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/prev', '/inbox']),
        initialProps: { items, listReady: true }
      });

      act(() => result.current.open({ id: 1 }));
      act(() => {
        result.current.close();
        result.current.close();
      });

      expect(result.current.pathname).toBe('/inbox');
      expect(result.current.navigationType).toBe('POP');
    });

    it('open の二度押しで 2 回 push しない', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/prev', '/inbox']),
        initialProps: { items, listReady: true }
      });

      act(() => {
        result.current.open({ id: 1 });
        result.current.open({ id: 1 });
      });
      act(() => result.current.close());

      // push が2回積まれていたら 1 回の close では '/inbox?id=1' に残ってしまう
      expect(result.current.pathname).toBe('/inbox');
      expect(result.current.search).toBe('');
    });

    it('自動選択しない（items があっても selectedId は null のまま）', () => {
      mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.selectedId).toBeNull();
      expect(result.current.detailOpen).toBe(false);
    });
  });

  describe('PC', () => {
    it('?id=2 で入ると選択が 2 になる', () => {
      mockMatchMedia(false);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=2']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.selectedId).toBe(2);
      expect(result.current.detailOpen).toBe(false);
    });

    it('?id は REPLACE で外れる', () => {
      mockMatchMedia(false);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=2']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.navigationType).toBe('REPLACE');
      expect(result.current.search).toBe('');
    });

    it('一覧の読み込み前に入っても ?id を保ち、読み込み後にその行を選んでから外す', () => {
      mockMatchMedia(false);
      const { result, rerender } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=2']),
        initialProps: { items: [] as Item[], listReady: false }
      });
      expect(result.current.search).toBe('?id=2');

      rerender({ items: [{ id: 1 }, { id: 2 }], listReady: true });
      expect(result.current.selectedId).toBe(2);
      expect(result.current.search).toBe('');
    });

    it('?id が無ければ先頭を自動選択する', () => {
      mockMatchMedia(false);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.selectedId).toBe(1);
    });

    it('open を呼んでも push しない（選択のみ・安全側）', () => {
      mockMatchMedia(false);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox']),
        initialProps: { items, listReady: true }
      });

      act(() => result.current.open({ id: 2 }));

      expect(result.current.selectedId).toBe(2);
      expect(result.current.search).toBe('');
      expect(result.current.navigationType).not.toBe('PUSH');
    });
  });

  describe('幅の切り替え', () => {
    it('SP→PC にすると ?id が外れ、選択は残る', () => {
      const mql = mockMatchMedia(true);
      const items: Item[] = [{ id: 1 }, { id: 2 }];
      const { result } = renderHook(useProbe, {
        wrapper: wrapperFor(['/inbox?id=2']),
        initialProps: { items, listReady: true }
      });

      expect(result.current.detailOpen).toBe(true);
      expect(result.current.selectedId).toBe(2);

      fireNarrowChange(mql, false);

      expect(result.current.detailOpen).toBe(false);
      expect(result.current.selectedId).toBe(2);
      expect(result.current.search).toBe('');
      expect(result.current.navigationType).toBe('REPLACE');
    });
  });

  describe('文字列のキー（options）', () => {
    interface Payee {
      platformId: number;
      externalId: string;
    }
    const payeeOptions = {
      param: 'payee',
      parse: (raw: string | null) => (raw && /^\d+:.+$/.test(raw) ? raw : null),
      keyOf: (p: Payee) => `${p.platformId}:${p.externalId}`,
      serialize: (key: string) => key
    };
    function usePayeeProbe(props: { items: readonly Payee[]; listReady: boolean }) {
      const view = useInboxDetailView(props.items, props.listReady, payeeOptions);
      const location = useLocation();
      const navigationType = useNavigationType();
      return { ...view, search: location.search, navigationType };
    }
    const payees: Payee[] = [
      { platformId: 3, externalId: 'pay/1' },
      { platformId: 3, externalId: 'pay 2' }
    ];

    it('SP の open で ?payee=<key> を PUSH し、close で POP して戻る', () => {
      mockMatchMedia(true);
      const { result } = renderHook(usePayeeProbe, {
        wrapper: wrapperFor(['/inbox/creators']),
        initialProps: { items: payees, listReady: true }
      });

      act(() => result.current.open(payees[1]));
      expect(result.current.navigationType).toBe('PUSH');
      expect(new URLSearchParams(result.current.search).get('payee')).toBe('3:pay 2');
      expect(result.current.selectedId).toBe('3:pay 2');
      expect(result.current.detailOpen).toBe(true);

      act(() => result.current.close());
      expect(result.current.navigationType).toBe('POP');
      expect(result.current.search).toBe('');
      expect(result.current.detailOpen).toBe(false);
    });

    it('直リンクの ?payee= で開き、?id= には反応しない', () => {
      mockMatchMedia(true);
      const { result } = renderHook(usePayeeProbe, {
        wrapper: wrapperFor(['/inbox/creators?id=1&payee=3%3Apay%2F1']),
        initialProps: { items: payees, listReady: true }
      });
      expect(result.current.selectedId).toBe('3:pay/1');
      expect(result.current.detailOpen).toBe(true);
    });

    it('PC は ?payee= を初期選択に使って剥がす', () => {
      mockMatchMedia(false);
      const { result } = renderHook(usePayeeProbe, {
        wrapper: wrapperFor(['/inbox/creators?payee=3%3Apay%202']),
        initialProps: { items: payees, listReady: true }
      });
      expect(result.current.selectedId).toBe('3:pay 2');
      expect(new URLSearchParams(result.current.search).has('payee')).toBe(false);
    });
  });
});
