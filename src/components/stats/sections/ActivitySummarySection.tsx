import { useState } from 'react';
import { Clock, Eye, FileText, Library, Type } from 'lucide-react';
import { StatTile } from '../StatTile';
import { formatCount, formatDuration } from '../statsFormat';
import { SectionGroup, SectionSkeleton } from './SectionFrame';
import type { StatsActivity } from '../../../services/api';

interface ActivitySummarySectionProps {
  /** 期間内の合計。取得前・取得失敗はどちらも null */
  activity: Pick<StatsActivity, 'totals'> | null;
  isLoading?: boolean;
  /** 403。節の存在ごと隠す（エラー表示にもしない） */
  forbidden?: boolean;
}

/** 時間の基準。壁時計 = 画面を開いていた実時間 / 作品尺 = 動画・音声が進んだ時間 */
type TimeBasis = 'active' | 'content';

const TIME_BASES: { id: TimeBasis; label: string; hint: string }[] = [
  { id: 'active', label: '壁時計', hint: '画面を開いていた実時間' },
  { id: 'content', label: '作品尺', hint: '動画・音声が進んだ時間' }
];

/** タイル 1 段ぶんの高さ。取得の前後でページが跳ねないよう実物と合わせる */
const SKELETON_HEIGHT = 104;

/** 1 つでも記録があるか。全部 0 なら空のタイルを並べるより「記録なし」と言うほうが早い */
function hasAnyRecord(totals: StatsActivity['totals']): boolean {
  return (
    totals.activeMs > 0 ||
    totals.contentMs > 0 ||
    totals.sessions > 0 ||
    totals.countedSessions > 0 ||
    totals.readPages > 0 ||
    totals.readChars > 0 ||
    totals.viewedContents > 0
  );
}

function BasisToggle({ value, onChange }: { value: TimeBasis; onChange: (id: TimeBasis) => void }) {
  return (
    <div
      role='group'
      aria-label='時間の基準'
      className='inline-flex gap-0.5 rounded-lg bg-muted p-0.5'
    >
      {TIME_BASES.map((basis) => {
        const selected = basis.id === value;
        return (
          <button
            key={basis.id}
            type='button'
            aria-pressed={selected}
            onClick={selected ? undefined : () => onChange(basis.id)}
            className={`rounded-lg px-2.5 py-1 text-xs whitespace-nowrap transition-colors ${
              selected
                ? 'bg-card font-medium text-foreground shadow-raised'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            {basis.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 閲覧サマリー。期間内の合計をタイルで並べる。
 *
 * **種別に依存する数字（ページ・文字・作品尺）は記録がある時だけ出す** —
 * 動画しか見ない蔵書では常に 0 のタイルが並ぶことになり、情報が増えないどころか
 * 「自分には関係ない指標」を毎回読み飛ばす負担になる。
 */
export function ActivitySummarySection({
  activity,
  isLoading,
  forbidden
}: ActivitySummarySectionProps) {
  const [basis, setBasis] = useState<TimeBasis>('active');

  if (forbidden) return null;
  if (isLoading && !activity) return <SectionSkeleton height={SKELETON_HEIGHT} />;
  if (!activity) return null;

  const { totals } = activity;
  // 作品尺が無い期間で「作品尺」が選ばれたままだと 0 秒が出続けるので、表示側の基準も壁時計へ戻す
  const canSwitch = totals.contentMs > 0;
  const current = canSwitch ? basis : 'active';
  const time = current === 'content' ? TIME_BASES[1] : TIME_BASES[0];

  if (!hasAnyRecord(totals)) {
    return (
      <SectionGroup title='閲覧サマリー' icon={Clock}>
        <p className='rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground'>
          この期間の閲覧記録はありません
        </p>
      </SectionGroup>
    );
  }

  return (
    <SectionGroup title='閲覧サマリー' icon={Clock}>
      {canSwitch && <BasisToggle value={current} onChange={setBasis} />}

      <div className='grid grid-cols-2 gap-3 sm:grid-cols-3'>
        <StatTile
          label='総閲覧時間'
          icon={Clock}
          value={formatDuration(current === 'content' ? totals.contentMs : totals.activeMs)}
          hint={time.hint}
        />
        <StatTile
          label='閲覧回数'
          icon={Eye}
          value={`${formatCount(totals.countedSessions)}回`}
          hint={totals.sessions > totals.countedSessions ? '3秒未満の空振りを除く' : undefined}
        />
        <StatTile
          label='閲覧作品数'
          icon={Library}
          value={`${formatCount(totals.viewedContents)}件`}
        />
        {totals.readPages > 0 && (
          <StatTile
            label='総ページ数'
            icon={FileText}
            value={`${formatCount(totals.readPages)}ページ`}
            hint={
              totals.skimmedPages > 0
                ? `ざっと見 ${formatCount(totals.skimmedPages)}ページ`
                : undefined
            }
          />
        )}
        {totals.readChars > 0 && (
          <StatTile
            label='総文字数'
            icon={Type}
            value={`${formatCount(totals.readChars)}文字`}
            hint={
              totals.skimmedChars > 0
                ? `ざっと見 ${formatCount(totals.skimmedChars)}文字`
                : undefined
            }
          />
        )}
      </div>
    </SectionGroup>
  );
}
