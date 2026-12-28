import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useCollectedImportParam } from './useCollectedImportParam';

function wrapperFor(entry: string) {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>
  );
}

/** フックと同じ Router の中で今のクエリを見る */
function useSubject() {
  const param = useCollectedImportParam();
  const [searchParams] = useSearchParams();
  return { ...param, query: searchParams.toString() };
}

describe('useCollectedImportParam', () => {
  it('?collected を数値で読む', () => {
    const { result } = renderHook(useSubject, {
      wrapper: wrapperFor('/contents/add/purchase?collected=12')
    });
    expect(result.current.collectedId).toBe(12);
  });

  it('無い / 形が違えば null', () => {
    expect(
      renderHook(useSubject, { wrapper: wrapperFor('/contents/add/purchase') }).result.current
        .collectedId
    ).toBeNull();
    expect(
      renderHook(useSubject, { wrapper: wrapperFor('/x?collected=abc') }).result.current.collectedId
    ).toBeNull();
  });

  // 保存 → resetForm のあとに同じ URL で開き直さないため。他のクエリは残す
  it('clear() は collected だけを履歴を増やさずに剥がし、読んだ id は保持する', () => {
    const { result } = renderHook(useSubject, {
      wrapper: wrapperFor('/contents/add/purchase?collected=12&tab=files')
    });

    act(() => result.current.clear());

    expect(result.current.query).toBe('tab=files');
    expect(result.current.collectedId).toBe(12);
  });
});
