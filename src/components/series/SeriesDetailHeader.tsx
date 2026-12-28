import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Library } from 'lucide-react';
import { FavoriteStarButton } from '../common/FavoriteStarButton';
import type { SeriesProfile } from '../../services/api';
import { cn } from '@/lib/utils';

type SeriesDetailHeaderProfile = Pick<
  SeriesProfile,
  'id' | 'name' | 'totalCount' | 'imageUrl' | 'finishedCount' | 'credits'
>;

interface SeriesDetailHeaderProps {
  profile: SeriesDetailHeaderProfile;
  isFavorite?: boolean;
  /** 未指定なら星を出さない */
  onToggleFavorite?: (next: boolean) => void;
}

const CREDIT_CHIP =
  'inline-flex h-[22px] items-center rounded-full bg-primary-soft px-2.5 text-[11px] font-medium text-primary hover:underline';

/** 1 巻の画像。無い・読み込めないときは同じ枠のアイコンに差し替える（失敗した src を覚えるだけで、src が変われば自然に戻る） */
function SeriesCover({ imageUrl }: { imageUrl: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = !!imageUrl && imageUrl !== failedSrc;
  return (
    <div className='size-24 shrink-0 overflow-hidden rounded-lg bg-muted @2xl:size-40'>
      {showImage ? (
        <img
          src={imageUrl}
          alt=''
          className='h-full w-full object-contain'
          onError={() => setFailedSrc(imageUrl)}
        />
      ) : (
        <div
          data-testid='series-cover-placeholder'
          className='flex h-full w-full items-center justify-center text-muted-foreground/70'
        >
          <Library className='size-8' aria-hidden='true' />
        </div>
      )}
    </div>
  );
}

function ReadProgress({ finished, total }: { finished: number; total: number }) {
  const complete = finished >= total;
  return (
    <div className='flex max-w-80 items-center gap-3'>
      <div className='h-1 flex-1 overflow-hidden rounded-full bg-muted'>
        <div
          role='progressbar'
          aria-label='読了'
          aria-valuenow={finished}
          aria-valuemin={0}
          aria-valuemax={total}
          className={cn('h-full', complete ? 'bg-foreground' : 'bg-primary')}
          style={{ width: `${Math.min(100, (finished / total) * 100)}%` }}
        />
      </div>
      <span className='shrink-0 text-xs text-muted-foreground'>
        読了 {finished} / {total}巻
      </span>
    </div>
  );
}

/**
 * シリーズ個別ページの見出し（バナー無し）。1 巻の画像・タイトル・巻数・読了の進み・
 * 作者 / 出版社のチップ・星。狭い / 広いは親の `@container` の @2xl で切り替える。
 */
export function SeriesDetailHeader({
  profile,
  isFavorite,
  onToggleFavorite
}: SeriesDetailHeaderProps) {
  const { name, totalCount, imageUrl, finishedCount, credits } = profile;
  return (
    <div className='@container'>
      <div className='flex items-start gap-3 py-5 @2xl:gap-6'>
        <SeriesCover imageUrl={imageUrl} />
        <div className='flex min-w-0 flex-1 flex-col gap-2'>
          <span className='text-[11px] font-bold leading-[14px] tracking-[0.08em] text-muted-foreground'>
            シリーズ
          </span>
          <h1 className='text-xl font-bold'>{name}</h1>
          <span className='text-xs text-muted-foreground'>全{totalCount}巻</span>
          {totalCount > 0 && <ReadProgress finished={finishedCount} total={totalCount} />}
          {credits.length > 0 && (
            <div className='flex flex-wrap gap-2'>
              {credits.map((c) =>
                c.kind === 'creator' ? (
                  <Link
                    key={`creator-${c.id}-${c.role ?? ''}`}
                    to={`/creators/${c.id}`}
                    className={CREDIT_CHIP}
                  >
                    {c.role ? `${c.name}・${c.role}` : c.name}
                  </Link>
                ) : (
                  <Link
                    key={`publisher-${c.id}`}
                    to={`/publishers/${c.id}`}
                    className={CREDIT_CHIP}
                  >
                    {c.name}
                  </Link>
                )
              )}
            </div>
          )}
        </div>
        {onToggleFavorite && (
          <FavoriteStarButton
            isFavorite={isFavorite ?? false}
            onToggle={onToggleFavorite}
            size={22}
            className='h-10 w-10'
          />
        )}
      </div>
    </div>
  );
}
