import type { ReactNode } from 'react';
import { Tag } from '../common/Tag';
import { RelationThumb } from './RelationThumb';
import { RelationProgress } from './RelationProgress';
import { externalHref, relationRoleLabel } from '../../utils/contentRelationDisplay';
import { getContentTypeLabel } from '../../utils/contentTypeVisual';
import type { RelationValue, RelationWork } from '../../types/contentRelation';
import { cn } from '@/lib/utils';

interface Props {
  relation: RelationValue;
  /** detail = 関連タブ（進捗とメモの段を持つ） / compact = フォーム欄（2 行に収める） */
  variant?: 'detail' | 'compact';
  /** 右端の操作（⋮ や編集・解除） */
  actions?: ReactNode;
  /** 所持の相手を開く。渡さなければ所持の行は押せない（下書きを持つ画面から離れないため） */
  onOpenWork?: (work: RelationWork) => void;
}

const metaText = (relation: RelationValue): string[] =>
  relation.work
    ? [getContentTypeLabel(relation.work.contentTypeId), relation.work.platformName ?? '']
    : ['未所持', relation.external.host];

const joinMeta = (parts: (string | null)[]) => parts.filter(Boolean).join(' · ');

const BODY_CLASS = 'flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left';

/** 本体の部分。所持は詳細へ、未所持は外部サイトへ。どちらでもなければただの箱 */
function RowBody({
  relation,
  onOpenWork,
  children
}: Pick<Props, 'relation' | 'onOpenWork'> & { children: ReactNode }) {
  const { work, external } = relation;
  const href = external ? externalHref(external.url) : null;
  if (href) {
    return (
      <a
        href={href}
        target='_blank'
        rel='noopener noreferrer'
        className={cn(BODY_CLASS, 'transition-colors hover:bg-accent')}
      >
        {children}
      </a>
    );
  }
  if (work && onOpenWork) {
    return (
      <button
        type='button'
        onClick={() => onOpenWork(work)}
        className={cn(BODY_CLASS, 'transition-colors hover:bg-accent')}
      >
        {children}
      </button>
    );
  }
  return <div className={BODY_CLASS}>{children}</div>;
}

/** 関連付け 1 件の行。区切り線は並べる側が引く */
export function RelationRow({ relation, variant = 'detail', actions, onOpenWork }: Props) {
  const { work, external, note } = relation;
  const title = work ? work.title : external.title;
  const compact = variant === 'compact';
  const roleTag = <Tag>{relationRoleLabel(relation.role)}</Tag>;

  return (
    <div data-testid='relation-row' className='flex items-center gap-2 py-2'>
      <RowBody relation={relation} onOpenWork={onOpenWork}>
        <RelationThumb work={work} />
        {compact && roleTag}
        <span className='flex min-w-0 flex-1 flex-col gap-1'>
          <span className='flex min-w-0 items-center gap-2'>
            {!compact && roleTag}
            <span className='truncate text-sm font-medium'>{title}</span>
          </span>
          {compact ? (
            <span className='truncate text-[11px] text-muted-foreground'>
              {joinMeta([...metaText(relation), note])}
            </span>
          ) : (
            <>
              <span className='flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground'>
                {work && (
                  <RelationProgress percent={work.progressPercent} isCompleted={work.isCompleted} />
                )}
                <span className='truncate'>{joinMeta(metaText(relation))}</span>
              </span>
              {note && <span className='text-xs break-words'>{note}</span>}
            </>
          )}
        </span>
      </RowBody>
      {actions && <div className='flex shrink-0 items-center gap-1'>{actions}</div>}
    </div>
  );
}
