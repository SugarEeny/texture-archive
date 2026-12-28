import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '../../../lib/utils';
import { DESTRUCTIVE_OUTLINE_CLASS } from '../../common/destructiveStyles';
import type {
  CreatorHeaderImage,
  CreatorHeaderImages
} from '../../../utils/creators/creatorHeaderImages';

interface Props {
  name: string;
  /** 「支払先 ID … ・ プラットフォーム ・ 最終受信 …」 */
  meta: string;
  images: CreatorHeaderImages;
  /** sp は名前を出さない（上部バーが出す）。カバーの枠が小さくなる */
  variant: 'pc' | 'sp';
  /** 届いたプラン・プロフィールの削除。無ければボタンを出さない */
  onDelete?: () => void;
}

const SOURCE_LABEL: Record<CreatorHeaderImage['source'], string> = {
  master: 'マスタ',
  received: '届いた'
};

function HeaderIcon({ name, icon }: { name: string; icon: CreatorHeaderImage | null }) {
  if (icon !== null) {
    return (
      <img
        data-testid='creator-header-icon'
        src={icon.url}
        alt=''
        className='size-10 shrink-0 rounded-full border border-border bg-muted object-cover'
      />
    );
  }
  return (
    <span
      aria-hidden
      className='flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-sm font-bold text-muted-foreground'
    >
      {Array.from(name)[0] ?? '?'}
    </span>
  );
}

/** 3:1 の全幅カバー（カタログの PeopleDetailHeader と同じ形）。出所のタグは右下 */
function HeaderCover({ cover }: { cover: CreatorHeaderImage }) {
  return (
    <div
      data-testid='creator-header-cover'
      className='relative aspect-[3/1] overflow-hidden rounded-xl bg-muted'
    >
      <img src={cover.url} alt='' className='size-full object-cover' />
      <span className='absolute right-2 bottom-2 inline-flex h-5.5 items-center rounded-full border border-border bg-card px-2 text-[11px] font-semibold text-foreground'>
        {SOURCE_LABEL[cover.source]}
      </span>
    </div>
  );
}

/**
 * クリエイターの取り込みの詳細の見出し（承認済み: 3:1 の全幅カバー + その下に 1 行）。
 * 画像が無ければカバーの領域ごと出さない。
 * アイコン・カバーはマスタ → 届いた画像の順で選んだものを受け取る（`pickCreatorHeaderImages`）。
 */
export function CreatorDetailHeader({ name, meta, images, variant, onDelete }: Props) {
  const sp = variant === 'sp';
  return (
    <div className='flex flex-col gap-3'>
      {images.cover !== null && <HeaderCover cover={images.cover} />}
      <div className='flex items-center gap-3'>
        <HeaderIcon name={name} icon={images.icon} />
        <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
          {!sp && <h2 className='truncate text-xl font-bold tracking-[-0.01em]'>{name}</h2>}
          <p className='text-xs tabular-nums text-muted-foreground'>{meta}</p>
        </div>
        {onDelete && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            aria-label='届いたプラン・プロフィールを削除'
            onClick={onDelete}
            className={cn('shrink-0', DESTRUCTIVE_OUTLINE_CLASS)}
          >
            <Trash2 size={14} />
            削除
          </Button>
        )}
      </div>
    </div>
  );
}
