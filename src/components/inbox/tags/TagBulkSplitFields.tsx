import { Virtuoso } from 'react-virtuoso';
import type { TagSplitApi } from '../../../hooks/inbox/tags/useTagSplit';
import type { TagCategory } from '../../../services/api';
import type { NewTagOptions, SplitRow } from '../../../utils/tagInbox/tagSplitPlan';
import { NewTagOptionsFields } from './NewTagOptionsFields';

interface Props {
  split: TagSplitApi;
  categories: readonly TagCategory[];
}

const ROW_HEIGHT = 48;
/** これより多ければ枠の中で送る */
const ROWS_SHOWN = 5;

function SplitPreviewRow({ row }: { row: SplitRow }) {
  return (
    <div className='flex h-12 flex-col justify-center border-b border-border px-1'>
      <span className='truncate text-xs text-muted-foreground'>{row.name}</span>
      <span className='truncate text-sm'>
        <span aria-hidden>→ </span>
        {[row.base, row.inner].map(({ name, tag }, i) => (
          <span key={i}>
            {i > 0 && ' + '}
            {name}
            {tag === null && <span className='ml-1 text-xs text-primary'>新規</span>}
          </span>
        ))}
      </span>
    </div>
  );
}

function NewTagGroup({
  place,
  names,
  ...fields
}: {
  place: string;
  names: readonly string[];
  categories: readonly TagCategory[];
  value: NewTagOptions;
  onChange: (value: NewTagOptions) => void;
}) {
  if (names.length === 0) return null;
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='text-xs font-medium'>
        {place}から新しく作る {names.length.toLocaleString()} 個
      </span>
      <NewTagOptionsFields owner={place} {...fields} />
    </div>
  );
}

/** 分ける（まとめて）: 括弧の外と中で分けた結果を確かめ、新しく作るタグの分類を選ぶ */
export function TagBulkSplitFields({ split, categories }: Props) {
  const { plan } = split;
  const height = ROW_HEIGHT * Math.min(plan.rows.length, ROWS_SHOWN);
  return (
    <div className='flex flex-col gap-3'>
      {plan.rows.length > 0 && (
        <Virtuoso
          data={plan.rows}
          fixedItemHeight={ROW_HEIGHT}
          style={{ height }}
          computeItemKey={(_, row) => row.name}
          itemContent={(_, row) => <SplitPreviewRow row={row} />}
        />
      )}
      {plan.skipped.length > 0 && (
        <p className='text-xs font-medium text-muted-foreground'>
          {plan.skipped.length.toLocaleString()} 件は分けずに一覧へ残します（括弧が無いか 2
          組ある、括弧の中が衣装のタグではないなど）
        </p>
      )}
      <NewTagGroup
        place='括弧の外'
        names={plan.newBase}
        categories={categories}
        value={split.baseOptions}
        onChange={split.setBaseOptions}
      />
      <NewTagGroup
        place='括弧の中'
        names={plan.newInner}
        categories={categories}
        value={split.innerOptions}
        onChange={split.setInnerOptions}
      />
    </div>
  );
}
