import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { TagCategory } from '../../../services/api';

const NONE = 'none';

interface Props {
  label: string;
  categories: readonly TagCategory[];
  value: number | null;
  onChange: (id: number | null) => void;
  className?: string;
}

/** 新しく登録するタグの分類（未分類も選べる） */
export function TagCategorySelect({ label, categories, value, onChange, className }: Props) {
  return (
    <Select
      value={value === null ? NONE : String(value)}
      onValueChange={(v) => onChange(v === NONE ? null : Number(v))}
    >
      <SelectTrigger aria-label={label} className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className='z-[80]'>
        <SelectItem value={NONE}>未分類</SelectItem>
        {categories.map((c) => (
          <SelectItem key={c.id} value={String(c.id)}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
