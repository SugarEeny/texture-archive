import { ArrowUpDown } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import type { FolderImportSort } from '@/types/folderImport';

const SORT_LABELS: Record<FolderImportSort, string> = {
  path: 'フォルダ順',
  target: '一致した作品ごと'
};

interface Props {
  value: FolderImportSort;
  onChange: (sort: FolderImportSort) => void;
}

/** 照合の一覧の並び順 */
export function MatchSortSelect({ value, onChange }: Props) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as FolderImportSort)}>
      <SelectTrigger aria-label='並び順' className='shrink-0 text-xs font-medium max-lg:mr-auto'>
        <ArrowUpDown aria-hidden className='size-3.5' />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(SORT_LABELS) as FolderImportSort[]).map((sort) => (
          <SelectItem key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
