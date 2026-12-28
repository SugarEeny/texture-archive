import { Check } from 'lucide-react';
import { RelationThumb } from './RelationThumb';
import { unavailableReason, type RelationCandidate } from '../../hooks/relations/relationCandidate';
import { getContentTypeLabel } from '../../utils/contentTypeVisual';
import { cn } from '@/lib/utils';

export interface RelationExclusions {
  selfIds: readonly number[];
  relatedIds: readonly number[];
}

interface Props {
  candidates: RelationCandidate[];
  selectedId: number | null;
  exclusions: RelationExclusions;
  onSelect: (candidate: RelationCandidate) => void;
}

export function RelationCandidateList({ candidates, selectedId, exclusions, onSelect }: Props) {
  return (
    <ul className='space-y-1'>
      {candidates.map((candidate) => {
        const reason = unavailableReason(candidate.id, exclusions.selfIds, exclusions.relatedIds);
        const selected = candidate.id === selectedId;
        const meta = [
          getContentTypeLabel(candidate.contentTypeId),
          candidate.platformName,
          candidate.authorName,
          candidate.urlMatched && 'URL が一致',
          reason
        ];
        return (
          <li key={candidate.id}>
            <button
              type='button'
              aria-pressed={selected}
              disabled={reason !== null}
              onClick={() => onSelect(candidate)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors disabled:pointer-events-none disabled:opacity-45',
                selected ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
              )}
            >
              <RelationThumb work={candidate} />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='truncate text-sm font-medium'>{candidate.title}</span>
                <span className='truncate text-[11px] text-muted-foreground'>
                  {meta.filter(Boolean).join(' · ')}
                </span>
              </span>
              {selected && <Check className='size-4 shrink-0' aria-hidden='true' />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
