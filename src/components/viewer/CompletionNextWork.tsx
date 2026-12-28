import { ExternalLink, Play } from 'lucide-react';
import type { NextWorkDto, RelationWork } from '../../types/contentRelation';
import { externalHref } from '../../utils/contentRelationDisplay';
import { getContentTypeLabel } from '../../utils/contentTypeVisual';
import {
  canOpenInViewer,
  continueActionLabel,
  relatedProgressLabel,
  toNextWorkEntry
} from '../../utils/relatedWorks';
import { SquareThumb } from '../common/SquareThumb';
import { Tag } from '../common/Tag';
import { Button } from '../ui/button';
import { ExternalWorkPlaceholder } from './ExternalWorkPlaceholder';

interface Props {
  nextWork: NextWorkDto;
  onOpenWork: (work: RelationWork) => void;
}

const BUTTON_CLASS = 'h-10 w-full @xl:h-9 @xl:w-auto';

/** 読了画面の最上部に置く「続きの作品」の固定枠。SP はボタンが下の段で全幅 */
export function CompletionNextWork({ nextWork, onOpenWork }: Props) {
  const { label, volumeLabel, relation } = toNextWorkEntry(nextWork);
  const { work, external, note } = relation;
  const href = external ? externalHref(external.url) : null;
  const meta = work
    ? [
        volumeLabel,
        getContentTypeLabel(work.contentTypeId),
        work.platformName,
        relatedProgressLabel(work)
      ]
    : [external.host];

  return (
    <section
      data-testid='completion-next-work'
      className='flex shrink-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 @xl:flex-row @xl:items-center @xl:justify-between'
    >
      <div className='flex min-w-0 items-center gap-3'>
        {work ? (
          <SquareThumb
            alt=''
            src={work.thumbnailUrl}
            contentTypeId={work.contentTypeId}
            iconSize={24}
            className='w-16 shrink-0'
          />
        ) : (
          <ExternalWorkPlaceholder className='w-16' />
        )}
        <div className='flex min-w-0 flex-col gap-1'>
          <p className='text-xs font-medium text-muted-foreground'>{label}</p>
          <h3 className='line-clamp-2 text-base font-bold text-foreground'>
            {work ? work.title : external.title}
          </h3>
          <div className='flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground'>
            {external && <Tag>未所持</Tag>}
            <span>{meta.filter(Boolean).join(' · ')}</span>
          </div>
          {note && <p className='text-xs break-words text-foreground'>{note}</p>}
        </div>
      </div>
      {work && (
        <Button className={BUTTON_CLASS} onClick={() => onOpenWork(work)}>
          <Play aria-hidden />
          {canOpenInViewer(work) ? continueActionLabel(work.contentTypeId) : '詳細を開く'}
        </Button>
      )}
      {href && (
        <Button asChild className={BUTTON_CLASS}>
          <a href={href} target='_blank' rel='noopener noreferrer'>
            <ExternalLink aria-hidden />
            サイトを開く
          </a>
        </Button>
      )}
    </section>
  );
}
