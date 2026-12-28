import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: {
    getStatsSettings: vi.fn(),
    putStatsSettings: vi.fn(),
    getUserStatsSettings: vi.fn(),
    putUserStatsSettings: vi.fn()
  }
}));

import { api } from '../services/api';
import { useStatsSettings } from './useStatsSettings';
import type { StatsSettings, UserStatsSettings } from '../services/api';

const mockGet = vi.mocked(api.getStatsSettings);
const mockPut = vi.mocked(api.putStatsSettings);
const mockGetUser = vi.mocked(api.getUserStatsSettings);
const mockPutUser = vi.mocked(api.putUserStatsSettings);

const settingsFixture = (): StatsSettings => ({
  dayBoundaryHour: 4,
  tzOffsetMinutes: 540,
  readThresholdIndex: { manga: 1, cg: 1, image: 1, novel: 2 },
  idleLimitMs: {
    manga: 300_000,
    cg: 300_000,
    image: 300_000,
    novel: 600_000,
    video: 900_000,
    audio: 900_000,
    voice: 900_000
  },
  subscriptionIdleDays: 90
});

const userFixture = (): UserStatsSettings => ({ recordViewSessions: true, recordTransfer: true });

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue(settingsFixture());
  mockGetUser.mockResolvedValue(userFixture());
  mockPut.mockImplementation(async (s) => s);
  mockPutUser.mockImplementation(async (s) => s);
});

async function renderLoaded() {
  const view = renderHook(() => useStatsSettings());
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

describe('useStatsSettings', () => {
  it('マウント時に全体設定と個人設定を取得する', async () => {
    const { result } = await renderLoaded();

    expect(result.current.settings).toEqual(settingsFixture());
    expect(result.current.userSettings).toEqual(userFixture());
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
  });

  it('取得に失敗しても loading を解除し、値は null のままにする', async () => {
    // 読み込み中のまま固まらせない（パネル側がエラー表示に切り替えられるようにする）
    mockGet.mockRejectedValue(new Error('取得できません'));
    const { result } = await renderLoaded();

    expect(result.current.settings).toBeNull();
    expect(result.current.userSettings).toBeNull();
  });

  it('patchSettings は現在値にパッチを当てた全体を PUT する', async () => {
    // サーバーは受け取った形でそのまま保存するため、部分送信すると他キーが既定へ戻る
    const { result } = await renderLoaded();

    act(() => result.current.patchSettings({ dayBoundaryHour: 0 }));

    expect(mockPut).toHaveBeenCalledWith({ ...settingsFixture(), dayBoundaryHour: 0 });
    expect(result.current.settings?.dayBoundaryHour).toBe(0);
  });

  it('setReadThreshold は指定種別だけを更新し他種別を保つ', async () => {
    const { result } = await renderLoaded();

    act(() => result.current.setReadThreshold('manga', 3));

    expect(mockPut).toHaveBeenCalledWith({
      ...settingsFixture(),
      readThresholdIndex: { manga: 3, cg: 1, image: 1, novel: 2 }
    });
  });

  it('setIdleLimit は指定種別だけを更新し他種別を保つ', async () => {
    const { result } = await renderLoaded();

    act(() => result.current.setIdleLimit('video', 1_800_000));

    expect(mockPut).toHaveBeenCalledWith({
      ...settingsFixture(),
      idleLimitMs: { ...settingsFixture().idleLimitMs, video: 1_800_000 }
    });
  });

  it('保存に失敗したら楽観更新を巻き戻す', async () => {
    // PUT /settings/stats は admin 限定。403 のときに UI が嘘をつかないようにする
    mockPut.mockRejectedValue(new Error('Forbidden'));
    const { result } = await renderLoaded();

    act(() => result.current.patchSettings({ dayBoundaryHour: 9 }));
    expect(result.current.settings?.dayBoundaryHour).toBe(9);

    await waitFor(() => expect(result.current.settings?.dayBoundaryHour).toBe(4));
  });

  it('patchUserSettings も全キーを含む全体を PUT する', async () => {
    const { result } = await renderLoaded();

    act(() => result.current.patchUserSettings({ recordViewSessions: false }));

    expect(mockPutUser).toHaveBeenCalledWith({ recordViewSessions: false, recordTransfer: true });
    expect(result.current.userSettings?.recordViewSessions).toBe(false);
  });

  it('個人設定の保存に失敗したら楽観更新を巻き戻す', async () => {
    mockPutUser.mockRejectedValue(new Error('boom'));
    const { result } = await renderLoaded();

    act(() => result.current.patchUserSettings({ recordTransfer: false }));

    await waitFor(() => expect(result.current.userSettings?.recordTransfer).toBe(true));
  });
});
