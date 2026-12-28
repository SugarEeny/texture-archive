import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', () => ({ apiFetch: vi.fn() }));

import { apiFetch } from '../apiFetch';
import { playQueueApi } from './playQueueApi';
import { defaultFilterState } from '../../types/contentsFilter';

const mockApiFetch = vi.mocked(apiFetch);

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
}

const empty = { tracks: [], truncated: false, limit: 500 };

beforeEach(() => {
  mockApiFetch.mockReset();
  mockApiFetch.mockResolvedValue(jsonResponse(empty));
});

const urlOf = () => String(mockApiFetch.mock.calls[0][0]);

describe('getPlayQueue', () => {
  it('絞り込みなしならクエリを付けない', async () => {
    await playQueueApi.getPlayQueue();
    expect(urlOf()).toBe('/api/contents/play-queue');
  });

  /**
   * ここが一覧と食い違うと「画面は動画だけなのに全件が鳴る」。
   * **URL のクエリを素で渡しても認識されない**（構造化パラメータから組み直すため）。
   */
  it('種別の絞り込みを ct= として送る', async () => {
    await playQueueApi.getPlayQueue({
      filters: { ...defaultFilterState, contentTypes: ['audio', 'video'] }
    });
    expect(urlOf()).toContain('ct=audio%2Cvideo');
  });

  it('検索語と並び順も送る', async () => {
    await playQueueApi.getPlayQueue({
      searchQuery: 'ばら',
      sort: [{ field: 'title', order: 'asc' }]
    });
    expect(urlOf()).toContain('searchQuery=');
    expect(urlOf()).toContain('sort=title%3Aasc');
  });

  // サーバが先頭から上限まで返すので、ページングを送ると取りこぼす
  it('ページングは送らない', async () => {
    await playQueueApi.getPlayQueue({ page: 3, pageSize: 20 });
    expect(urlOf()).not.toContain('page');
    expect(urlOf()).not.toContain('pageSize');
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false));
    await expect(playQueueApi.getPlayQueue()).rejects.toThrow();
  });
});

describe('getPlayQueueByIds', () => {
  // 「選んだ作品をキューに追加」ボタンが叩く。選択順をそのまま反映するため ids の順を保つ
  it('ids をカンマ区切りで渡す（順序を保つ）', async () => {
    await playQueueApi.getPlayQueueByIds([3, 1, 2]);
    expect(urlOf()).toBe('/api/contents/play-queue?ids=3,1,2');
  });

  it('失敗したら throw する', async () => {
    mockApiFetch.mockResolvedValue(jsonResponse(null, false));
    await expect(playQueueApi.getPlayQueueByIds([1])).rejects.toThrow();
  });
});
