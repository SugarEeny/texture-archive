import { useMemo, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { isImeKeyEvent } from '@/utils/imeGuard';
import { useMasterData } from '@/contexts/useMasterData';
import { useEntitySuggestions } from '@/contexts/useEntitySuggestions';
import { EntitySuggestionList } from '@/components/entity-picker/EntitySuggestionList';
import { EntityPickerModal } from '@/components/entity-picker/EntityPickerModal';
import {
  rankEntitySuggestions,
  usageBoundaryLabel,
  type RankedSuggestion
} from '@/utils/entitySuggestions';
import { isExistingEntityName } from '@/utils/entityNameMatch';
import type { EntitySuggestionItem } from '@/services/api';

/** 一度に描画する候補数の上限。並べ替えた後に切るので上位は落ちない */
const SUGGESTION_LIMIT = 50;

interface Props {
  role: string;
  name: string;
  onRoleChange: (role: string) => void;
  onNameChange: (name: string) => void;
  /** 候補から選んだとき。id が確定しているので人物ごと渡す */
  onSelectEntity: (person: EntitySuggestionItem) => void;
  /** 手入力のまま確定したとき（Enter / 「+「〇〇」を追加」） */
  onSelectName: (name: string) => void;
  /** 候補モーダルで確定したとき。現在の役割で全員を積む */
  onSelectPeople: (people: EntitySuggestionItem[]) => void;
  creatorTypes: { id: string; name: string }[];
  /** 選択中の作品形式。'' なら総件数で並ぶ */
  contentTypeId: string;
  /** 既に選択済みの作者の id（候補から外す） */
  excludeIds?: ReadonlySet<number>;
  className?: string;
}

/**
 * クレジット入力の候補パネル。候補は `useEntitySuggestions` から取り、
 * `rankEntitySuggestions` で「一致度 → 作品形式別の実績件数 → 名前順」に並べる。
 * 作品形式名の解決に使うマスタも Context から取るため、呼び出し側は id だけ渡せばよい。
 */
export function CreatorCandidatePanel({
  role,
  name,
  onRoleChange,
  onNameChange,
  onSelectEntity,
  onSelectName,
  onSelectPeople,
  creatorTypes,
  contentTypeId,
  excludeIds,
  className
}: Props) {
  const { creators } = useEntitySuggestions();
  const { contentTypes } = useMasterData();
  const [pickerOpen, setPickerOpen] = useState(false);

  const ranked = useMemo(
    () =>
      rankEntitySuggestions(creators, {
        query: name,
        contentTypeId,
        excludeIds,
        limit: SUGGESTION_LIMIT
      }),
    [creators, name, contentTypeId, excludeIds]
  );

  // 完全一致の候補が無ければ新規追加行を出す（候補が0件のときも出る）。
  // trim するのは addByName が trim してから保存するため（比較する値と保存する値を揃える）。
  // 本名だけでなく別名にも一致すれば既存扱い（保存時の解決順「本名 → 別名 → 新規作成」に合わせる）
  const trimmedName = name.trim();
  const showNewEntry =
    trimmedName !== '' &&
    !isExistingEntityName(
      ranked.map((r) => r.person),
      trimmedName
    );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !isImeKeyEvent(e)) {
      e.preventDefault();
      onSelectName(name);
    }
  };

  const handleSelect = (item: RankedSuggestion) => {
    onSelectEntity(item.person);
  };

  const handleAddNew = () => {
    onSelectName(trimmedName);
  };

  // mousedown を止めないと input からフォーカスが外れ、click が届く前に候補が閉じる
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const openPicker = () => setPickerOpen(true);

  return (
    <div
      className={cn('flex flex-col h-64 bg-muted rounded-xl border border-border px-2', className)}
    >
      <div className='flex items-center gap-1.5 border-b border-border shrink-0'>
        <Select value={role} onValueChange={onRoleChange}>
          <SelectTrigger
            className='w-24 h-7 shrink-0 text-xs border-0 shadow-none focus:ring-0'
            style={{ backgroundColor: 'transparent' }}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {creatorTypes.map((ct) => (
              <SelectItem key={ct.id} value={ct.id}>
                {ct.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className='w-px h-4 bg-border shrink-0' />
        <input
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder='名前を入力...'
          className='h-7 text-sm flex-1 bg-transparent outline-none placeholder:text-muted-foreground pl-2'
          autoComplete='off'
        />
        <button
          type='button'
          aria-label='一覧から選ぶ'
          onClick={openPicker}
          className='shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground'
        >
          <LayoutGrid size={14} />
        </button>
      </div>
      <div className='flex-1 overflow-y-auto pb-2'>
        <EntitySuggestionList
          kind='creator'
          items={ranked}
          activeIndex={-1}
          onSelect={handleSelect}
          boundaryLabel={usageBoundaryLabel(contentTypeId, contentTypes)}
        />
        {showNewEntry && (
          <button
            type='button'
            onMouseDown={handleMouseDown}
            onClick={handleAddNew}
            className='flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-accent'
          >
            +「{trimmedName}」を追加
          </button>
        )}
      </div>
      {/* excludeIds / creatorTypes は呼び出し側で参照が安定している前提でそのまま渡す */}
      <EntityPickerModal
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        kind='creator'
        title='作者を選択'
        contentTypeId={contentTypeId}
        contentTypes={contentTypes}
        excludeIds={excludeIds}
        creatorTypes={creatorTypes}
        role={role}
        onRoleChange={onRoleChange}
        onCommit={onSelectPeople}
      />
    </div>
  );
}
