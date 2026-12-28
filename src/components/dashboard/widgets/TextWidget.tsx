import { cn } from '@/lib/utils';
import type { TextWidget as TextWidgetConfig } from '../../../types/dashboard';

/**
 * ダッシュボードの「テキスト」ウィジェット。見出し・区切りの一言・メモを置く。
 *
 * **箱の見た目（背景 / 枠 / 角丸）は一切持たない**。それは WidgetFrame + BoxStyle の責務で、
 * ここが背景を塗ると設定した箱の色と二重になる。ここが持つのは文字の見た目だけ。
 *
 * 縦は上寄せで固定する。箱に対して中央寄せの方が見出しらしく見えるが、
 * flex の中央寄せ + スクロールは中身が箱より高いときに**上端が切れて戻せなくなる**
 * （flexbox の既知の挙動）。メモ用途で長文を入れられる以上、切れない方を採る。
 */

/**
 * size は「箱に対する相対」ではなく段階固定。ウィジェットの幅で文字が伸縮すると、
 * 同じ設定の箱を並べたときに文字サイズが揃わず読みづらいため。
 * 1行の見出し（xl）から補足（sm）まで、隣り合う段が見分けられる程度に離してある。
 */
const SIZE_CLASS: Record<TextWidgetConfig['size'], string> = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-xl',
  xl: 'text-3xl'
};

const ALIGN_CLASS: Record<TextWidgetConfig['align'], string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right'
};

const WEIGHT_CLASS: Record<TextWidgetConfig['weight'], string> = {
  normal: 'font-normal',
  medium: 'font-medium',
  bold: 'font-bold'
};

interface TextWidgetProps {
  widget: TextWidgetConfig;
  /** 編集モード中か。空のときの案内を出すかどうかだけに効く */
  isEditing?: boolean;
}

export function TextWidget({ widget, isEditing = false }: TextWidgetProps) {
  // 空白だけの本文は「まだ書いていない」と同じ。案内を出す判定はこちらで行うが、
  // 描くのは元の文字列そのもの（意図した字下げやインデントを削らない）
  const isBlank = widget.text.trim().length === 0;

  if (isBlank) {
    // 閲覧中は何も描かない。空の箱を飾り（区切りや余白）として置く使い方があるため
    if (!isEditing) return null;
    return (
      <p className='flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground/70'>
        テキストを入力してください
      </p>
    );
  }

  return (
    <div className='h-full w-full overflow-y-auto p-2'>
      <p
        data-testid='text-widget-body'
        data-size={widget.size}
        data-align={widget.align}
        data-weight={widget.weight}
        className={cn(
          // 改行はそのまま保つ（メモとして使うため）。長い単語で箱をはみ出させない
          'whitespace-pre-wrap break-words text-foreground',
          SIZE_CLASS[widget.size],
          ALIGN_CLASS[widget.align],
          WEIGHT_CLASS[widget.weight]
        )}
      >
        {widget.text}
      </p>
    </div>
  );
}
