import { memo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';

export interface CarryoverCardItem {
  candidate: CarryoverCandidate;
  /** 引き継げる項目の要約。例: 「クレジット・タグ・シリーズ ほか2件」 */
  summary: string;
}

interface Props {
  item: CarryoverCardItem;
  onPick: (candidate: CarryoverCandidate) => void;
}

/**
 * サムネ枠。角丸は `rounded-sm`(4px) に留める（表紙絵を丸く抜くと絵柄が削れて見分けが付かなくなる。
 * EntitySuggestionRow のシリーズと同じ理由。docs/design_system.md §4 の例外）。
 * 画像が無いときは PeopleAvatar と同様に頭文字で代替する。
 */
function Thumbnail({ title, thumbnailUrl }: { title: string; thumbnailUrl: string | null }) {
  const base =
    'size-10 shrink-0 overflow-hidden rounded-sm bg-muted flex items-center justify-center text-muted-foreground/70 text-sm font-bold select-none';

  if (thumbnailUrl === null) return <div className={base}>{title.charAt(0)}</div>;

  return (
    <div className={base}>
      <img src={thumbnailUrl} alt={title} className='h-full w-full object-cover' />
    </div>
  );
}

/**
 * 類似度の見せ方。score >= 1 は「巻数を除いた幹が完全一致」＝同じシリーズの番号違いという
 * 意味なので、100% と出すよりその事実を言う方が読み手の判断が速い。
 */
function scoreLabel(score: number): string {
  return score >= 1 ? '番号違い' : `類似 ${Math.round(score * 100)}%`;
}

/**
 * 引き継ぎ候補1件ぶんのカード。サムネ / タイトル / 類似度 / 要約 / 「引き継ぐ」を1行に詰める。
 * タイトル入力のたびにリストごと再レンダーされるので、変化していないカードは `memo` で止める。
 */
export const CarryoverCandidateCard = memo(function CarryoverCandidateCard({
  item,
  onPick
}: Props) {
  const { candidate } = item;

  return (
    <div className='flex items-center gap-3 rounded-lg bg-card p-2'>
      <Thumbnail title={candidate.title} thumbnailUrl={candidate.thumbnailUrl} />
      <div className='min-w-0 flex-1 space-y-0.5'>
        <div className='flex items-center gap-2'>
          <span className='min-w-0 truncate text-sm font-medium'>{candidate.title}</span>
          <Badge variant='secondary' className='font-normal tabular-nums'>
            {scoreLabel(candidate.score)}
          </Badge>
        </div>
        <p className='truncate text-xs text-muted-foreground'>{item.summary}</p>
      </div>
      <Button type='button' size='sm' onClick={() => onPick(candidate)}>
        引き継ぐ
      </Button>
    </div>
  );
});
