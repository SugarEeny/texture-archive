import { Button } from '@/components/ui/button';
import { SquareThumb } from '../../common/SquareThumb';
import type { MatchCandidate } from '../../../services/api/inboxApi';

interface Props {
  candidates: MatchCandidate[];
  isLoading: boolean;
  onAdopt: (contentId: number) => void;
  onDismiss: () => void;
}

/** 件数の丸バッジ（CollectedOptionList.tsx と同じ値） */
const COUNT_BADGE =
  'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground';

/**
 * 未紐付けの採録に対する題名の似た作品候補。**値は反映しない** — 「採用」で商品 ID（鍵）を
 * 入れるだけで、値の反映は一括反映の1本に任せる（`useMatchCandidates.link` と同じ役割分担）。
 * 読み込み中は何も描かない（骨格が先にあるので空白で十分）
 */
export function CollectedCandidateSection({ candidates, isLoading, onAdopt, onDismiss }: Props) {
  if (isLoading || candidates.length === 0) return null;

  return (
    <section className='flex flex-col gap-2'>
      <div className='flex items-center gap-2'>
        <h3 className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
          似た作品
        </h3>
        <span className={COUNT_BADGE}>{candidates.length}</span>
      </div>
      <p className='text-xs text-muted-foreground'>
        題名の似た作品が既にあります。同じ作品なら「採用」で商品 ID
        を入れます。値の反映は一括反映で行います
      </p>
      <div className='border-y border-border'>
        {candidates.map((candidate) => (
          <div key={candidate.contentId} className='flex h-11 items-center gap-3'>
            <SquareThumb
              src={candidate.thumbnailUrl}
              alt={candidate.title}
              className='size-8 shrink-0 rounded-sm'
              iconSize={14}
            />
            <span className='flex-1 truncate text-sm'>{candidate.title}</span>
            <span className='text-[11px] font-medium tabular-nums text-muted-foreground'>
              {Math.round(candidate.score * 100)}%
            </span>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => onAdopt(candidate.contentId)}
            >
              採用
            </Button>
          </div>
        ))}
      </div>
      <Button type='button' variant='ghost' size='sm' className='w-fit' onClick={onDismiss}>
        どれも違う
      </Button>
    </section>
  );
}
