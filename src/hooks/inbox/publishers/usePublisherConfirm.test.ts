import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: { rememberSitePublisher: vi.fn() }
}));

import { api } from '../../../services/api';
import { ApiError } from '../../../services/apiFetch';
import { createMockPublisherInboxItem as mk } from '../../../test-utils/mockPublisherInboxItem';
import type { PublisherSelection } from '../../../utils/publishers/publisherInboxView';
import { usePublisherConfirm } from './usePublisherConfirm';

const mockRemember = vi.mocked(api.rememberSitePublisher);
const cand = (id: number) => ({ id, name: `P${id}`, via: 'name' as const });

function setup(selections: Record<number, PublisherSelection | null> = {}) {
  const reload = vi.fn();
  const onConfirmed = vi.fn();
  const selectionOf = (item: { profileId: number; candidate: { id: number } | null }) =>
    item.profileId in selections
      ? selections[item.profileId]
      : item.candidate
        ? { id: item.candidate.id, name: `P${item.candidate.id}`, created: false }
        : null;
  const hook = renderHook(() => usePublisherConfirm({ selectionOf, reload, onConfirmed }));
  return { ...hook, reload, onConfirmed };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRemember.mockResolvedValue({ outcome: 'created' });
});

describe('usePublisherConfirm: canConfirm', () => {
  it('対応先が無ければ押せない', () => {
    const { result } = setup();
    expect(result.current.canConfirm(mk({ profileId: 1 }))).toBe(false);
  });
  it('未確定で対応先があれば押せる', () => {
    const { result } = setup();
    expect(result.current.canConfirm(mk({ profileId: 1, candidate: cand(5) }))).toBe(true);
  });
  it('確定済みは、覚えた対応と違う選択のときだけ押せる', () => {
    const item = mk({ profileId: 1, remembered: { id: 5, name: 'P5' } });
    const same = setup({ 1: { id: 5, name: 'P5', created: false } });
    expect(same.result.current.canConfirm(item)).toBe(false);
    const diff = setup({ 1: { id: 6, name: 'P6', created: false } });
    expect(diff.result.current.canConfirm(item)).toBe(true);
  });
});

describe('usePublisherConfirm: confirm', () => {
  it('対応を送り、成功したらその行を隠して一覧を取り直し、件数を知らせる', async () => {
    const { result, reload, onConfirmed } = setup();
    const item = mk({ profileId: 1, platformId: 3, externalId: 'x1', candidate: cand(5) });
    await act(() => result.current.confirm(item));
    expect(mockRemember).toHaveBeenCalledWith({
      platformId: 3,
      publisherExternalId: 'x1',
      publisherId: 5
    });
    expect(result.current.isHidden(item)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledWith(1);
  });

  it('取り直し後に覚えた対応が変わった行は、再び見える', async () => {
    const { result } = setup({ 1: { id: 6, name: 'P6', created: false } });
    const before = mk({ profileId: 1, remembered: { id: 5, name: 'P5' } });
    await act(() => result.current.confirm(before));
    expect(result.current.isHidden(before)).toBe(true);
    const after = mk({ profileId: 1, remembered: { id: 6, name: 'P6' } });
    expect(result.current.isHidden(after)).toBe(false);
  });

  it('失敗は行のエラー。隠さず、件数も知らせない', async () => {
    mockRemember.mockRejectedValue(new ApiError(404, 'パブリッシャーがありません'));
    const { result, onConfirmed } = setup();
    const item = mk({ profileId: 1, candidate: cand(5) });
    await act(() => result.current.confirm(item));
    expect(result.current.errorOf(item)).toBe('パブリッシャーがありません');
    expect(result.current.isHidden(item)).toBe(false);
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it('押せない行は何も送らない', async () => {
    const { result } = setup();
    await act(() => result.current.confirm(mk({ profileId: 1 })));
    expect(mockRemember).not.toHaveBeenCalled();
  });

  it('実行中は二重に押せない', async () => {
    let resolve: (v: { outcome: 'created' }) => void = () => {};
    mockRemember.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = setup();
    const item = mk({ profileId: 1, candidate: cand(5) });
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.confirm(item);
    });
    expect(result.current.isPending(item)).toBe(true);
    await act(() => result.current.confirm(item));
    expect(mockRemember).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ outcome: 'created' });
      await first;
    });
    expect(result.current.isPending(item)).toBe(false);
  });
});

