import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';

interface SortOption {
  key: string;
  label: string;
}

interface Props {
  options: SortOption[];
  sortKey: string | null;
  sortDir: 'asc' | 'desc';
  onToggle: (key: string) => void;
}

export function MasterSortSelect({ options, sortKey, onToggle }: Props) {
  return (
    <Select value={sortKey ?? ''} onValueChange={(v) => onToggle(v)}>
      <SelectTrigger className='h-9 w-36 text-sm bg-card border-border'>
        <SelectValue placeholder='並び替え' />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.key} value={o.key}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
