import { useId } from 'react';
import { SelectItem } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { ClearableSelect } from '@/components/common/ClearableSelect';

interface PlatformOption {
  id: string;
  name: string;
}

type Target = 'all' | 'unimportedPurchase';

const TARGET_OPTIONS: { value: Target; label: string; description: string }[] = [
  { value: 'all', label: '鍵の一致する採録すべて', description: '初回移行はこちら' },
  {
    value: 'unimportedPurchase',
    label: '買った事実がまだ作品に入っていないものだけ',
    description: '購入情報を後から入れるとき向け'
  }
];

interface Props {
  platform: string;
  platforms: readonly PlatformOption[];
  onPlatformChange: (v: string) => void;
  target: Target;
  onTargetChange: (v: Target) => void;
}

/**
 * 一括反映の対象を決める列。プラットフォームの絞り込み（全幅の `ClearableSelect`）+
 * 対象範囲（Choice Card 2 枚）。
 *
 * Choice Card は `ChoiceCardGroup` と同じ見た目だが、**縦1列固定**にするため
 * `RadioGroup` をここで直接組む（`ChoiceCardGroup` は2択だと `sm:grid-cols-2` で
 * 横並びになり、幅400pxの左列に収まらない。`columns` props を足すのではなく、
 * このセクション専用に同じクラスで組む）。
 */
export function ApplyTargetSection({
  platform,
  platforms,
  onPlatformChange,
  target,
  onTargetChange
}: Props) {
  const groupId = useId();

  return (
    <section className='space-y-3'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        対象
      </p>
      <ClearableSelect
        value={platform}
        onValueChange={onPlatformChange}
        onClear={() => onPlatformChange('')}
        placeholder='すべてのプラットフォーム'
        triggerAriaLabel='プラットフォーム'
        clearAriaLabel='プラットフォームの絞り込みを解除'
        triggerClassName='w-full bg-card'
      >
        {platforms.map((p) => (
          <SelectItem key={p.id} value={p.name}>
            {p.name}
          </SelectItem>
        ))}
      </ClearableSelect>
      <RadioGroup
        value={target}
        onValueChange={(v) => onTargetChange(v as Target)}
        className='grid grid-cols-1 gap-3'
      >
        {TARGET_OPTIONS.map((o) => (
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
    </section>
  );
}
