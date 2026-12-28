import { useNavigate } from 'react-router-dom';
import { ContentDetailSeriesItem } from '../../types/ui';
import { ContentProgressBar } from '../ContentProgressBar';
import { DetailGridCard, DetailCardGrid } from './DetailGridCard';
import { ON_ART_CHIP } from './detailChip';

interface DetailRelatedSeriesProps {
  items: ContentDetailSeriesItem[];
  /** シリーズ個別ページへの導線。未設定の作品では見出しはただの文字列になる */
  seriesId?: number | null;
  seriesTitle?: string | null;
  /** 今開いている巻。並びの中で「表示中」として示す */
  currentId: number;
}

/**
 * シリーズタブ（リファレンス DetailB）。
 *
 * **今開いている巻も並びに含める。** 除くと自分がシリーズのどこにいるか分からない
 * （サーバ側は `resolveSeries` に `includeSelf` を足して対応した）。
 *
 * **B の「全6集」は出せない。** `series` テーブルは id と title しか持たず、
 * 総巻数を知らないので「未所持の穴」も描けない。持っている巻の数で言い換える。
 */
export function DetailRelatedSeries({
  items,
  seriesId,
  seriesTitle,
  currentId
}: DetailRelatedSeriesProps) {
  const navigate = useNavigate();
  if (!items || items.length === 0) return null;

  const finished = items.filter((i) => i.isCompleted).length;

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-baseline justify-between gap-2'>
        {seriesId != null && seriesTitle ? (
          <button
            type='button'
            onClick={() => navigate(`/series/${seriesId}`)}
            className='text-base font-semibold transition-colors hover:text-primary'
          >
            {seriesTitle}
          </button>
        ) : (
          <h2 className='text-base font-semibold'>{seriesTitle || '同じシリーズの作品'}</h2>
        )}
        <p className='text-[11px] font-medium text-muted-foreground tabular-nums'>
          所持 {items.length}巻{finished > 0 && ` · ${finished}巻まで読了`}
        </p>
      </div>

      <DetailCardGrid>
        {items.map((item) => {
          const isCurrent = item.id === currentId;
          return (
            <DetailGridCard
              key={item.id}
              src={item.thumbnailUrl}
              alt={item.title}
              contentTypeId={item.contentTypeId}
              title={item.title}
              subtitle={statusLabel(item, isCurrent)}
              selected={isCurrent}
              topLeft={
                // volNumber は Float?（1.5 巻がありうる）ので整数へ丸めない
                item.volNumber != null ? (
                  <span className={ON_ART_CHIP}>第{item.volNumber}巻</span>
                ) : undefined
              }
              bottom={
                <ContentProgressBar
                  progressPercent={item.progressPercent}
                  isCompleted={item.isCompleted}
                />
              }
              onClick={isCurrent ? undefined : () => navigate(`/contents/${item.id}`)}
            />
          );
        })}
      </DetailCardGrid>
    </div>
  );
}

/** キャプション2行目。棚として横に流し読みするので、状態を言葉で1つだけ添える */
function statusLabel(item: ContentDetailSeriesItem, isCurrent: boolean): string {
  if (isCurrent) return '表示中';
  if (item.isCompleted) return '読了';
  if (item.progressPercent > 0) return `${item.progressPercent}%`;
  return '未読';
}
