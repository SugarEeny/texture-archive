import { useId } from 'react';
import { Switch } from '../ui/switch';
import { Label } from '../ui/label';

interface Props {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** disabled の理由。description の代わりに表示する（ChoiceCardGroup と同じ規約） */
  disabledNote?: string;
}

/** 設定項目1つ分のスイッチ行。ChoiceCardGroup と並ぶ再利用部品。 */
export function SettingSwitchRow({
  label,
  description,
  checked,
  onChange,
  disabled,
  disabledNote
}: Props) {
  const id = useId();
  const note = disabled && disabledNote ? disabledNote : description;
  return (
    <div
      data-setting={label}
      className='flex items-center justify-between gap-4 rounded-xl border border-border p-4'
    >
      <div className='space-y-0.5'>
        <Label
          htmlFor={id}
          className={`text-sm font-medium ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
        >
          {label}
        </Label>
        {note && <p className='text-xs text-muted-foreground'>{note}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}
