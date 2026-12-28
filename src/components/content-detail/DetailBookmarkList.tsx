import { useNavigate } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import type { ContentDetailBookmark, ContentDetailFile } from '../../types/ui';
import { DetailGridCard, DetailCardGrid } from './DetailGridCard';
import { toBookmarkCard, type BookmarkCard } from './bookmarkCardMeta';
import { ON_ART_CHIP } from './detailChip';

interface DetailBookmarkListProps {
  bookmarks: ContentDetailBookmark[];
  files: ContentDetailFile[];
  contentId: number;
  contentTypeId: string;
}

/** 箱の左上のチップ。位置が人の読める数でないもの（曲単体・文章）はアイコンだけ */
function BookmarkChip({ card }: { card: BookmarkCard }) {
  if (!card.chipIcon) return <span className={ON_ART_CHIP}>{card.chip}</span>;
  return (
    <span
      className={`${ON_ART_CHIP} inline-flex`}
      role='img'
      aria-label={card.chip}
      title={card.chip}
    >
      <Bookmark className='size-3' aria-hidden />
    </span>
  );
}

/**
 * しおりタブ（リファレンス DetailB）。
 *
 * **絵で思い出せるようにグリッドで並べる。** 以前は 420px の枠にコメントと位置だけを
 * 積んだリストで、しおりを付けた場面そのものは分からなかった。画像はそのページ、
 * 動画はそのフレームを実際に出す（どちらもサーバに切り出し口がある）。
 * 音声と文章にはフレームの概念が無いので種別プレースホルダのまま。
 *
 * **チップと日付の位置は他のタブと同じ**（`DetailGridCard`）。しおり・バリアント・
 * シリーズで形が揃っていないと、タブを切り替えるたびに目が置き場所を探し直す。
 */
export function DetailBookmarkList({
  bookmarks,
  files,
  contentId,
  contentTypeId
}: DetailBookmarkListProps) {
  const navigate = useNavigate();
  const all = bookmarks ?? [];

  if (all.length === 0) {
    return (
      <div className='flex flex-col items-center gap-2 py-12 text-center'>
        <Bookmark className='size-7 text-muted-foreground' strokeWidth={1.5} />
        <p className='text-sm text-muted-foreground'>ブックマークがありません</p>
        <p className='text-[11px] text-muted-foreground'>
          ビューアーで開いて、戻りたい場所にブックマークを付けられます
        </p>
      </div>
    );
  }

  return (
    <DetailCardGrid>
      {all.map((b) => {
        const card = toBookmarkCard(b, { contentId, contentTypeId, files: files ?? [] });
        return (
          <DetailGridCard
            key={card.id}
            src={card.thumbUrl}
            alt={card.title}
            contentTypeId={contentTypeId}
            title={card.title}
            subtitle={card.subtitle}
            topLeft={<BookmarkChip card={card} />}
            onClick={() => navigate(card.href)}
            ariaLabel={`${card.title} を開く`}
          />
        );
      })}
    </DetailCardGrid>
  );
}
