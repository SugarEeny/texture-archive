import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchContentDetail, resetContentDetailCacheForTest } from './contentDetailCache';
import { createMockContentDetail } from '../test-utils/mockContentDetail';

vi.mock('../services/api', () => ({ api: { getContent: vi.fn() } }));

const { api } = await import('../services/api');
const getMock = vi.mocked(api.getContent);

/** resolve の時機を手で決められる Promise（in-flight 中かどうかを作り分けるため） */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  resetContentDetailCacheForTest();
  vi.clearAllMocks();
  getMock.mockResolvedValue(createMockContentDetail({ id: 11, title: '作品' }));
});

describe('fetchContentDetail', () => {
  // 固定表示のウィジェットを選んで設定を開くと、本体と設定欄が同じ作品を要る
  it('同じ ID の取得が走っている間は1本に束ねる', async () => {
    const d = deferred<ReturnType<typeof createMockContentDetail>>();
    getMock.mockReturnValue(d.promise);

    const a = fetchContentDetail(11);
    const b = fetchContentDetail(11);
    expect(getMock).toHaveBeenCalledTimes(1);

    d.resolve(createMockContentDetail({ id: 11, title: '作品' }));
    expect(await a).toBe(await b);
  });

  it('別の ID は束ねない', () => {
    getMock.mockReturnValue(deferred<never>().promise);
    fetchContentDetail(11);
    fetchContentDetail(12);
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  // 作品は編集され得る。持ち続けると詳細ページで直した内容が反映されない
  it('解決したら捨てる（結果は持ち続けない）', async () => {
    await fetchContentDetail(11);
    await fetchContentDetail(11);
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('失敗も握らず、次の呼び出しで取り直せる', async () => {
    getMock.mockRejectedValueOnce(new Error('boom'));
    await expect(fetchContentDetail(11)).rejects.toThrow('boom');

    await expect(fetchContentDetail(11)).resolves.toMatchObject({ id: 11 });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  // 束ねた側にも失敗が届かないと、片方だけ永遠に読み込み中になる
  it('束ねた2本の両方へ失敗が届く', async () => {
    const d = deferred<never>();
    getMock.mockReturnValue(d.promise);

    const a = fetchContentDetail(11);
    const b = fetchContentDetail(11);
    d.reject(new Error('boom'));

    await expect(a).rejects.toThrow('boom');
    await expect(b).rejects.toThrow('boom');
  });
});
