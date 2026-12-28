import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../../utils/document/viewerSettings';
import { resetViewerSettingsCacheForTest } from '../../../utils/viewerSettingsCache';
import { useDocumentViewerSettings } from './useDocumentViewerSettings';

const getMock = vi.hoisted(() => vi.fn());
const putMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/api', () => ({
  api: { getViewerSettings: getMock, putViewerSettings: putMock }
}));

function serverSettings(overrides?: Record<string, unknown>) {
  const text = {
    pc: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, fontSize: 20, ...overrides },
    sp: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS }
  };
  return { manga: {}, cg: {}, image: {}, text };
}

describe('useDocumentViewerSettings', () => {
  beforeEach(() => {
    getMock.mockReset();
    putMock.mockReset();
    resetViewerSettingsCacheForTest();
  });

  it('ロード前は既定値、ロード後にサーバー設定（該当サーフェス）を返す', async () => {
    getMock.mockResolvedValue(serverSettings());
    const { result } = renderHook(() => useDocumentViewerSettings());
    expect(result.current.settings).toEqual(DEFAULT_DOCUMENT_VIEWER_SETTINGS);
    await waitFor(() => expect(result.current.settings.fontSize).toBe(20));
  });

  it('update は該当サーフェスへ patch をマージして保存する', async () => {
    getMock.mockResolvedValue(serverSettings());
    putMock.mockImplementation((s) => Promise.resolve(s));
    const { result } = renderHook(() => useDocumentViewerSettings());
    await waitFor(() => expect(result.current.settings.fontSize).toBe(20));

    await act(async () => {
      result.current.update({ writingMode: 'vertical' });
    });

    expect(putMock).toHaveBeenCalledTimes(1);
    const saved = putMock.mock.calls[0][0];
    expect(saved.text.pc.writingMode).toBe('vertical');
    expect(saved.text.pc.fontSize).toBe(20);
    expect(saved.text.sp.writingMode).toBe('horizontal');
    expect(result.current.settings.writingMode).toBe('vertical');
  });

  // 回帰: 旧バージョンで保存された settings.json は pageMode 等の新キーを持たず、
  // サーバー応答が古いと欠けたまま届く。そのまま使うと設定 UI のラジオが未選択になる
  it('サーバー応答に pageMode が欠けていても出荷時デフォルトで補完する', async () => {
    const { pageMode: _drop, ...withoutPageMode } = DEFAULT_DOCUMENT_VIEWER_SETTINGS;
    getMock.mockResolvedValue({
      manga: {},
      cg: {},
      image: {},
      text: { pc: { ...withoutPageMode, fontSize: 25 }, sp: withoutPageMode }
    });
    const { result } = renderHook(() => useDocumentViewerSettings());
    // ロード完了を fontSize で待つ（pageMode は既定マージで常に 'paged' になり待てない）
    await waitFor(() => expect(result.current.settings.fontSize).toBe(25));
    expect(result.current.settings.pageMode).toBe('paged');
  });

  it('補完後に update すると PUT の body に欠けていたキーが揃う', async () => {
    const { pageMode: _drop, ...withoutPageMode } = DEFAULT_DOCUMENT_VIEWER_SETTINGS;
    getMock.mockResolvedValue({
      manga: {},
      cg: {},
      image: {},
      // fontSize でロード完了を判定する（pageMode は既定マージで即 'paged' になり待てないため）
      text: { pc: { ...withoutPageMode, fontSize: 25 }, sp: withoutPageMode }
    });
    putMock.mockImplementation((s) => Promise.resolve(s));
    const { result } = renderHook(() => useDocumentViewerSettings());
    await waitFor(() => expect(result.current.settings.fontSize).toBe(25));

    await act(async () => {
      result.current.update({ fontSize: 18 });
    });
    expect(putMock.mock.calls[0][0].text.pc.pageMode).toBe('paged');
  });
});
