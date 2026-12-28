import { describe, it, expect } from 'vitest';
import { groupHistoryByDay } from './groupHistoryByDay';
import { createMockUploadTask } from '../../test-utils/mockUploadTask';

// ローカル時刻で組み立てる（TZ に依存させない）
const at = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min).toISOString();
const done = (id: string, finishedAt: string) =>
  createMockUploadTask({ id, status: 'completed', finishedAt, startedAt: finishedAt });

describe('groupHistoryByDay', () => {
  const now = new Date(2026, 10, 21, 22, 0);

  it('今日・昨日・それ以前に分け、入力の並びを保つ', () => {
    const groups = groupHistoryByDay(
      [
        done('a', at(2026, 11, 21, 21, 31)),
        done('b', at(2026, 11, 21, 9)),
        done('c', at(2026, 11, 20, 23, 59)),
        done('d', at(2026, 11, 19))
      ],
      now
    );
    expect(groups.map((g) => [g.dateKey, g.relative, g.tasks.map((t) => t.id)])).toEqual([
      ['2026/11/21', '今日', ['a', 'b']],
      ['2026/11/20', '昨日', ['c']],
      ['2026/11/19', null, ['d']]
    ]);
  });

  it('日付は終わった時刻で決める（日付をまたいだ送信は終了日）', () => {
    const t = createMockUploadTask({
      status: 'completed',
      startedAt: at(2026, 11, 20, 23, 50),
      finishedAt: at(2026, 11, 21, 0, 10)
    });
    expect(groupHistoryByDay([t], now)[0].relative).toBe('今日');
  });

  it('月・年をまたぐ「昨日」も判定できる', () => {
    const groups = groupHistoryByDay([done('a', at(2026, 12, 31, 20))], new Date(2027, 0, 1, 8, 0));
    expect(groups[0]).toMatchObject({ dateKey: '2026/12/31', relative: '昨日' });
  });

  it('空なら空', () => {
    expect(groupHistoryByDay([], now)).toEqual([]);
  });
});
