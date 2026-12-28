import { Bookmark, Pencil, TextSelect } from 'lucide-react';
import { useState } from 'react';
import type { DocTocEntry } from '../../../utils/document/documentModel';
import { activeTocEntry } from '../../../utils/document/tocLookup';
import { ViewerListModal } from '../list/ViewerListModal';
import { BookmarkListAddButton } from '../../bookmarkList/BookmarkListAddButton';

export interface DocumentBookmarkItem {
  id: number;
  positionStart: number;
  /** null=点しおり、値あり=範囲しおり */
  positionEnd: number | null;
  comment: string | null;
  /** 本文抜粋（呼び出し側が生成） */
  snippet: string;
  /** しおりの位置の章名（目次が無ければ null）。リストへ入れるときに写す */
  chapterTitle: string | null;
}

interface DocumentTocModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  toc: DocTocEntry[];
  bookmarks: DocumentBookmarkItem[];
  currentOffset: number;
  onJumpOffset: (offset: number) => void;
  onEditBookmark: (bookmark: DocumentBookmarkItem) => void;
}

type Tab = 'toc' | 'bookmarks';

/**
 * ギャラリー（目次・しおり）モーダル。画像/動画ビューアーと同じ ViewerListModal シェルを使い、
 * タブ切替でジャンプ先を選ぶ。
 */
export function DocumentTocModal({
  open,
  onOpenChange,
  toc,
  bookmarks,
  currentOffset,
  onJumpOffset,
  onEditBookmark
}: DocumentTocModalProps) {
  const [tab, setTab] = useState<Tab>('toc');
  const activeOffset = activeTocEntry(toc, currentOffset)?.offset ?? null;

  const jump = (offset: number) => {
    onJumpOffset(offset);
    onOpenChange(false);
  };

  return (
    <ViewerListModal
      open={open}
      onOpenChange={onOpenChange}
      activeTab={tab}
      onTabChange={(key) => setTab(key as Tab)}
      tabs={[
        {
          key: 'toc',
          label: '目次',
          content: (
            <div className='p-2 text-sm'>
              <TocList toc={toc} activeOffset={activeOffset} onJump={jump} />
            </div>
          )
        },
        {
          key: 'bookmarks',
          label: 'ブックマーク',
          count: bookmarks.length,
          content: (
            <div className='p-2 text-sm'>
              <BookmarkList bookmarks={bookmarks} onJump={jump} onEdit={onEditBookmark} />
            </div>
          )
        }
      ]}
    />
  );
}

function TocList({
  toc,
  activeOffset,
  onJump
}: {
  toc: DocTocEntry[];
  activeOffset: number | null;
  onJump: (offset: number) => void;
}) {
  if (toc.length === 0) {
    return <p className='p-4 text-center text-muted-foreground'>目次はありません</p>;
  }
  return (
    <ul>
      {toc.map((entry) => {
        const isActive = entry.offset === activeOffset;
        return (
          <li
            key={`${entry.blockIndex}-${entry.offset}`}
            aria-current={isActive ? 'true' : undefined}
          >
            <button
              type='button'
              onClick={() => onJump(entry.offset)}
              style={{ paddingInlineStart: `${(entry.level - 1) * 1.25 + 0.75}rem` }}
              className={`w-full text-start py-2 pe-3 rounded-xl hover:bg-accent ${
                isActive ? 'text-foreground font-semibold' : 'text-muted-foreground'
              }`}
            >
              {entry.title}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function BookmarkList({
  bookmarks,
  onJump,
  onEdit
}: {
  bookmarks: DocumentBookmarkItem[];
  onJump: (offset: number) => void;
  onEdit: (bookmark: DocumentBookmarkItem) => void;
}) {
  if (bookmarks.length === 0) {
    return <p className='p-4 text-center text-muted-foreground'>ブックマークはありません</p>;
  }
  return (
    <ul className='space-y-1'>
      {bookmarks.map((bm) => (
        <li key={bm.id} className='flex items-start gap-2 rounded-xl hover:bg-accent p-2'>
          <span className='mt-0.5 text-muted-foreground shrink-0'>
            {bm.positionEnd === null ? (
              <Bookmark className='size-4' />
            ) : (
              <TextSelect className='size-4' />
            )}
          </span>
          <button
            type='button'
            onClick={() => onJump(bm.positionStart)}
            className='flex-1 text-start min-w-0'
          >
            <p className='truncate'>{bm.snippet}</p>
            {bm.comment ? (
              <p className='text-xs text-muted-foreground truncate'>{bm.comment}</p>
            ) : null}
          </button>
          <BookmarkListAddButton
            bookmarkId={bm.id}
            excerpt={bm.snippet}
            chapterTitle={bm.chapterTitle ?? undefined}
            variant='icon'
            tone='ghost'
            className='size-7 shrink-0'
          />
          <button
            type='button'
            aria-label='編集'
            onClick={() => onEdit(bm)}
            className='p-1 rounded-sm hover:bg-accent shrink-0'
          >
            <Pencil className='size-4' />
          </button>
        </li>
      ))}
    </ul>
  );
}
