import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';

const MODE_OPTIONS = [
  {
    value: 'fill',
    label: '空欄の補完のみ',
    description:
      '既にある値は触らない（フォルダから取り込んだときの仮の題名と「不明」だけは置き換える）'
  },
  {
    value: 'overwrite',
    label: '既にある値も置き換える',
    description: '元に戻せないため、バックアップが必須'
  }
] as const;

interface Props {
  overwrite: boolean;
  onOverwriteChange: (next: boolean) => void;
}

/**
 * 一括反映のモードを決める列。補完のみ / 上書きの Choice Card 2 枚。
 *
 * `ChoiceCardGroup` と同じ見た目だが、**縦1列固定**にするため `RadioGroup` を
 * ここで直接組む（理由は `ApplyTargetSection` と同じ）。
 */
export function ApplyModeSection({ overwrite, onOverwriteChange }: Props) {
  const groupId = useId();
  const value = overwrite ? 'overwrite' : 'fill';

  return (
    <section className='space-y-3'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        モード
      </p>
      <RadioGroup
        value={value}
        onValueChange={(v) => onOverwriteChange(v === 'overwrite')}
        className='grid grid-cols-1 gap-3'
      >
        {MODE_OPTIONS.map((o) => (
          <Label
            key={o.value}
            htmlFor={`${groupId}-${o.value}`}
            className='flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border p-4 font-normal transition-colors hover:bg-accent has-data-[state=checked]:bg-primary-soft has-data-[state=checked]:text-primary'
          >
            <span className='space-y-0.5'>
              <span className='block text-sm font-medium'>{o.label}</span>
              <span className='block text-xs text-muted-foreground'>{o.description}</span>
            </span>
            <RadioGroupItem id={`${groupId}-${o.value}`} value={o.value} className='shrink-0' />
          </Label>
        ))}
      </RadioGroup>
      {overwrite && (
        /* 警告は枠に置く（design_system 1.4） */
        <p className='rounded-lg border border-warning px-3 py-2 text-xs text-warning'>
          既存の値を置き換えます。タグとクレジットは上書きモードでも追加のみです（人が付けた分類は消しません）
        </p>
      )}
    </section>
  );
}
