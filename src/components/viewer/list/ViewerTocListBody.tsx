import type { ComicInfoTocEntry } from '../../../types/comicInfo';
import { activeTocPage } from '../../../utils/comicInfoToc';

interface Props {
  toc: ComicInfoTocEntry[];
  currentPage: number;
  onGoto: (page: number) => void;
  onClose: () => void;
}

/** 画像ビューアーの目次一覧ボディ（cbz 同梱 ComicInfo の Bookmark 由来）。 */
export function ViewerTocListBody({ toc, currentPage, onGoto, onClose }: Props) {
  const active = activeTocPage(toc, currentPage);

  const goto = (page: number) => {
    onGoto(page);
    onClose();
  };

  if (toc.length === 0) {
    return <p className='p-4 text-center text-muted-foreground'>目次はありません</p>;
  }

  const entries = [...toc].sort((a, b) => a.page - b.page);

  return (
    <ul className='p-2 text-sm'>
      {entries.map((entry) => {
        const isActive = entry.page === active;
        return (
          <li key={entry.page}>
            <button
              type='button'
              // 支援技術に届くよう、現在地は実際に操作できる button 側に持たせる
              aria-current={isActive ? 'true' : undefined}
              onClick={() => goto(entry.page)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-start hover:bg-accent ${
                isActive ? 'text-foreground font-semibold' : 'text-muted-foreground'
              }`}
            >
              <span className='min-w-0 truncate'>{entry.title}</span>
              <span className='shrink-0 tabular-nums text-xs text-muted-foreground'>
                {entry.page}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
