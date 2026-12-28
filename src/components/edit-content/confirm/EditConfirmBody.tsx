import { FileText, Info, Layers, Link2, Tag as TagIcon } from 'lucide-react';
import type { EditConfirmView } from './buildEditConfirmView';
import type { ConfirmEntitySources } from './confirmEntityVisual';
import { ConfirmArticleRows } from './ConfirmArticleRows';
import { ConfirmRelationRows } from './ConfirmRelationRows';
import { ConfirmCreatorChip, ConfirmTagChip } from './ConfirmChips';
import { ConfirmFieldTable, ConfirmLabelRow } from './ConfirmFieldTable';
import { ConfirmSection } from './ConfirmSection';
import { VariantDiffList } from '../VariantDiffList';

interface Props {
  view: EditConfirmView;
  sources: ConfirmEntitySources;
}

function TagCreatorRows({ view, sources }: Props) {
  const { tags, creators } = view;
  return (
    <>
      {(tags.added.length > 0 || tags.removed.length > 0) && (
        <ConfirmLabelRow label='タグ'>
          <div className='flex flex-wrap gap-1'>
            {tags.added.map((n) => (
              <ConfirmTagChip key={`+${n}`} name={n} change='add' />
            ))}
            {tags.removed.map((n) => (
              <ConfirmTagChip key={`-${n}`} name={n} change='del' />
            ))}
          </div>
        </ConfirmLabelRow>
      )}
      {(creators.added.length > 0 || creators.removed.length > 0) && (
        <ConfirmLabelRow label='クリエイター'>
          <div className='flex flex-wrap gap-1'>
            {creators.added.map((c, i) => (
              <ConfirmCreatorChip key={`+${i}`} creator={c} change='add' sources={sources} />
            ))}
            {creators.removed.map((c, i) => (
              <ConfirmCreatorChip key={`-${i}`} creator={c} change='del' sources={sources} />
            ))}
          </div>
        </ConfirmLabelRow>
      )}
    </>
  );
}

/** 変更確認の本文（節は中身がある時だけ出す） */
export function EditConfirmBody({ view, sources }: Props) {
  const { rows, tags, creators, articles, relations, variants, others } = view;
  const hasPeople =
    tags.added.length + tags.removed.length + creators.added.length + creators.removed.length > 0;
  const hasArticles =
    !!articles &&
    (articles.added.length + articles.updated.length + articles.removed.length > 0 ||
      articles.mainBody);
  return (
    <>
      {rows.length > 0 && (
        <ConfirmSection icon={Info} title='基本情報'>
          <ConfirmFieldTable rows={rows} sources={sources} />
        </ConfirmSection>
      )}
      {hasPeople && (
        <ConfirmSection icon={TagIcon} title='タグ・クリエイター'>
          <TagCreatorRows view={view} sources={sources} />
        </ConfirmSection>
      )}
      {hasArticles && articles && (
        <ConfirmSection icon={FileText} title='記事'>
          <ConfirmArticleRows changes={articles} />
        </ConfirmSection>
      )}
      {relations.length > 0 && (
        <ConfirmSection icon={Link2} title='関連付け'>
          <ConfirmRelationRows rows={relations} />
        </ConfirmSection>
      )}
      {variants && (
        <ConfirmSection icon={Layers} title='バリアント' caption={variants.caption}>
          <VariantDiffList items={variants.items} sources={sources} />
        </ConfirmSection>
      )}
      {others.length > 0 && (
        <ConfirmLabelRow label='その他'>
          <ul className='flex flex-col gap-1 text-xs text-muted-foreground'>
            {others.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </ConfirmLabelRow>
      )}
    </>
  );
}
