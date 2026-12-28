import { Switch } from '@/components/ui/switch';

interface Props {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** スイッチの下に出す説明（種類ごとに見える範囲が違うので呼び出し側が書く） */
  description: string;
}

/** 作成・編集ダイアログの「他のユーザーに共有する」スイッチの行（プレイリスト・ブックマークリスト共用） */
export function ShareSwitchField({ checked, onCheckedChange, description }: Props) {
  return (
    <label className='flex items-center justify-between gap-3 text-sm'>
      <span>
        <span className='block'>他のユーザーに共有する</span>
        <span className='block text-xs text-muted-foreground'>{description}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </label>
  );
}
