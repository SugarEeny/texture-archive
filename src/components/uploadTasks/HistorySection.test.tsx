import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../services/api/uploadTasksApi', () => ({
  uploadTasksApi: {
    listUploadTasks: vi.fn(),
    createUploadTask: vi.fn(),
    postUploadTaskEvent: vi.fn()
  }
}));

import { uploadTasksApi } from '../../services/api/uploadTasksApi';
import { HistorySection } from './HistorySection';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';
import type { UploadTaskListResponse } from '../../../server/helpers/uploadTasks/uploadTaskTypes';

const list = vi.mocked(uploadTasksApi.listUploadTasks);
const counts = { all: 3, completed: 2, failed: 1, cancelled: 0 };

type IoCallback = (entries: Array<{ isIntersecting: boolean }>) => void;
const observers: IoCallback[] = [];

beforeEach(() => {
  list.mockReset();
  observers.length = 0;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IoCallback) {
        observers.push(cb);
      }
      observe() {}
      disconnect() {}
    }
  );
});
afterEach(() => vi.unstubAllGlobals());

function ymd(daysAgo: number, h: number) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, h, 0).toISOString();
}

function res(
  tasks: ReturnType<typeof createMockUploadTask>[],
  over: Partial<UploadTaskListResponse> = {}
): UploadTaskListResponse {
  return { tasks, nextCursor: null, counts, total: tasks.length, ...over };
}

function ui(userId?: string, refreshKey?: number, showUser = false) {
  return (
    <MemoryRouter>
      <HistorySection showUser={showUser} userId={userId} refreshKey={refreshKey} />
    </MemoryRouter>
  );
}

function setup(userId?: string) {
  render(ui(userId));
}

describe('HistorySection', () => {
  it('日付ごとに「今日」「昨日」の区切りで並べ、総件数バッジを出す', async () => {
    list.mockResolvedValue(
      res([
        createMockUploadTask({
          id: 'a',
          title: '今日の作品',
          status: 'completed',
          finishedAt: ymd(0, 9),
          startedAt: ymd(0, 8)
        }),
        createMockUploadTask({
          id: 'b',
          title: '昨日の作品',
          status: 'failed',
          finishedAt: ymd(1, 9),
          startedAt: ymd(1, 8)
        })
      ])
    );
    setup();
    expect(await screen.findByText('今日の作品')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^今日 \d{4}\/\d{2}\/\d{2}$/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^昨日 / })).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('履歴が無ければ空状態と、管理者には作品を追加する 3 つの入口', async () => {
    list.mockResolvedValue(res([], { counts: { all: 0, completed: 0, failed: 0, cancelled: 0 } }));
    render(ui(undefined, undefined, true));
    expect(await screen.findByText('アップロードの履歴はまだありません')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/contents/add/purchase',
      '/contents/add/subscription',
      '/contents/add/social-media'
    ]);
  });

  it('追加できない一般ユーザーには入口を出さない', async () => {
    list.mockResolvedValue(res([], { counts: { all: 0, completed: 0, failed: 0, cancelled: 0 } }));
    setup();
    expect(await screen.findByText('アップロードの履歴はまだありません')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('チップで結果を絞り込むと取り直す。0 件なら絞り込みの空表示', async () => {
    list.mockResolvedValueOnce(
      res([createMockUploadTask({ id: 'a', status: 'completed', finishedAt: ymd(0, 9) })])
    );
    setup();
    await screen.findByText('作品A');
    list.mockResolvedValueOnce(res([]));
    await userEvent.click(screen.getByRole('radio', { name: /取り消し/ }));
    expect(await screen.findByText('該当する履歴はありません')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'cancelled' }));
  });

  it('userId を渡すと絞り込んで取る', async () => {
    list.mockResolvedValue(res([]));
    setup('u7');
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u7' }))
    );
  });

  it('続きがあればフッターに件数を出し、目印が見えたら続きを読み込む', async () => {
    list.mockResolvedValueOnce(
      res([createMockUploadTask({ id: 'a', status: 'completed', finishedAt: ymd(0, 9) })], {
        nextCursor: 'c1',
        total: 1284
      })
    );
    setup();
    expect(await screen.findByTestId('history-footer')).toHaveTextContent(
      '下へスクロールすると続きを読み込みます（1 / 1,284 件）'
    );
    list.mockResolvedValueOnce(
      res([
        createMockUploadTask({
          id: 'b',
          title: '続きの作品',
          status: 'completed',
          finishedAt: ymd(0, 8)
        })
      ])
    );
    observers[observers.length - 1]([{ isIntersecting: true }]);
    expect(await screen.findByText('続きの作品')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c1' }));
  });

  it('refreshKey が変わったら取り直す。結果フィルタは保つ', async () => {
    list.mockResolvedValue(
      res([createMockUploadTask({ id: 'a', status: 'completed', finishedAt: ymd(0, 9) })])
    );
    const { rerender } = render(ui(undefined, 0));
    await screen.findByText('作品A');
    await userEvent.click(screen.getByRole('radio', { name: /完了/ }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'completed' }))
    );
    const calls = list.mock.calls.length;

    list.mockResolvedValue(
      res([
        createMockUploadTask({
          id: 'n',
          title: '新しく終わった作品',
          status: 'completed',
          finishedAt: ymd(0, 10)
        })
      ])
    );
    rerender(ui(undefined, 1));
    expect(await screen.findByText('新しく終わった作品')).toBeInTheDocument();
    expect(list.mock.calls.length).toBe(calls + 1);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ result: 'completed' }));
    expect(screen.getByRole('radio', { name: /完了/ })).toHaveAttribute('aria-checked', 'true');

    // 同じ値の再描画では取り直さない
    rerender(ui(undefined, 1));
    expect(list.mock.calls.length).toBe(calls + 1);
  });

  it('取得に失敗したらエラーと再読み込み', async () => {
    list.mockImplementationOnce(async () => {
      throw new Error('boom');
    });
    setup();
    expect(await screen.findByText('boom')).toBeInTheDocument();
    list.mockResolvedValueOnce(
      res([createMockUploadTask({ id: 'a', status: 'completed', finishedAt: ymd(0, 9) })])
    );
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(await screen.findByText('作品A')).toBeInTheDocument();
  });
});
