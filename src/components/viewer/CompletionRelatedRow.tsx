import type { ContentRelationDto, RelationWork } from '../../types/contentRelation';
import { externalHref, relationRoleLabel } from '../../utils/contentRelationDisplay';
import { canOpenInViewer } from '../../utils/relatedWorks';
import { CompletionCardCaption, CompletionCardThumb } from './CompletionCardBody';
import { COMPLETION_CARD } from './completionCardStyles';
import { ExternalWorkPlaceholder } from './ExternalWorkPlaceholder';

interface Props {
  relations: ContentRelationDto[];
  onOpenWork: (work: RelationWork) => void;
}

function RelatedCard({
  relation,
  onOpenWork
}: {
  relation: ContentRelationDto;
  onOpenWork: Props['onOpenWork'];
}) {
  const { work, external } = relation;
  const roleLabel = relationRoleLabel(relation.role);
  const caption = (
    <CompletionCardCaption
      label={external ? `${roleLabel} · 未所持` : roleLabel}
      title={work ? work.title : external.title}
    />
  );

  if (work) {
    return (
      <button
        type='button'
        onClick={() => onOpenWork(work)}
        className={`${COMPLETION_CARD} cursor-pointer`}
      >
        <CompletionCardThumb
          src={work.thumbnailUrl}
          alt=''
          contentTypeId={work.contentTypeId}
          opensInViewer={canOpenInViewer(work)}
        />
        {caption}
      </button>
    );
  }

  const href = externalHref(external.url);
  const body = (
    <>
      <ExternalWorkPlaceholder className='w-full' />
      {caption}
    </>
  );
  return href ? (
    <a href={href} target='_blank' rel='noopener noreferrer' className={COMPLETION_CARD}>
      {body}
    </a>
  ) : (
    <div className={COMPLETION_CARD}>{body}</div>
  );
}

/** 読了画面の「関連作品」の列。「続きの作品」の枠に出した 1 件は渡さない */
export function CompletionRelatedRow({ relations, onOpenWork }: Props) {
  if (relations.length === 0) return null;
  return (
    <section data-testid='completion-related' className='shrink-0'>
      <div className='mb-3 flex items-baseline gap-2 px-1'>
        <h3 className='text-base font-semibold text-foreground'>関連作品</h3>
        <span className='text-xs text-muted-foreground'>{relations.length}件</span>
      </div>
      <div className='scrollbar-thin scrollbar-thumb-white/10 flex gap-4 overflow-x-auto pb-2'>
        {relations.map((relation) => (
          <RelatedCard key={relation.id} relation={relation} onOpenWork={onOpenWork} />
        ))}
      </div>
    </section>
  );
}
