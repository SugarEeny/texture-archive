import type { ContentDetail } from '../../types/ui';
import { summarizeCurrentKind } from '../../utils/contentKindChange';

/** 「今の種類」の行（種類 + サイト · 持ち主） */
export function CurrentKindRow({ detail }: { detail: ContentDetail }) {
  const { label, text } = summarizeCurrentKind(detail);
  return (
    <div className='flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-muted px-3 py-2'>
      <span className='text-[11px] font-bold leading-[14px] tracking-[0.08em] text-muted-foreground'>
        今の種類
      </span>
      <b className='text-sm font-semibold'>{label}</b>
      {text && <span className='text-xs font-medium text-muted-foreground'>{text}</span>}
    </div>
  );
}
