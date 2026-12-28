import { X } from 'lucide-react';
import { Select, SelectContent, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

interface ClearableSelectProps {
  value: string;
  onValueChange: (v: string) => void;
  /** ×ボタンクリック時。空表現の正規化（'' / undefined / number|'' 等）は呼び出し側で行う */
  onClear: () => void;
  placeholder?: string;
  children: React.ReactNode;
  triggerClassName?: string;
  /**
   * ドロップダウン本体のクラス。UnifiedModal の中で使うときは `z-[80]` が要る
   * （モーダルの面が z-[70] なので、既定のままだと後ろに隠れる）
   */
  contentClassName?: string;
  /** 選択肢を閉じてフォーカスを欄へ戻す直前。選んだ項目からダイアログを開くときは、ここで開く */
  onCloseAutoFocus?: () => void;
  triggerAriaLabel?: string;
  size?: 'sm' | 'default';
  /** ×ボタンの aria-label（例: '作品形式をクリア'）。アクセシビリティのため必須推奨 */
  clearAriaLabel?: string;
  disabled?: boolean;
}

export function ClearableSelect({
  value,
  onValueChange,
  onClear,
  placeholder,
  children,
  triggerClassName,
  contentClassName,
  onCloseAutoFocus,
  triggerAriaLabel,
  size = 'default',
  clearAriaLabel,
  disabled
}: ClearableSelectProps) {
  return (
    <div className='relative'>
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger size={size} aria-label={triggerAriaLabel} className={triggerClassName}>
          <SelectValue placeholder={placeholder} className={cn(value && !disabled && 'pr-6')} />
        </SelectTrigger>
        <SelectContent className={contentClassName} onCloseAutoFocus={onCloseAutoFocus}>
          {children}
        </SelectContent>
      </Select>
      {value && !disabled && (
        <button
          type='button'
          aria-label={clearAriaLabel}
          // PointerDown を止めてトリガーへのフォーカス移動を防ぐ
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          className='absolute right-8 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground'
        >
          <X className='size-3.5' />
        </button>
      )}
    </div>
  );
}
