import { Tags } from 'lucide-react';
import { Link } from 'react-router-dom';
import { tagDrilldown } from '../../../utils/statsDrilldown';
import { StatTile } from '../StatTile';
import { formatCount, formatDuration, toPercent } from '../statsFormat';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';
import { SECTION_SERIES } from './sectionPalette';
import type { StatsTagUsage, StatsTags } from '../../../services/api';

type TagData = Pick<StatsTags, 'tags' | 'totalTags' | 'untagged'>;

interface TagSectionProps {
  tags: TagData | null;
  isLoading?: boolean;
  error?: string | null;
  forbidden?: boolean;
}

/**
 * タグの節。利用数ランキングと、タグが 1 件も付いていない作品数。
 *
 * ## リンク
 * タグ行は `tagDrilldown` でそのタグの作品一覧へ飛ぶ。
 * 一方で「タグ未設定」にはリンクを張らない — `notag` フィルタは
 * 「**指定したタグを含まない**」であって「タグ 0 件」ではないため、
 * 飛んだ先の件数がここの数字と食い違う（`utils/statsDrilldown.ts` の JSDoc）。
 *
 * ## 並び順
 * サーバー（`server/routes/stats/tags.ts`）が利用数 → 閲覧時間 → id の順に並べ、
 * limit で切って返す。**ここで並べ直さない**（切られた後の並べ替えは意味が変わる）。
 */
/** 一覧に出すタグの上限。これを超えた分は種類数だけ示す */
const MAX_TAG_ROWS = 20;

export function TagSection({
  tags,
  isLoading = false,
  error = null,
  forbidden = false
}: TagSectionProps) {
  if (forbidden) return null;
  if (tags) return hasContent(tags) ? <TagBody data={tags} /> : null;
  if (isLoading) return <SectionSkeleton height={180} />;
  if (error) {
    return (
      <p className='rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground'>
        {error}
      </p>
    );
  }
  return null;
}

/** タグも作品も無い蔵書で 0 件のタイルだけを置かない */
function hasContent(data: TagData): boolean {
  return data.tags.length > 0 || data.totalTags > 0 || data.untagged.contents > 0;
}

function TagBody({ data }: { data: TagData }) {
  const { tags, totalTags, untagged } = data;

  return (
    <SectionGroup
      title='タグ'
      icon={Tags}
      note={totalTags > 0 ? `全${formatCount(totalTags)}種類` : undefined}
    >
      {untagged.contents > 0 && (
        <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          <StatTile
            label='タグが付いていない作品'
            value={`${formatCount(untagged.contents)}件`}
            hint='タグを付けると絞り込みから辿れる'
          />
        </div>
      )}
      <TagUsageCard tags={tags} />
    </SectionGroup>
  );
}

function TagUsageCard({ tags }: { tags: StatsTagUsage[] }) {
  // 分母は一覧内の最大。全作品数に対する比だと上位が団子のとき差が見えない。
  // **上位 MAX_TAG_ROWS 件だけ出す** — 実運用ではタグが数百種類になり、全部並べると画面が埋まる
  const shownTags = tags.slice(0, MAX_TAG_ROWS);
  const restTags = tags.length - shownTags.length;
  const max = shownTags.reduce((top, tag) => Math.max(top, tag.contents), 0);

  return (
    <SectionCard title='利用の多いタグ' description='付いている作品数と、そのタグの閲覧時間'>
      {tags.length > 0 ? (
        <ul className='space-y-1.5'>
          {shownTags.map((tag) => (
            <li key={tag.id} data-testid='tag-row' className='flex items-center gap-3 text-sm'>
              <Link
                to={tagDrilldown(tag.id)}
                className='min-w-0 flex-1 truncate hover:underline'
                title={tag.title}
              >
                {tag.title}
              </Link>
              <div className='hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted sm:block'>
                <div
                  data-testid='tag-bar-fill'
                  // 用途色の表が持つ主役色（storage の容量バーと同じ sky）
                  className={`h-full ${SECTION_SERIES.spending.colorClass}`}
                  style={{ width: `${toPercent(tag.contents, max)}%` }}
                />
              </div>
              <span className='w-16 shrink-0 text-right tabular-nums'>{`${formatCount(tag.contents)}件`}</span>
              <span className='w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground'>
                {formatDuration(tag.activeMs)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>使われているタグがありません</p>
      )}
      {restTags > 0 && (
        <p className='mt-2 text-xs text-muted-foreground'>{`ほか ${restTags}種類`}</p>
      )}
    </SectionCard>
  );
}
