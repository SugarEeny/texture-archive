import { SquareThumb } from '@/components/common/SquareThumb';
import { cn } from '@/lib/utils';
import { formatSize } from '@/utils/fileUtils';
import { formatBriefLength } from '@/utils/duplicatePlan';
import type { DuplicateContentBrief } from '@/types/duplicates';

interface Props {
  brief: DuplicateContentBrief;
  /** 箱の寸法。**既定は 'lg'**（候補行の寸法を名指ししている承認済み案のため）。
   * 却下一覧・比較モーダルなど縮める側が明示的に 'sm' を渡す */
  size?: 'lg' | 'sm';
}

const BOX_CLASS: Record<NonNullable<Props['size']>, string> = { lg: 'w-32', sm: 'w-16' };
const ICON_SIZE: Record<NonNullable<Props['size']>, number> = { lg: 24, sm: 16 };

/**
 * 候補ペアの片側の見出し。一覧・比較モーダル・却下一覧のすべてで使う。
 *
 * サムネは正方形の箱 + object-fit: contain（design_system.md §7.5）に揃える。
 * alt は空にする（作品名はすぐ隣にテキストで出るので、読み上げが二重になる）。
 */
export function DuplicateBriefSummary({ brief, size = 'lg' }: Props) {
  const lengthLabel = formatBriefLength(brief);

  return (
    <div className='flex min-w-0 gap-3'>
      <div className={cn('shrink-0', BOX_CLASS[size])}>
        <SquareThumb
          src={brief.thumbnailUrl}
          alt=''
          contentTypeId={brief.contentTypeId}
          iconSize={ICON_SIZE[size]}
        />
      </div>
      <div className='min-w-0 text-xs text-muted-foreground'>
        <p
          className='line-clamp-2 text-sm font-semibold break-words text-foreground'
          title={brief.title}
        >
          {brief.title}
        </p>
        <p>
          {brief.platformName ?? 'プラットフォーム未設定'} ・ {brief.fileCount} ファイル /{' '}
          {formatSize(brief.totalBytes)}
        </p>
        {lengthLabel !== null && <p>{lengthLabel}</p>}
        <p>登録 {new Date(brief.createdAt).toLocaleDateString('ja-JP')}</p>
      </div>
    </div>
  );
}
