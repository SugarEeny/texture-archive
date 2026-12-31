import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isImeKeyEvent } from '@/utils/imeGuard';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  /** 押して検索する欄だけが渡す。無ければ、虫眼鏡はボタンではなく目印になる */
  onSearch?: () => void;
  /** × を押したときに、文字を消す以外のこともする欄だけが渡す */
  onClear?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /**
   * 入力欄そのものがクリックされたとき。既にフォーカスを持っている入力欄では
   * focus イベントが再発火しないため、「もう一度触った」を拾いたい呼び出し側が使う
   */
  onClick?: () => void;
  placeholder?: string;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  onSearch,
  onClear,
  onFocus,
  onBlur,
  onClick,
  placeholder = 'キーワードで検索...',
  className
}: SearchInputProps) {
  return (
    <div
      className={cn(
        // フォーカス枠は中の Input ではなく箱全体に出す。Input 側に出すと overflow-hidden で
        // 上下左が切れ、右端だけが区切り線の手前に 1 本の線として残る
        'flex items-center max-w-lg w-full rounded-lg bg-background border border-input focus-within:ring-0 overflow-hidden has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-offset-2',
        className
      )}
    >
      <Input
        type='text'
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        onClick={onClick}
        onKeyDown={(e) => {
          // 先行する capture フェーズのハンドラ（検索サジェストの候補選択など）が
          // 消費済みのキーは検索送信に流さない。preventDefault は伝播を止めないため、
          // ここで見ないと候補への遷移と検索送信が両方走り後勝ちで検索が残る
          if (e.nativeEvent.defaultPrevented) return;
          if (e.key === 'Enter' && !isImeKeyEvent(e)) onSearch?.();
        }}
        placeholder={placeholder}
        // dark:bg-transparent: shadcn の dark:bg-input/30 を打ち消し、ダークでも箱と同じ面にする。
        // outline-none!: index.css の [data-slot]:focus-visible はレイヤー外なので important でしか消せない
        className='flex-1 border-0 shadow-none focus-visible:ring-0 focus-visible:outline-none! bg-transparent dark:bg-transparent h-9 text-sm pl-3 pr-2'
      />
      {value && (
        <Button
          variant='ghost'
          size='icon'
          aria-label='クリア'
          onClick={onClear ?? (() => onChange(''))}
          className='h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground'
        >
          <X size={13} />
        </Button>
      )}
      {onSearch ? (
        <>
          <div className='w-px h-5 bg-border shrink-0' />
          <Button
            variant='ghost'
            size='icon'
            aria-label='検索'
            onClick={onSearch}
            className='h-9 w-9 rounded-none shrink-0 text-muted-foreground hover:text-foreground'
          >
            <Search size={15} />
          </Button>
        </>
      ) : (
        <span aria-hidden className='flex h-9 w-9 shrink-0 items-center justify-center'>
          <Search size={15} className='text-muted-foreground' />
        </span>
      )}
    </div>
  );
}
