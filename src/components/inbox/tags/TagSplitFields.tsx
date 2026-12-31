import { useMemo } from 'react';
import type { TagSplitApi } from '../../../hooks/inbox/tags/useTagSplit';
import { useTagLabel } from '../../../hooks/useTagLabel';
import type { TagCategory } from '../../../services/api';
import { findSimilarTags, type TagMatchIndex } from '../../../utils/tagInbox/similarTags';
import type { NewTagOptions, SplitTarget } from '../../../utils/tagInbox/tagSplitPlan';
import { NewTagOptionsFields } from './NewTagOptionsFields';

interface Props {
  split: TagSplitApi;
  categories: readonly TagCategory[];
  matchIndex: TagMatchIndex;
}

function SplitTargetItem({
  target: { name, tag },
  options,
  onOptionsChange,
  categories,
  matchIndex
}: Omit<Props, 'split'> & {
  target: SplitTarget;
  options: NewTagOptions;
  onOptionsChange: (options: NewTagOptions) => void;
}) {
  const tagLabel = useTagLabel();
  const similar = useMemo(
    () => (tag === null ? findSimilarTags(matchIndex, name) : []),
    [matchIndex, name, tag]
  );
  // 別名で当たったときは、どのタグになるかを示す
  const label = tag === null ? null : tagLabel(tag);
  return (
    <li className='flex flex-col gap-2 rounded-lg border border-border p-2'>
      <div className='flex flex-wrap items-baseline gap-x-2 px-1'>
        <span className='text-sm font-medium wrap-anywhere'>{name}</span>
        <span className='text-xs font-medium text-muted-foreground wrap-anywhere'>
          {label === null ? '新しく作る' : `登録済み${label === name ? '' : `：${label}`}`}
        </span>
      </div>
      {similar.length > 0 && (
        <p className='px-1 text-xs font-medium text-muted-foreground wrap-anywhere'>
          似ているタグ：{similar.map((s) => s.name).join('・')}
          （同じものなら、先に「{name}」をそのタグの別名にしてください）
        </p>
      )}
      {tag === null && (
        <NewTagOptionsFields
          owner={`「${name}」`}
          categories={categories}
          value={options}
          onChange={onOptionsChange}
        />
      )}
    </li>
  );
}

/** 分ける（1 つのタグ）: 括弧の外と中が何のタグになるかを確かめ、新しく作るタグの分類を選ぶ */
export function TagSplitFields({ split, ...rest }: Props) {
  const row = split.plan.rows[0];
  if (!row) return null;
  return (
    <div className='flex flex-col gap-2'>
      <span className='text-xs font-medium'>分ける先</span>
      <ul aria-label='分ける先' className='flex flex-col gap-2'>
        <SplitTargetItem
          target={row.base}
          options={split.baseOptions}
          onOptionsChange={split.setBaseOptions}
          {...rest}
        />
        <SplitTargetItem
          target={row.inner}
          options={split.innerOptions}
          onOptionsChange={split.setInnerOptions}
          {...rest}
        />
      </ul>
    </div>
  );
}
