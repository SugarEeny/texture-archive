import { useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Button } from '../ui/button';
import { Tag } from '../common/Tag';
import { RelationThumb } from '../relations/RelationThumb';
import { RelationProgress } from '../relations/RelationProgress';
import { RelationActionsMenu, type RelationRowActions } from './RelationActionsMenu';
import { externalHref } from '../../utils/contentRelationDisplay';
import { getContentTypeLabel } from '../../utils/contentTypeVisual';
import type { NextWorkDto, RelationWork } from '../../types/contentRelation';

const META_CLASS = 'flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground';

function WorkMeta({ work, fromSeries }: { work: RelationWork; fromSeries: boolean }) {
  return (
    <>
      <span className={META_CLASS}>
        {fromSeries && work.volNumber != null && <Tag>第{work.volNumber}巻</Tag>}
        <RelationProgress percent={work.progressPercent} isCompleted={work.isCompleted} />
        <span>
          {[getContentTypeLabel(work.contentTypeId), work.platformName].filter(Boolean).join(' · ')}
        </span>
      </span>
      {work.uploadState && <span className={META_CLASS}>アップロード処理中</span>}
    </>
  );
}

interface Props {
  nextWork: NextWorkDto | null;
  /** 管理者にだけ渡す */
  actions?: RelationRowActions;
}

/**
 * 「続きの作品」。手で付けた続き（relation）か、同じシリーズの次の巻（series）の 1 件。
 * series は保存していない導出なので、編集・解除の操作を出さない。
 * 見出しを「続き」にしないのは、再開ボタンの「続きから」と紛れるため。
 */
export function NextWorkCard({ nextWork, actions }: Props) {
  const navigate = useNavigate();
  if (!nextWork) return null;

  const relation = nextWork.source === 'relation' ? nextWork.relation : null;
  const work = nextWork.source === 'series' ? nextWork.work : nextWork.relation.work;
  const external = relation?.external ?? null;
  const href = external ? externalHref(external.url) : null;

  return (
    <section
      data-testid='next-work-card'
      className='space-y-2 rounded-xl border border-border bg-card p-3'
    >
      <div className='flex items-baseline justify-between gap-2 text-[11px] text-muted-foreground'>
        <h2 className='font-bold tracking-[0.08em]'>続きの作品</h2>
        {nextWork.source === 'series' && <span>シリーズの次の巻</span>}
      </div>

      <div className='flex items-center gap-3'>
        <RelationThumb work={work} />
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <span className='text-sm font-medium break-words'>{work?.title ?? external?.title}</span>
          {work ? (
            <WorkMeta work={work} fromSeries={nextWork.source === 'series'} />
          ) : (
            <span className={META_CLASS}>
              <Tag>未所持</Tag>
              <span className='break-all'>{external?.host}</span>
            </span>
          )}
        </div>
        {relation && actions && <RelationActionsMenu relation={relation} actions={actions} />}
      </div>

      {relation?.note && <p className='text-xs break-words'>{relation.note}</p>}

      {work && (
        <Button
          variant='outline'
          size='sm'
          className='w-full'
          onClick={() => navigate(`/contents/${work.id}`)}
        >
          開く
        </Button>
      )}
      {href && (
        <Button asChild variant='outline' size='sm' className='w-full'>
          <a href={href} target='_blank' rel='noopener noreferrer'>
            <ExternalLink className='size-4' aria-hidden='true' />
            サイトを開く
          </a>
        </Button>
      )}
    </section>
  );
}