describe('usePublisherConfirm: confirmAll', () => {
  const targets = [1, 2, 3].map((n) => {
    const item = mk({ profileId: n, externalId: `x${n}`, candidate: cand(n * 10) });
    return { item, publisherId: n * 10 };
  });

  it('直列に回し、取り直しと件数通知は最後に 1 回', async () => {
    const { result, reload, onConfirmed } = setup();
    await act(() => result.current.confirmAll(targets));
    expect(mockRemember.mock.calls.map((c) => c[0].publisherId)).toEqual([10, 20, 30]);
    expect(targets.every((t) => result.current.isHidden(t.item))).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledWith(3);
    expect(result.current.isRunningAll).toBe(false);
    expect(result.current.progress).toBeNull();
  });

  it('途中の失敗は行のエラーにして続ける', async () => {
    mockRemember
      .mockResolvedValueOnce({ outcome: 'created' })
      .mockRejectedValueOnce(new ApiError(404, 'ない'))
      .mockResolvedValueOnce({ outcome: 'created' });
    const { result, onConfirmed } = setup();
    await act(() => result.current.confirmAll(targets));
    expect(mockRemember).toHaveBeenCalledTimes(3);
    expect(result.current.errorOf(targets[1].item)).toBe('ない');
    expect(result.current.isHidden(targets[1].item)).toBe(false);
    expect(onConfirmed).toHaveBeenCalledWith(2);
  });

  it('進捗を k / n で出す', async () => {
    const gates: Array<(v: { outcome: 'created' }) => void> = [];
    mockRemember.mockImplementation(() => new Promise((r) => gates.push(r)));
    const { result } = setup();
    let run: Promise<void> = Promise.resolve();
    act(() => {
      run = result.current.confirmAll(targets);
    });
    expect(result.current.progress).toEqual({ done: 0, total: 3 });
    expect(result.current.isRunningAll).toBe(true);
    await act(async () => {
      gates[0]({ outcome: 'created' });
      await Promise.resolve();
    });
    expect(result.current.progress).toEqual({ done: 1, total: 3 });
    await act(async () => {
      for (let i = 1; i < 3; i += 1) {
        await vi.waitFor(() => expect(gates[i]).toBeDefined());
        gates[i]({ outcome: 'created' });
      }
      await run;
    });
  });

  it('実行中は二重に走らない', async () => {
    const gates: Array<(v: { outcome: 'created' }) => void> = [];
    mockRemember.mockImplementation(() => new Promise((r) => gates.push(r)));
    const { result } = setup();
    let run: Promise<void> = Promise.resolve();
    act(() => {
      run = result.current.confirmAll(targets.slice(0, 1));
    });
    await act(() => result.current.confirmAll(targets));
    expect(mockRemember).toHaveBeenCalledTimes(1);
    await act(async () => {
      gates[0]({ outcome: 'created' });
      await run;
    });
  });

  it('まとめて実行中は 1 行ずつの確定も押せない', async () => {
    const gates: Array<(v: { outcome: 'created' }) => void> = [];
    mockRemember.mockImplementation(() => new Promise((r) => gates.push(r)));
    const { result } = setup();
    let run: Promise<void> = Promise.resolve();
    act(() => {
      run = result.current.confirmAll(targets.slice(0, 1));
    });
    expect(result.current.canConfirm(targets[1].item)).toBe(false);
    await act(async () => {
      gates[0]({ outcome: 'created' });
      await run;
    });
  });
});
