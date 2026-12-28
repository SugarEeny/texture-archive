import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RelationWork } from '../../types/contentRelation';
import { externalHref } from '../../utils/contentRelationDisplay';
import type { RelatedMenuEntry } from '../../utils/relatedWorks';
import { RelationThumb } from '../relations/RelationThumb';
import { FLOATING_HOVER, FLOATING_TEXT_MUTED } from './floatingMenuStyles';

interface Props {
  entry: RelatedMenuEntry;
  onOpenWork: (work: RelationWork) => void;
  /** 外部サイトを開いた後にメニューを閉じる */
  onOpenExternal: () => void;
}

const ITEM = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left';

/** 「関連作品」メニューの 1 件。所持はビューアーで開き、未所持は別タブ */
export function ViewerRelationMenuItem({ entry, onOpenWork, onOpenExternal }: Props) {
  const { work, external } = entry.relation;
  const href = external ? externalHref(external.url) : null;
  const body: ReactNode = (
    <>
      <RelationThumb work={work} />
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className={cn('truncate text-[11px]', FLOATING_TEXT_MUTED)}>{entry.label}</span>
        <span className='truncate text-xs font-semibold'>{work ? work.title : external.title}</span>
        <span className={cn('truncate text-[11px]', FLOATING_TEXT_MUTED)}>{entry.detail}</span>
      </span>
      {external && (
        <ExternalLink className={cn('size-3.5 shrink-0', FLOATING_TEXT_MUTED)} aria-hidden />
      )}
    </>
  );

  if (work) {
    return (
      <button type='button' className={cn(ITEM, FLOATING_HOVER)} onClick={() => onOpenWork(work)}>
        {body}
      </button>
    );
  }
  return href ? (
    <a
      href={href}
      target='_blank'
      rel='noopener noreferrer'
      className={cn(ITEM, FLOATING_HOVER)}
      onClick={onOpenExternal}
    >
      {body}
    </a>
  ) : (
    <div className={ITEM}>{body}</div>
  );
}
