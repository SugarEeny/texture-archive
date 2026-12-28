import { ChevronUp, ChevronDown, Trash2 } from 'lucide-react';
import { Switch } from '../ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import type { CompletionListConfig, CompletionListRelation } from '../../types/ui';

const RELATION_LABELS: Record<CompletionListRelation, string> = {
  variants: 'バリアント',
  series: 'シリーズ',
  creator: '著者',
  publisher: 'パブリッシャー'
};

const PLATFORM_LABELS = {
  purchase: '買い切り',
  subscription: 'サブスク',
  social_media: 'SNS'
} as const;

const ALL_PLATFORMS = ['purchase', 'subscription', 'social_media'] as const;

interface Props {
  list: CompletionListConfig;
  index: number;
  total: number;
  onChange: (updated: CompletionListConfig) => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

export function CompletionListRowEditor({
  list,
  index,
  total,
  onChange,
  onDelete,
  onMoveUp,
  onMoveDown
}: Props) {
  const toggleShowWhen = (pt: (typeof ALL_PLATFORMS)[number]) => {
    const next = list.showWhen.includes(pt)
      ? list.showWhen.filter((p) => p !== pt)
      : [...list.showWhen, pt];
    onChange({ ...list, showWhen: next });
  };

  return (
    <div className='flex items-start gap-3 p-3 rounded-lg border border-border bg-card'>
      {/* 並び替えボタン */}
      <div className='flex flex-col gap-0.5 shrink-0 pt-0.5'>
        <button
          type='button'
          onClick={onMoveUp}
          disabled={index === 0}
          aria-label='上に移動'
          className='p-0.5 rounded-sm hover:bg-muted disabled:opacity-30'
        >
          <ChevronUp className='size-4' />
        </button>
        <button
          type='button'
          onClick={onMoveDown}
          disabled={index === total - 1}
          aria-label='下に移動'
          className='p-0.5 rounded-sm hover:bg-muted disabled:opacity-30'
        >
          <ChevronDown className='size-4' />
        </button>
      </div>

      <div className='flex-1 flex flex-col gap-2 min-w-0'>
        {/* 名前入力 + リレーション選択 */}
        <div className='flex gap-2 items-center'>
          <input
            type='text'
            value={list.name}
            onChange={(e) => onChange({ ...list, name: e.target.value })}
            className='flex-1 min-w-0 text-sm bg-transparent border-b border-border focus:outline-none focus:border-primary px-1 py-0.5'
          />
          <Select
            value={list.relation}
            onValueChange={(v) => onChange({ ...list, relation: v as CompletionListRelation })}
          >
            <SelectTrigger className='w-28 h-7 text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(RELATION_LABELS) as CompletionListRelation[]).map((r) => (
                <SelectItem key={r} value={r} className='text-xs'>
                  {RELATION_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* 表示プラットフォーム条件 (showWhen) */}
        <div className='flex flex-wrap gap-1.5 text-xs text-muted-foreground'>
          <span className='shrink-0 self-center'>表示条件:</span>
          {ALL_PLATFORMS.map((pt) => (
            <button
              key={pt}
              type='button'
              onClick={() => toggleShowWhen(pt)}
              className={[
                'px-2 py-0.5 rounded-full border text-xs transition-colors',
                list.showWhen.includes(pt)
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-border text-muted-foreground hover:border-primary'
              ].join(' ')}
            >
              {PLATFORM_LABELS[pt]}
            </button>
          ))}
          {list.showWhen.length === 0 && (
            <span className='text-muted-foreground/60'>（常に表示）</span>
          )}
        </div>
      </div>

      {/* 有効スイッチ + 削除 */}
      <div className='flex items-center gap-2 shrink-0'>
        <Switch
          checked={list.enabled}
          onCheckedChange={(v) => onChange({ ...list, enabled: v })}
          aria-label='有効'
        />
        <button
          type='button'
          onClick={onDelete}
          aria-label='削除'
          className='p-1.5 rounded-sm hover:bg-destructive/10 text-muted-foreground hover:text-destructive'
        >
          <Trash2 className='size-4' />
        </button>
      </div>
    </div>
  );
}
