import { useMemo, useState } from 'react';
import { FLUSH_PX_5 } from '../utils/safeArea';
import { PeriodSelector } from '../components/stats/PeriodSelector';
import { resolvePeriodRange, type StatsPeriodId } from '../components/stats/statsPeriod';
import {
  useStatsActivity,
  useStatsLibrary,
  useStatsRankings,
  useStatsTags,
  useStatsMoney,
  useStatsHealth
} from '../hooks/useStatsQueries';
import type { StatsRankingMetric } from '../services/api/statsReadTypes';
import { ActivitySummarySection } from '../components/stats/sections/ActivitySummarySection';
import { ContentTypeSection } from '../components/stats/sections/ContentTypeSection';
import { GrowthSection } from '../components/stats/sections/GrowthSection';
import { RankingSection } from '../components/stats/sections/RankingSection';
import { HabitSection } from '../components/stats/sections/HabitSection';
import { MoneySection } from '../components/stats/sections/MoneySection';
import { HealthSection } from '../components/stats/sections/HealthSection';
import { TagSection } from '../components/stats/sections/TagSection';

/** 統計のスコープ。個人 = 自分の閲覧だけ / 全体 = サーバー全ユーザー */
export type StatsScope = 'me' | 'all';

const SCOPES: { id: StatsScope; label: string }[] = [
  { id: 'me', label: '自分' },
  { id: 'all', label: '全体' }
];

/**
 * 統計ページ。
 *
 * **スコープと期間はページが1つだけ持ち、全ての節へ同じ値を配る。** 節ごとに状態を持たせると
 * 同じ画面に別々の期間の数字が並び、比較できなくなる。
 *
 * **取得もページで行い、節は受け取ったデータを描くだけにする**（節のテストがフックのモックを
 * 必要としない）。金銭の節は非 admin で 403 になるが、フックが forbidden フラグで返すので
 * ページはそれをそのまま渡し、節が自分で静かに畳む。
 */
export default function StatsPage() {
  const [scope, setScope] = useState<StatsScope>('me');
  const [period, setPeriod] = useState<StatsPeriodId>('30d');
  const [metric, setMetric] = useState<StatsRankingMetric>('time');

  // 期間の解決は毎レンダー同じ値になるよう固定する（フックの依存はプリミティブ）
  const range = useMemo(() => resolvePeriodRange(period), [period]);
  const common = { scope, from: range.from, to: range.to };

  const daily = useStatsActivity({ ...common, granularity: 'day' });
  const hourly = useStatsActivity({ ...common, granularity: 'hour' });
  const weekdayHourly = useStatsActivity({ ...common, granularity: 'weekdayHour' });
  const library = useStatsLibrary({ scope });
  const rankings = useStatsRankings({ ...common, metric });
  const tags = useStatsTags(common);
  const money = useStatsMoney(common);
  const health = useStatsHealth({ scope });

  return (
    <div className={`h-full overflow-y-auto py-4 sm:py-5 ${FLUSH_PX_5}`}>
      <div className='mx-auto max-w-3xl'>
        <h1 className='mb-1 text-lg font-semibold max-lg:sr-only'>統計</h1>
        <p className='mb-4 text-sm text-muted-foreground'>
          閲覧の記録と蔵書の内訳をまとめて確認できます。
        </p>

        <div className='mb-4 flex flex-wrap items-center gap-2'>
          <div
            role='group'
            aria-label='集計範囲'
            className='inline-flex gap-0.5 rounded-lg bg-muted p-0.5'
          >
            {SCOPES.map((s) => (
              <button
                key={s.id}
                type='button'
                aria-pressed={scope === s.id}
                onClick={() => scope !== s.id && setScope(s.id)}
                className={`rounded-lg px-3 py-1 text-xs transition-colors ${
                  scope === s.id
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <PeriodSelector value={period} onChange={setPeriod} />
        </div>

        <div className='space-y-6 pb-6'>
          <ActivitySummarySection
            activity={daily.data}
            isLoading={daily.isLoading}
            forbidden={daily.forbidden}
          />
          <HabitSection
            daily={daily.data}
            hourly={hourly.data}
            weekdayHourly={weekdayHourly.data}
            isLoading={daily.isLoading}
            forbidden={daily.forbidden}
          />
          <RankingSection
            rankings={rankings.data}
            metric={metric}
            onMetricChange={setMetric}
            isLoading={rankings.isLoading}
            forbidden={rankings.forbidden}
          />
          <ContentTypeSection
            library={library.data}
            isLoading={library.isLoading}
            forbidden={library.forbidden}
          />
          <GrowthSection
            library={library.data}
            isLoading={library.isLoading}
            forbidden={library.forbidden}
          />
          <TagSection
            tags={tags.data}
            isLoading={tags.isLoading}
            error={tags.error}
            forbidden={tags.forbidden}
          />
          <MoneySection
            data={money.data}
            isLoading={money.isLoading}
            error={money.error}
            forbidden={money.forbidden}
          />
          <HealthSection
            health={health.data}
            isLoading={health.isLoading}
            error={health.error}
            forbidden={health.forbidden}
          />
        </div>
      </div>
    </div>
  );
}
