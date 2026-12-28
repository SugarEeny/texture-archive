import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { useSettingsSection } from './useSettingsSection';

function setup(initial: string[]) {
  const result: { current: ReturnType<typeof useSettingsSection> | null } = { current: null };
  const Probe = () => {
    // eslint-disable-next-line react-hooks/immutability -- テストからフックの戻り値を読むため
    result.current = useSettingsSection();
    return null;
  };
  const router = createMemoryRouter(
    [
      { path: '/', element: null },
      { path: '/settings', element: <Probe /> }
    ],
    { initialEntries: initial }
  );
  renderHook(() => null, { wrapper: () => <RouterProvider router={router} /> });
  return { result, router };
}

describe('useSettingsSection', () => {
  it('場所が無ければ null（スマホでは一覧）', () => {
    expect(setup(['/settings']).result.current?.sectionId).toBeNull();
  });

  it('URL の場所を開き直しても同じ場所になる', () => {
    expect(setup(['/settings?section=video']).result.current?.sectionId).toBe('video');
  });

  it('一覧から開くと履歴に積まれ、ブラウザの戻るで一覧へ戻る', async () => {
    const { result, router } = setup(['/', '/settings']);
    await act(async () => result.current?.openSection('home'));
    expect(result.current?.sectionId).toBe('home');
    await act(async () => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/settings');
    expect(result.current?.sectionId).toBeNull();
  });

  // PC では項目を次々に押すので、押した分だけ戻るを押させない
  it('項目を開いたまま別の項目を開いても、戻るは 1 回で一覧へ戻る', async () => {
    const { result, router } = setup(['/', '/settings']);
    await act(async () => result.current?.openSection('home'));
    await act(async () => result.current?.openSection('video'));
    expect(result.current?.sectionId).toBe('video');
    await act(async () => router.navigate(-1));
    expect(result.current?.sectionId).toBeNull();
    expect(router.state.location.pathname).toBe('/settings');
  });

  it('同じ項目をもう一度開いても、印が変わる', async () => {
    const { result } = setup(['/settings?section=home']);
    const before = result.current?.visitKey;
    await act(async () => result.current?.openSection('home'));
    expect(result.current?.sectionId).toBe('home');
    expect(result.current?.visitKey).not.toBe(before);
  });

  it('「‹ 設定」は、一覧から来たときは履歴を戻る', async () => {
    const { result, router } = setup(['/', '/settings']);
    await act(async () => result.current?.openSection('home'));
    await act(async () => result.current?.backToList());
    expect(result.current?.sectionId).toBeNull();
    await act(async () => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/');
  });

  it('「‹ 設定」は、URL を直接開いたときもアプリの外へ出ずに一覧を開く', async () => {
    const { result, router } = setup(['/', '/settings?section=video']);
    await act(async () => result.current?.backToList());
    expect(router.state.location.pathname).toBe('/settings');
    expect(result.current?.sectionId).toBeNull();
  });
});
