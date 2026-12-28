import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { CreatorKindChips } from './CreatorKindChips';

interface Props {
  /** 表示している件数（分子） */
  count: number;
  /** 母数（表示トグルだけ外した件数） */
  total: number;
  /** ドロワーで選んだ条件のチップ（プラットフォーム名・「処理済みを含む」） */
  chips: readonly string[];
  /** SP の右端の短い文（未処理の人数） */
  spSummary: string;
  loading: boolean;
  /** 未処理の種類のチップ（PC はキャプション行に置く。SP は一覧の上に別の行で置くのでここでは出さない） */
  kinds: Omit<ComponentProps<typeof CreatorKindChips>, 'compact'>;
}

/**
 * クリエイター一覧の上のキャプション: 「7 / 24 クリエイター」+ ドロワーで選んだ条件のチップ +
 * （PC）未処理の種類のチップと説明 / （SP）右端に未処理の人数。
 * 高さ h-7 固定で折り返さない。読み込み中は件数の文字だけ隠す。左右の余白は付けない。
 */
export function CreatorInboxCaption({ count, total, chips, spSummary, loading, kinds }: Props) {
  return (
    <div className='flex h-7 items-center gap-2 text-xs font-medium text-muted-foreground'>
      <span className={cn('shrink-0 whitespace-nowrap', loading && 'invisible')}>
        <span className='font-semibold text-foreground'>{count.toLocaleString()}</span>
        {` / ${total.toLocaleString()} クリエイター`}
      </span>
      <div className='flex min-w-0 items-center gap-2 overflow-hidden'>
        {chips.map((chip) => (
          <span
            key={chip}
            className='inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-full bg-primary-soft px-2 text-[11px] font-medium text-primary'
          >
            {chip}
          </span>
        ))}
      </div>
      <div className='ml-1 shrink-0 max-lg:hidden'>
        <CreatorKindChips {...kinds} />
      </div>
      <span className='ml-auto min-w-0 truncate max-lg:hidden'>
        未処理の種類で絞り込み。複数選ぶと、どれかが未処理の人を出す
      </span>
      <span className='ml-auto shrink-0 whitespace-nowrap tabular-nums lg:hidden'>{spSummary}</span>
    </div>
  );
}
