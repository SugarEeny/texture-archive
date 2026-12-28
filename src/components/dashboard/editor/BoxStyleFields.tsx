import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import { ChoiceCardGroup } from '../../common/ChoiceCardGroup';
import { SettingValueStepper } from '../../contents/SettingValueStepper';
import { cn } from '@/lib/utils';
import type { BoxBorder, BoxOverflow, BoxRadius, BoxStyle, BoxSurface } from '@/types/dashboard';

/**
 * グループ / ウィジェット共通の見た目（BoxStyle）の編集フォーム。
 *
 * 既定はトークンのプリセット（背景 / 枠線 / 角丸 / はみ出し）だけを見せ、
 * 任意色・不透明度・回転は「詳細設定」を開いたときにだけ出す。任意色はライト・ダークで
 * 同じ色になり、プロジェクトが両テーマをトークンで成立させている前提から外れるため、
 * 常設せず注意書きとセットにしている。
 */
interface Props {
  value: BoxStyle;
  onChange: (next: BoxStyle) => void;
}

const SURFACE_OPTIONS: { value: BoxSurface; label: string; description?: string }[] = [
  { value: 'none', label: 'なし', description: '背景を敷かない' },
  { value: 'card', label: 'カード', description: '地から浮かせる' },
  { value: 'muted', label: '凹み', description: '一段沈める' },
  { value: 'accent', label: '強調', description: '選択面の色' }
];

const BORDER_OPTIONS: { value: BoxBorder; label: string }[] = [
  { value: 'none', label: 'なし' },
  { value: 'thin', label: '細い' },
  { value: 'thick', label: '太い' },
  { value: 'custom', label: '辺ごと' }
];

const RADIUS_OPTIONS: { value: BoxRadius; label: string }[] = [
  { value: 'none', label: 'なし' },
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
  { value: 'full', label: '円' }
];

const OVERFLOW_OPTIONS: { value: BoxOverflow; label: string; description: string }[] = [
  { value: 'clip', label: '隠す', description: '枠からはみ出た分を切る' },
  { value: 'scroll', label: 'スクロール', description: '枠の中でスクロールさせる' }
];

const SIDES = [
  { key: 'top', label: '上' },
  { key: 'right', label: '右' },
  { key: 'bottom', label: '下' },
  { key: 'left', label: '左' }
] as const;

/** 任意色の1行。色見本 + プリセットへ戻す導線をセットで置く */
function ColorField({
  label,
  value,
  fallback,
  onChange,
  onClear
}: {
  label: string;
  value?: string;
  fallback: string;
  onChange: (hex: string) => void;
  onClear: () => void;
}) {
  return (
    <div className='flex items-center justify-between gap-3 rounded-xl border border-border p-3'>
      <Label htmlFor={`box-color-${label}`} className='text-sm font-medium'>
        {label}
      </Label>
      <div className='flex items-center gap-2'>
        <input
          id={`box-color-${label}`}
          type='color'
          value={value ?? fallback}
          onChange={(e) => onChange(e.target.value)}
          className='h-8 w-12 cursor-pointer rounded-md border border-border bg-transparent'
        />
        <Button type='button' variant='ghost' size='sm' disabled={!value} onClick={onClear}>
          既定に戻す
        </Button>
      </div>
    </div>
  );
}

export function BoxStyleFields({ value, onChange }: Props) {
  const [showDetail, setShowDetail] = useState(false);
  const patch = (part: Partial<BoxStyle>) => onChange({ ...value, ...part });

  const toggleSide = (key: (typeof SIDES)[number]['key']) =>
    patch({ borderSides: { ...value.borderSides, [key]: !value.borderSides[key] } });

  const clearColor = (key: 'bg' | 'borderColor') => {
    const next = { ...value };
    delete next[key];
    onChange(next);
  };

  return (
    <div className='space-y-4'>
      <ChoiceCardGroup
        label='背景'
        value={value.surface}
        onChange={(v) => patch({ surface: v as BoxSurface })}
        options={SURFACE_OPTIONS}
        disabled={Boolean(value.bg)}
        disabledNote='任意の背景色を指定中はプリセットを使いません'
      />
      <ChoiceCardGroup
        label='枠線'
        value={value.border}
        onChange={(v) => patch({ border: v as BoxBorder })}
        options={BORDER_OPTIONS}
      />
      {value.border === 'custom' && (
        <div role='group' aria-label='枠線を出す辺' className='flex gap-2'>
          {SIDES.map((side) => (
            <Button
              key={side.key}
              type='button'
              variant='outline'
              size='sm'
              aria-pressed={value.borderSides[side.key]}
              onClick={() => toggleSide(side.key)}
              className={cn('flex-1', value.borderSides[side.key] && 'bg-primary/10')}
            >
              {side.label}
            </Button>
          ))}
        </div>
      )}
      <ChoiceCardGroup
        label='角丸'
        value={value.radius}
        onChange={(v) => patch({ radius: v as BoxRadius })}
        options={RADIUS_OPTIONS}
      />
      <ChoiceCardGroup
        label='はみ出し'
        value={value.overflow}
        onChange={(v) => patch({ overflow: v as BoxOverflow })}
        options={OVERFLOW_OPTIONS}
      />

      <Button
        type='button'
        variant='ghost'
        size='sm'
        aria-expanded={showDetail}
        onClick={() => setShowDetail((prev) => !prev)}
        className='w-full justify-start text-muted-foreground'
      >
        {showDetail ? <ChevronDown className='h-4 w-4' /> : <ChevronRight className='h-4 w-4' />}
        詳細設定
      </Button>

      {showDetail && (
        <div className='space-y-3'>
          {(value.bg || value.borderColor) && (
            <p className='rounded-xl bg-muted p-3 text-xs text-muted-foreground'>
              ライトテーマとダークテーマで同じ色になります
            </p>
          )}
          <ColorField
            label='背景色'
            value={value.bg}
            fallback='#3b82f6'
            onChange={(hex) => patch({ bg: hex })}
            onClear={() => clearColor('bg')}
          />
          <SettingValueStepper
            label='背景の不透明度'
            value={Math.round(value.bgOpacity * 100)}
            min={0}
            max={100}
            step={5}
            unit='%'
            onChange={(v) => patch({ bgOpacity: v / 100 })}
          />
          <ColorField
            label='枠線の色'
            value={value.borderColor}
            fallback='#94a3b8'
            onChange={(hex) => patch({ borderColor: hex })}
            onClear={() => clearColor('borderColor')}
          />
          <SettingValueStepper
            label='傾き'
            value={value.rotate}
            min={-180}
            max={180}
            step={5}
            unit='°'
            onChange={(v) => patch({ rotate: v })}
          />
        </div>
      )}
    </div>
  );
}
