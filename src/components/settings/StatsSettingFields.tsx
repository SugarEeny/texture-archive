import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectRowProps {
  label: string;
  /** 同じ種別名が複数グループに出るため、読み上げ・テスト用の名前はグループ名込みで渡す */
  ariaLabel?: string;
  description?: string;
  value: string;
  options: SelectOption[];
  /** 選択肢に無い保存値（API 直叩き等）のラベル。開いただけで既定へ書き換えないため */
  formatUnknown?: (value: string) => string;
  onChange: (value: string) => void;
}

/** ラベル + セレクトの1行。枠は SettingSwitchRow と揃える */
export function SettingSelectRow({
  label,
  ariaLabel,
  description,
  value,
  options,
  formatUnknown,
  onChange
}: SelectRowProps) {
  const known = options.some((o) => o.value === value);
  const shown = known
    ? options
    : [{ value, label: formatUnknown ? formatUnknown(value) : value }, ...options];
  return (
    <div
      data-setting={label}
      className='flex items-center justify-between gap-4 rounded-xl border border-border p-4'
    >
      <div className='min-w-0 space-y-0.5'>
        <p className='text-sm font-medium'>{label}</p>
        {description && <p className='text-xs text-muted-foreground'>{description}</p>}
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={ariaLabel ?? label} className='w-32 shrink-0'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {shown.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

interface KindGridProps<K extends string> {
  title: string;
  description: string;
  kinds: { key: K; label: string }[];
  options: SelectOption[];
  valueOf: (kind: K) => string;
  formatUnknown?: (value: string) => string;
  onChange: (kind: K, value: string) => void;
}

/** 種別ごとに同じ選択肢を並べるグループ。ラベルは種別名だけなので aria-label にグループ名を足す */
export function KindSelectGrid<K extends string>({
  title,
  description,
  kinds,
  options,
  valueOf,
  formatUnknown,
  onChange
}: KindGridProps<K>) {
  return (
    <div data-setting={title} className='space-y-2'>
      <p className='text-sm font-medium'>{title}</p>
      <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
        {kinds.map((k) => (
          <SettingSelectRow
            key={k.key}
            label={k.label}
            ariaLabel={`${title}: ${k.label}`}
            value={valueOf(k.key)}
            options={options}
            formatUnknown={formatUnknown}
            onChange={(v) => onChange(k.key, v)}
          />
        ))}
      </div>
      <p className='text-xs text-muted-foreground'>{description}</p>
    </div>
  );
}
