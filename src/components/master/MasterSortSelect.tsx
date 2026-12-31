import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import type { SortChoice, SortDir } from '@/utils/masterSort';

const valueOf = (key: string, dir: SortDir) => `${key}:${dir}`;

interface Props {
  options: readonly SortChoice[];
  sortKey: string | null;
  sortDir: SortDir;
  onChange: (key: string, dir: SortDir) => void;
}

/** 一覧の並べ替え。項目と向きの組を 1 行ずつ並べ、1 回で選べるようにする（向きのボタンを別に置かない） */
export function MasterSortSelect({ options, sortKey, sortDir, onChange }: Props) {
  const handleChange = (value: string) => {
    const choice = options.find((o) => valueOf(o.key, o.dir) === value);
    if (choice) onChange(choice.key, choice.dir);
  };
  return (
    <Select value={sortKey === null ? '' : valueOf(sortKey, sortDir)} onValueChange={handleChange}>
      {/* 末尾の「多い順 / 少ない順」が切れると向きが分からないので、長い項目では文字に合わせて広げる。
          下限の 150px は、375px 幅で絞り込み・追加と 1 行に収まる上限 */}
      <SelectTrigger className='h-9 min-w-37.5 text-sm bg-card border-border'>
        <SelectValue placeholder='並び替え' />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={valueOf(o.key, o.dir)} value={valueOf(o.key, o.dir)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
