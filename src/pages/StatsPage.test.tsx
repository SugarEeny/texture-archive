import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * 節は「受け取ったデータを描くだけ」なので、ページのテストでは呼び出し引数だけを見る。
 * `vi.mock` のファクトリは巻き上げられるため、記録先も `vi.hoisted` で作る。
 */
const calls = vi.hoisted(() => ({
  list: [] as { name: string; props: Record<string, unknown> }[]
}));

function stub(name: string) {
  return (props: Record<string, unknown>) => {
    calls.list.push({ name, props });
    return <div data-testid={name} />;
  };
}

vi.mock('../components/stats/sections/ActivitySummarySection', () => ({
  ActivitySummarySection: stub('activity')
}));
vi.mock('../components/stats/sections/ContentTypeSection', () => ({
  ContentTypeSection: stub('contentType')
}));
vi.mock('../components/stats/sections/GrowthSection', () => ({ GrowthSection: stub('growth') }));
vi.mock('../components/stats/sections/RankingSection', () => ({ RankingSection: stub('ranking') }));
vi.mock('../components/stats/sections/HabitSection', () => ({ HabitSection: stub('habit') }));
vi.mock('../components/stats/sections/MoneySection', () => ({ MoneySection: stub('money') }));
vi.mock('../components/stats/sections/HealthSection', () => ({ HealthSection: stub('health') }));
vi.mock('../components/stats/sections/TagSection', () => ({ TagSection: stub('tag') }));

const hookCalls = vi.hoisted(() => ({ list: [] as Record<string, unknown>[] }));
const emptyResult = {
  data: null,
  isLoading: false,
  error: null,
  forbidden: false,
  reload: vi.fn()
};
vi.mock('../hooks/useStatsQueries', () => {
  const record = (params: Record<string, unknown>) => {
    hookCalls.list.push(params);
    return emptyResult;
  };
  return {
    useStatsActivity: record,
    useStatsLibrary: record,
    useStatsRankings: record,
    useStatsTags: record,
    useStatsMoney: record,
    useStatsHealth: record
  };
});

import StatsPage from './StatsPage';

beforeEach(() => {
  calls.list = [];
  hookCalls.list = [];
});

/** 直近のレンダーで指定の節に渡された props */
const propsOf = (name: string) => calls.list.filter((c) => c.name === name).at(-1)?.props ?? {};

describe('StatsPage', () => {
  it('全ての節を並べる', () => {
    render(<StatsPage />);
    for (const id of [
      'activity',
      'contentType',
      'growth',
      'ranking',
      'habit',
      'money',
      'health',
      'tag'
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('既定は個人スコープ・直近30日', () => {
    render(<StatsPage />);
    const activity = hookCalls.list[0];
    expect(activity.scope).toBe('me');
    // 30日ぶんの範囲が入る（全期間なら from/to は付かない）
    expect(typeof activity.from).toBe('string');
    expect(typeof activity.to).toBe('string');
  });

  it('スコープを全体に切り替えると全ての取得へ伝わる', async () => {
    const user = userEvent.setup();
    render(<StatsPage />);
    hookCalls.list = [];

    await user.click(screen.getByRole('button', { name: '全体' }));

    expect(hookCalls.list.length).toBeGreaterThan(0);
    // 節ごとに別々のスコープを持たせない（同じ画面に別条件の数字を並べない）
    expect(hookCalls.list.every((c) => c.scope === 'all')).toBe(true);
  });

  it('期間を全期間にすると from/to を送らない', async () => {
    // サーバ側は「全期間」に固定センチネルの既定を持つ。値を載せるとキャッシュが共有されない
    const user = userEvent.setup();
    render(<StatsPage />);
    hookCalls.list = [];

    await user.click(screen.getByRole('button', { name: '全期間' }));

    const withRange = hookCalls.list.filter((c) => 'from' in c);
    expect(withRange.every((c) => c.from === undefined && c.to === undefined)).toBe(true);
  });

  it('習慣の節には日別・時間帯・曜日×時間帯の3軸を渡す', () => {
    render(<StatsPage />);
    const granularities = hookCalls.list.map((c) => c.granularity).filter(Boolean);
    expect(granularities).toEqual(expect.arrayContaining(['day', 'hour', 'weekdayHour']));
  });

  it('ランキングの指標を切り替えると取得し直す', async () => {
    const user = userEvent.setup();
    render(<StatsPage />);
    const onMetricChange = propsOf('ranking').onMetricChange as (m: string) => void;
    hookCalls.list = [];

    await user.click(screen.getByTestId('ranking')); // 何もしないクリック（再レンダーの基準）
    onMetricChange('bytes');

    // 指標は親が持つ（取得のたびに投げ直すため）
    await user.click(screen.getByTestId('ranking'));
    expect(hookCalls.list.some((c) => c.metric === 'bytes')).toBe(true);
  });

  it('金銭の 403 は節へそのまま渡す（ページ側でエラー表示しない）', () => {
    render(<StatsPage />);
    expect(propsOf('money')).toHaveProperty('forbidden');
    // ページ自身は金銭に関する文言を出さない
    expect(screen.queryByText(/管理者/)).toBeNull();
  });
});
