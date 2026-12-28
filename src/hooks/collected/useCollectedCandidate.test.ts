import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: {
    getCollectedResolved: vi.fn(),
    getCollectedList: vi.fn()
  }
}));

import { api } from '../../services/api';
import type { CollectedItem, CollectedResolved } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import { useCollectedCandidate, type CollectedCandidateParams } from './useCollectedCandidate';

const mockResolved = vi.mocked(api.getCollectedResolved);
const mockList = vi.mocked(api.getCollectedList);

function item(id: number, platformId: number): CollectedItem {
  return {
    id,
    platformId,
    platform: `サイト${platformId}`,
    platformProvisional: false,
    externalId: `RJ${id}`,
    url: 'https://example.test',
    payload: { creators: [], tagNames: [] },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: false,
    thumbnailUrl: null,
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T00:00:00.000Z',
    receivedAt: '2026-09-01T00:00:00.000Z',
    purchased: false,
    fileSetGroups: []
  };
}

function resolvedOf(id: number): CollectedResolved {
  return makeCollectedResolved({ collected: item(id, 3) });
}

const PLATFORMS = [
  { id: '3', type: 'purchase' as const },
  { id: '4', type: 'social_media' as const }
];

const BASE: CollectedCandidateParams = {
  collectedId: null,
  platformType: 'purchase',
  platforms: PLATFORMS,
  enabled: true
};

function setup(params: Partial<CollectedCandidateParams> = {}) {
  return renderHook((p: CollectedCandidateParams) => useCollectedCandidate(p), {
    initialProps: { ...BASE, ...params }
  });
}

beforeEach(() => {
  mockResolved.mockReset();
  mockList.mockReset();
  mockResolved.mockImplementation(async (id) => resolvedOf(id));
  mockList.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 1,
    counts: { all: 0, unlinked: 0, linked: 0, broken: 0 }
  });
});

describe('useCollectedCandidate - 取得', () => {
  it('collectedId があれば resolved を取得して candidate になる', async () => {
    const { result } = setup({ collectedId: 12, contentId: 9 });
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.candidate?.collected.id).toBe(12));
    expect(mockResolved).toHaveBeenCalledWith(12, 9);
    expect(result.current.isLoading).toBe(false);
    expect(mockList).not.toHaveBeenCalled();
  });

  it('鍵指定で 1 件当たればその resolved を取得する', async () => {
    mockList.mockResolvedValue({
      items: [item(20, 3)],
      total: 1,
      page: 1,
      pageSize: 1,
      counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
    });
    const { result } = setup({ contentKey: { platformId: 3, externalId: 'RJ20' } });

    await waitFor(() => expect(result.current.candidate?.collected.id).toBe(20));
    expect(mockList).toHaveBeenCalledWith({ platformId: 3, externalId: 'RJ20', pageSize: 1 });
    expect(result.current.pickerOpen).toBe(false);
  });

  // 鍵が無い作品を補完するときの入口。自動で当てられないので人に選ばせる
  it('鍵指定で 0 件ならピッカーを開き、鍵一致なしを伝える', async () => {
    const { result } = setup({ contentKey: { platformId: 3, externalId: 'NONE' } });

    await waitFor(() => expect(result.current.pickerOpen).toBe(true));
    expect(result.current.noKeyMatch).toBe(true);
    expect(result.current.candidate).toBeNull();
    expect(mockResolved).not.toHaveBeenCalled();
  });

  it('enabled が false のあいだは何も取得しない', async () => {
    const { result } = setup({ collectedId: 12, enabled: false });
    await act(async () => {});
    expect(mockResolved).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it('取得に失敗したら error を持ち、読み込み中ではなくなる', async () => {
    mockResolved.mockRejectedValue(new Error('採録が見つかりません'));
    const { result } = setup({ collectedId: 99 });

    await waitFor(() => expect(result.current.error).toBe('採録が見つかりません'));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.candidate).toBeNull();
  });
});

describe('useCollectedCandidate - ピッカー', () => {
  it('開いたときだけ未紐付け一覧を取り、ページの種別で濾す', async () => {
    mockList.mockResolvedValue({
      items: [item(1, 3), item(2, 4), item(3, 3)],
      total: 3,
      page: 1,
      pageSize: 100,
      counts: { all: 3, unlinked: 3, linked: 0, broken: 0 }
    });
    const { result } = setup();
    expect(mockList).not.toHaveBeenCalled();

    act(() => result.current.openPicker());

    await waitFor(() => expect(result.current.unlinked?.map((i) => i.id)).toEqual([1, 3]));
    expect(mockList).toHaveBeenCalledWith({ linked: false, pageSize: 100 });
  });

  // 購入の情報がある採録は、サイトの種別によらず購入の追加ページへ送られる（collectedDestinationKind）。
  // ピッカーも同じ行き先で濾さないと、サブスク種別サイトの購入が購入ページの候補から消える
  it('購入の情報がある採録は、サイトの種別によらず購入ページのピッカーに出る', async () => {
    mockList.mockResolvedValue({
      items: [
        { ...item(1, 4), purchased: true },
        { ...item(2, 3), purchased: false },
        { ...item(3, 4), purchased: false }
      ],
      total: 3,
      page: 1,
      pageSize: 100,
      counts: { all: 3, unlinked: 3, linked: 0, broken: 0 }
    });
    const { result } = setup();

    act(() => result.current.openPicker());

    await waitFor(() => expect(result.current.unlinked?.map((i) => i.id)).toEqual([1, 2]));
  });

  it('pick(id) で resolved を取得して candidate にし、ピッカーを閉じる', async () => {
    const { result } = setup();
    act(() => result.current.openPicker());

    await act(async () => {
      await result.current.pick(7);
    });

    expect(result.current.candidate?.collected.id).toBe(7);
    expect(result.current.pickerOpen).toBe(false);
  });

  it('clearCandidate で candidate を捨てる', async () => {
    const { result } = setup({ collectedId: 12 });
    await waitFor(() => expect(result.current.candidate).not.toBeNull());

    act(() => result.current.clearCandidate());

    expect(result.current.candidate).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });
});
