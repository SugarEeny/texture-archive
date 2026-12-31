import { Checkbox } from '@/components/ui/checkbox';
import type { TagCategory } from '../../../services/api';
import type { NewTagOptions } from '../../../utils/tagInbox/tagSplitPlan';
import { TagCategorySelect } from './TagCategorySelect';

interface Props {
  /** 読み上げで、どのタグの欄かを区別する名前 */
  owner: string;
  categories: readonly TagCategory[];
  value: NewTagOptions;
  onChange: (value: NewTagOptions) => void;
}

/** 分けて新しく作るタグの、分類と成人向け（1 行） */
export function NewTagOptionsFields({ owner, categories, value, onChange }: Props) {
  return (
    <div className='flex items-center gap-3'>
      <TagCategorySelect
        label={`${owner}の分類`}
        categories={categories}
        value={value.categoryId}
        onChange={(categoryId) => onChange({ ...value, categoryId })}
        className='min-w-0 flex-1'
      />
      <label className='flex shrink-0 cursor-pointer items-center gap-2 text-sm max-lg:min-h-10'>
        <Checkbox
          checked={value.adult}
          onCheckedChange={(checked) => onChange({ ...value, adult: checked === true })}
          aria-label={`${owner}を成人向けにする`}
          className='size-4.5'
        />
        成人向け
      </label>
    </div>
  );
}
