import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createUserSettingStore } from './createUserSettingStore';

interface Sample {
  n: number;
}

const get = vi.fn<() => Promise<Sample>>();
const put = vi.fn<(v: Sample) => Promise<Sample>>();
const store = createUserSettingStore<Sample>(get, put, 'sampleStore');

beforeEach(() => {
  store.reset();
  vi.clearAllMocks();
  get.mockResolvedValue({ n: 1 });
  put.mockImplementation(async (s) => s);
});

describe('ensureLoaded', () => {
  it('未取得なら取得して購読者へ通知する', async () => {
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.getSnapshot()).toBeNull();
    await store.ensureLoaded();
    expect(store.getSnapshot()).toEqual({ n: 1 });
    expect(listener).toHaveBeenCalled();
  });

  it('取得済みなら通信しない / 同時に呼ばれても通信は 1 回', async () => {
    await Promise.all([store.ensureLoaded(), store.ensureLoaded()]);
    await store.ensureLoaded();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('失敗したら loadFailed を立て、値は null のまま次回に取り直す', async () => {
    get.mockRejectedValueOnce(new Error('boom'));
    await store.ensureLoaded();
    expect(store.getSnapshot()).toBeNull();
    expect(store.getLoadFailed()).toBe(true);

    await store.ensureLoaded();
    expect(get).toHaveBeenCalledTimes(2);
    expect(store.getLoadFailed()).toBe(false);
    expect(store.getSnapshot()).toEqual({ n: 1 });
  });

  it('get が同期例外を投げても拾う', async () => {
    get.mockImplementationOnce(() => {
      throw new Error('sync');
    });
    await expect(store.ensureLoaded()).resolves.toBeUndefined();
    expect(store.getLoadFailed()).toBe(true);
  });
});

describe('save', () => {
  it('先に反映し、成功したら true', async () => {
    const seen: Array<Sample | null> = [];
    store.subscribe(() => seen.push(store.getSnapshot()));
    await expect(store.save({ n: 5 })).resolves.toBe(true);
    expect(seen[0]).toEqual({ n: 5 });
    expect(put).toHaveBeenCalledWith({ n: 5 });
  });

  it('失敗したら直前の値へ戻して false', async () => {
    await store.ensureLoaded();
    put.mockRejectedValueOnce(new Error('boom'));
    await expect(store.save({ n: 9 })).resolves.toBe(false);
    expect(store.getSnapshot()).toEqual({ n: 1 });
  });

  it('put が同期例外を投げても戻す', async () => {
    await store.ensureLoaded();
    put.mockImplementationOnce(() => {
      throw new Error('sync');
    });
    await expect(store.save({ n: 9 })).resolves.toBe(false);
    expect(store.getSnapshot()).toEqual({ n: 1 });
  });
});

describe('invalidate / reset', () => {
  it('invalidate で値を捨て、通知し、次回取り直す', async () => {
    await store.ensureLoaded();
    const listener = vi.fn();
    store.subscribe(listener);
    store.invalidate();
    expect(store.getSnapshot()).toBeNull();
    expect(listener).toHaveBeenCalled();
    await store.ensureLoaded();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('reset で購読者・値・失敗状態を初期化する', async () => {
    get.mockRejectedValueOnce(new Error('boom'));
    await store.ensureLoaded();
    const listener = vi.fn();
    store.subscribe(listener);
    store.reset();
    expect(store.getLoadFailed()).toBe(false);
    store.invalidate();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('フック', () => {
  it('useValue は未取得なら取得を始め、値を返す', async () => {
    const { result } = renderHook(() => store.useValue());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual({ n: 1 }));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('useValueReadOnly は取得を始めないが、他が取得した値は受け取る', async () => {
    const { result } = renderHook(() => store.useValueReadOnly());
    await Promise.resolve();
    expect(get).not.toHaveBeenCalled();
    expect(result.current).toBeNull();

    await store.ensureLoaded();
    await waitFor(() => expect(result.current).toEqual({ n: 1 }));
  });

  it('useLoadFailed は失敗を購読できる', async () => {
    const { result } = renderHook(() => store.useLoadFailed());
    expect(result.current).toBe(false);
    get.mockRejectedValueOnce(new Error('boom'));
    await store.ensureLoaded();
    await waitFor(() => expect(result.current).toBe(true));
  });
});
