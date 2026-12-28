import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createMockLicenseIndex, mockLicenseFetch } from '@/test-utils/mockLicenses';
import { useLicenseIndex, useLicenseText } from './useLicenses';

const index = createMockLicenseIndex();
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(mockLicenseFetch(index));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useLicenseIndex', () => {
  it('一覧を読む', async () => {
    const { result } = renderHook(() => useLicenseIndex());
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', value: index }));
    expect(fetchMock.mock.calls[0][0]).toBe('/assets/licenses/index.json');
  });

  it('読めなければ error', async () => {
    fetchMock.mockImplementation(mockLicenseFetch(index, ['index.json']));
    const { result } = renderHook(() => useLicenseIndex());
    await waitFor(() => expect(result.current).toEqual({ status: 'error' }));
  });
});

describe('useLicenseText', () => {
  it('選ばれるまで読まない', () => {
    const { result } = renderHook(() => useLicenseText(null));
    expect(result.current).toEqual({ status: 'idle' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('選び直したら、前の全文を見せずに読み込み中へ戻る', async () => {
    const { result, rerender } = renderHook(({ id }) => useLicenseText(id), {
      initialProps: { id: 'a' }
    });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', value: 'a の全文' }));
    rerender({ id: 'b' });
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', value: 'b の全文' }));
  });

  it('遅れて届いた前の全文で、今の全文を上書きしない', async () => {
    let releaseA = (_: Response) => {};
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/a.txt')
        ? new Promise<Response>((resolve) => (releaseA = resolve))
        : Promise.resolve(new Response('b の全文'))
    );
    const { result, rerender } = renderHook(({ id }) => useLicenseText(id), {
      initialProps: { id: 'a' }
    });
    rerender({ id: 'b' });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', value: 'b の全文' }));
    releaseA(new Response('a の全文'));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toEqual({ status: 'ready', value: 'b の全文' });
  });
});
