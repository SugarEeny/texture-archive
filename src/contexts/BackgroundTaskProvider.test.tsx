import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockIsAdmin = true;
vi.mock('./AuthContext', () => ({
  useAuth: () => ({ isAdmin: mockIsAdmin })
}));
vi.mock('../services/api/backgroundTasksApi');

import { backgroundTasksApi } from '../services/api/backgroundTasksApi';
import { BackgroundTaskProvider } from './BackgroundTaskProvider';
import { useBackgroundTaskPresence, useBackgroundTasks } from './BackgroundTaskContext';
import type { TaskSnapshot } from '../types/backgroundTasks';

const makeTask = (over: Partial<TaskSnapshot> = {}): TaskSnapshot => ({
  id: 'fingerprint-backfill',
  label: '指紋の計算',
  status: 'running',
  done: 1,
  total: 10,
  steps: [],
  detail: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: null,
  etaMs: null,
  failures: [],
  failureCount: 0,
  summary: null,
  counters: [],
  recent: [],
  ...over
});

/** 規約により、レンダー回数は外側変数への再代入ではなく vi.fn() スパイで数える */
const taskRenders = vi.fn();
const presenceRenders = vi.fn();

/** context の中身を読み出すだけの覗き窓 */
function Probe() {
  const { tasks, refresh, cancel, dismiss } = useBackgroundTasks();
  taskRenders(tasks.length);
  return (
    <div>
      <span data-testid='count'>{tasks.length}</span>
      <button onClick={refresh}>refresh</button>
      <button onClick={() => void cancel('fingerprint-backfill')}>cancel</button>
      <button onClick={() => void dismiss('fingerprint-backfill')}>dismiss</button>
    </div>
  );
}

/** 有無だけを読む側（アプリシェル相当） */
function PresenceProbe() {
  const has = useBackgroundTaskPresence();
  presenceRenders(has);
  return <span data-testid='presence'>{String(has)}</span>;
}

const renderProvider = () =>
  render(
    <BackgroundTaskProvider>
      <Probe />
      <PresenceProbe />
    </BackgroundTaskProvider>
  );

beforeEach(() => {
  mockIsAdmin = true;
  taskRenders.mockReset();
  presenceRenders.mockReset();
  vi.mocked(backgroundTasksApi.listBackgroundTasks).mockReset().mockResolvedValue([]);
  vi.mocked(backgroundTasksApi.cancelBackgroundTask).mockReset().mockResolvedValue(null);
  vi.mocked(backgroundTasksApi.dismissBackgroundTask).mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe('BackgroundTaskProvider', () => {
  it('マウント時に 1 回だけ取得する', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('0'));
    expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalledTimes(1);
  });

  it('取得したタスクを配る', async () => {
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockResolvedValue([makeTask()]);
    renderProvider();

    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
    expect(screen.getByTestId('presence')).toHaveTextContent('true');
  });

  // 非 admin が叩いても 403 が返るだけなので、そもそも撒かない
  it('admin でなければ一度も取得しない', async () => {
    mockIsAdmin = false;
    renderProvider();

    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('0'));
    expect(backgroundTasksApi.listBackgroundTasks).not.toHaveBeenCalled();
  });

  // アイドル時にリクエストを撒かないのがこの設計の要点
  it('走っているものが無ければ繰り返し取得しない', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockResolvedValue([
      makeTask({ status: 'succeeded', finishedAt: '2026-01-01T00:01:00.000Z' })
    ]);
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalledTimes(1);
  });

  it('走行中は間隔を空けて取得し続ける', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockResolvedValue([makeTask()]);
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('presence')).toHaveTextContent('true'));

    const before = vi.mocked(backgroundTasksApi.listBackgroundTasks).mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(vi.mocked(backgroundTasksApi.listBackgroundTasks).mock.calls.length).toBeGreaterThan(
      before
    );
  });

  it('取得に失敗しても画面を壊さない', async () => {
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockRejectedValue(new Error('圏外'));
    renderProvider();
    await waitFor(() => expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalled());
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('refresh で取り直す', async () => {
    renderProvider();
    await waitFor(() => expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByText('refresh'));
    await waitFor(() => expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalledTimes(2));
  });

  it('中断を要求したら状態を取り直す', async () => {
    renderProvider();
    await waitFor(() => expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByText('cancel'));
    expect(backgroundTasksApi.cancelBackgroundTask).toHaveBeenCalledWith('fingerprint-backfill');
    await waitFor(() => expect(backgroundTasksApi.listBackgroundTasks).toHaveBeenCalledTimes(2));
  });

  // 破棄は即座に効くので、次の取得を待たずに手元から消す
  it('破棄したら待たずに一覧から消える', async () => {
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockResolvedValue([
      makeTask({ status: 'succeeded' })
    ]);
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));

    await userEvent.click(screen.getByText('dismiss'));
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('0'));
  });
});

describe('有無だけを配る Context', () => {
  // アプリシェル（ヘッダー・サイドバー）がタスク配列を購読すると、走査中ずっと
  // 数秒おきに全体が再レンダリングされる。真偽値を別 Context にしてある理由
  it('進捗が動いても有無の購読側は再レンダリングされない', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let done = 1;
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockImplementation(() =>
      Promise.resolve([makeTask({ done: done++ })])
    );
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('presence')).toHaveTextContent('true'));

    const presenceBefore = presenceRenders.mock.calls.length;
    const tasksBefore = taskRenders.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });

    // 中身を読む側は進捗のたびに動く
    expect(taskRenders.mock.calls.length).toBeGreaterThan(tasksBefore);
    // 有無だけを読む側は動かない
    expect(presenceRenders.mock.calls.length).toBe(presenceBefore);
  });

  it('タスクが現れたときだけ有無が変わる', async () => {
    vi.mocked(backgroundTasksApi.listBackgroundTasks).mockResolvedValue([]);
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('presence')).toHaveTextContent('false'));
  });
});

describe('useBackgroundTasks', () => {
  it('Provider の外で使ったら分かる形で落とす', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/BackgroundTaskProvider/);
    spy.mockRestore();
  });
});
