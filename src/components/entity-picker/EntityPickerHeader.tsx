import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { SearchInput } from '../common/SearchInput';
import { PeopleViewToggle } from '../people/PeopleViewToggle';
import type { PeopleViewMode } from '@/utils/peopleViewStore';

/** entityPickerViewStore の EntityPickerViewMode と同義。ストア未使用でも使えるよう素の union で受ける */
type PickerViewMode = 'card' | 'compact';

interface EntityPickerHeaderProps {
  title: string;
  query: string;
  onQueryChange: (q: string) => void;
  viewMode: PickerViewMode;
  onViewModeChange: (m: PickerViewMode) => void;
  /** creator のときだけ出す役割セレクトの現在値。未指定なら未選択 */
  role?: string;
  onRoleChange?: (role: string) => void;
  /** 未指定（または空）なら役割セレクトを出さない（publisher 用） */
  creatorTypes?: readonly { id: string; name: string }[];
  resultCount: number;
  /** モーダルを閉じる。単一選択モードではフッターが無く、ここが唯一の明示的な閉じる導線になる */
  onClose: () => void;
}

/**
 * 人物選択モーダルのヘッダー。検索 / 役割 / 表示形式 / 結果件数を1段に収める。
 *
 * 表示形式の呼び名の読み替えはこのヘッダー内で閉じる: `PeopleViewToggle` は一覧画面と共用の
 * 部品で `'card' | 'list'` しか知らない。一方このモーダルは行密度の違いを名前に出したいので
 * `'compact'` を使う。トグルを改造せず、ここで `'compact' ⇄ 'list'` を相互変換して吸収する。
 */
export function EntityPickerHeader({
  title,
  query,
  onQueryChange,
  viewMode,
  onViewModeChange,
  role,
  onRoleChange,
  creatorTypes,
  resultCount,
  onClose
}: EntityPickerHeaderProps) {
  const handleClear = () => onQueryChange('');
  const toggleValue: PeopleViewMode = viewMode === 'compact' ? 'list' : 'card';
  const handleToggleChange = (mode: PeopleViewMode) => {
    onViewModeChange(mode === 'list' ? 'compact' : 'card');
  };

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center gap-2'>
        <h2 className='text-base font-semibold'>{title}</h2>
        <span className='ml-auto shrink-0 text-xs tabular-nums text-muted-foreground'>
          {resultCount}件
        </span>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='閉じる'
          className='-mr-1 size-7 shrink-0 text-muted-foreground'
          onClick={onClose}
        >
          <X size={16} />
        </Button>
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        <SearchInput
          value={query}
          onChange={onQueryChange}
          onClear={handleClear}
          placeholder='名前で検索...'
          className='min-w-48 flex-1 bg-background'
        />
        {creatorTypes !== undefined && creatorTypes.length > 0 && (
          <Select value={role ?? ''} onValueChange={onRoleChange}>
            <SelectTrigger size='sm' aria-label='役割' className='w-32 bg-background border-border'>
              <SelectValue placeholder='役割' />
            </SelectTrigger>
            {/* z-[80]: UnifiedModal の backdrop(z-60)/カード(z-70) より前面に出す。既定の z-50 の
                ままだと候補がカードの背後に開き、次のクリックが backdrop に当たってモーダルごと
                閉じる（→ .claude/rules/frontend-conventions.md） */}
            <SelectContent className='z-[80]'>
              {creatorTypes.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <PeopleViewToggle value={toggleValue} onChange={handleToggleChange} />
      </div>
    </div>
  );
}
