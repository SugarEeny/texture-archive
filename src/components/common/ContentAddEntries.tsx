import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { CONTENT_ADD_KINDS } from './contentAddKinds';

const FOCUS_RING =
  'outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring';

/** 作品を追加する 3 つの入口（説明付きのカード）。スマホ幅ではアイコン + 文字の行を縦に積む */
export function ContentAddCards() {
  return (
    <div className='mt-3 flex w-full flex-col gap-2 text-left sm:w-auto sm:flex-row sm:gap-4 sm:text-center'>
      {CONTENT_ADD_KINDS.map(({ type, label, description, path, icon: Icon }) => (
        <Link
          key={type}
          to={path}
          className={`flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-raised sm:w-52 sm:flex-col sm:gap-2 sm:py-6 ${FOCUS_RING}`}
        >
          <Icon
            className='size-5 shrink-0 text-muted-foreground sm:size-7'
            strokeWidth={1.5}
            aria-hidden
          />
          <span className='min-w-0'>
            <span className='block font-semibold'>{label}</span>
            <span className='block text-xs text-muted-foreground sm:mt-2'>{description}</span>
          </span>
          <ChevronRight
            className='ml-auto size-4 shrink-0 text-muted-foreground sm:hidden'
            aria-hidden
          />
        </Link>
      ))}
    </div>
  );
}

/**
 * 作品を追加する 3 つの入口（名前だけの小さいタイル）。カードの中など狭い所で使う。
 * スマホ幅では幅を文字数で分ける（等分だと長い名前が枠に触れる）
 */
export function ContentAddTiles() {
  return (
    <div className='flex w-full max-w-md gap-2'>
      {CONTENT_ADD_KINDS.map(({ type, label, path, icon: Icon }) => (
        <Link
          key={type}
          to={path}
          className={`flex flex-auto flex-col items-center gap-1 rounded-lg border border-border-strong px-1 py-3 sm:flex-1 ${FOCUS_RING}`}
        >
          <Icon className='size-5 text-muted-foreground' strokeWidth={1.5} aria-hidden />
          <span className='text-[11px] font-medium whitespace-nowrap'>{label}</span>
        </Link>
      ))}
    </div>
  );
}
