import { Minus, Plus } from 'lucide-react';
import { Button } from '../../ui/button';
import { cn } from '@/lib/utils';
import {
  FLOATING_HOVER,
  FLOATING_ICON,
  FLOATING_INSET,
  FLOATING_TEXT_MUTED,
  FLOATING_TEXT_STRONG
} from '../floatingMenuStyles';
import { ViewerSelectMenu } from '../ViewerSelectMenu';

/** 設定ダイアログ（DocumentSettingsFields の文字サイズ）と同じ範囲・刻みに揃える */
export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 32;
const FONT_SIZE_STEP = 1;
const FONT_SIZE_PRESETS = [12, 14, 17, 20, 24, 28, 32];

const ITEM = `w-full text-left flex items-center gap-2 text-sm rounded-sm px-2 py-1.5 ${FLOATING_HOVER}`;

interface Props {
  fontSize: number;
  onChange: (fontSize: number) => void;
}

/** 本文の文字サイズ操作 [−][17px ▾][＋]。画像ビューアーの ZoomControlGroup と同じピル型。 */
export function DocumentFontSizeControl({ fontSize, onChange }: Props) {
  const clamp = (v: number) => Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, v));

  return (
    <div className={`flex items-center gap-0.5 rounded-xl ${FLOATING_INSET} px-2 py-1`}>
      <Button
        variant='ghost'
        size='icon'
        onClick={() => onChange(clamp(fontSize - FONT_SIZE_STEP))}
        title='文字を小さく'
        disabled={fontSize <= FONT_SIZE_MIN}
        className={`h-8 w-8 ${FLOATING_ICON} disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        <Minus className='size-4' />
      </Button>
      <ViewerSelectMenu
        trigger={
          <button
            type='button'
            title='文字サイズを選択'
            className={`w-12 text-center text-xs tabular-nums ${FLOATING_ICON} rounded-sm px-1 py-1 transition-colors`}
          >
            {fontSize}px
          </button>
        }
      >
        {FONT_SIZE_PRESETS.map((size) => (
          <button
            key={size}
            type='button'
            aria-label={`${size}px`}
            className={cn(
              ITEM,
              size === fontSize
                ? `bg-primary/15 dark:bg-primary/20 ${FLOATING_TEXT_STRONG}`
                : FLOATING_TEXT_MUTED
            )}
            onClick={() => onChange(size)}
          >
            <span style={{ fontSize: Math.min(size, 20) }}>あ</span>
            {size}px
          </button>
        ))}
      </ViewerSelectMenu>
      <Button
        variant='ghost'
        size='icon'
        onClick={() => onChange(clamp(fontSize + FONT_SIZE_STEP))}
        title='文字を大きく'
        disabled={fontSize >= FONT_SIZE_MAX}
        className={`h-8 w-8 ${FLOATING_ICON} disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        <Plus className='size-4' />
      </Button>
    </div>
  );
}
