import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { BookmarkListNavItem } from './BookmarkListNavItem';
import { useBookmarkLists } from '../../hooks/useBookmarkLists';
import { useSharedVisibilitySetting } from '../../utils/sharedVisibilitySettingStore';
import { filterSharedForSidebar } from './sidebarSharedFilter';
import { SidebarSortable } from './SidebarSortable';
import { SortableNavRow } from './SortableNavRow';
import { openCreateBookmarkListDialog } from '../../utils/bookmarkListDialogStore';

interface Props {
  pathname: string;
  navigate: (path: string) => void;
}

/**
 * サイドバーのブックマークリスト一覧。専用ページ `/bookmark-lists/:id` を開くので、
 * 現在地は pathname だけで決まる。**useParams は使わない**（Sidebar.test が react-router-dom を
 * 丸ごとモックしていて常に空になるため。PlaylistsSection と同じ方針）。
 * ダイアログはここでは描かない（BookmarkListDialogHost に一本化）。
 */
export function BookmarkListsSection({ pathname, navigate }: Props) {
  const { bookmarkLists, reorder } = useBookmarkLists();
  const showShared = useSharedVisibilitySetting()?.bookmarkLists ?? null;

  // 自分の分（sortOrder 順のまま）→ 他人の共有の順。並べ替えは自分の分だけが対象
  // ストアの一覧自体は絞らない（BookmarkListPage の「一覧から消えたら離れる」判定のため）
  const ordered = useMemo(() => {
    const visible = filterSharedForSidebar(bookmarkLists, showShared);
    return [...visible.filter((l) => l.isOwner), ...visible.filter((l) => !l.isOwner)];
  }, [bookmarkLists, showShared]);

  const ownIds = useMemo(() => ordered.filter((l) => l.isOwner).map((l) => l.id), [ordered]);

  const activeId = pathname.startsWith('/bookmark-lists/') ? Number(pathname.split('/')[2]) : null;

  return (
    <>
      <SidebarSortable ids={ownIds} onReorder={(ids) => void reorder(ids)}>
        {ordered.map((list) => (
          <SortableNavRow key={list.id} id={list.id} disabled={!list.isOwner}>
            <BookmarkListNavItem
              list={list}
              active={list.id === activeId}
              onClick={() => navigate(`/bookmark-lists/${list.id}`)}
            />
          </SortableNavRow>
        ))}
      </SidebarSortable>
      <button
        type='button'
        onClick={openCreateBookmarkListDialog}
        // button は幅が中身なりになるので、他の行と揃えるため幅を明示する（mx-2 の左右 1rem 分を引く）
        className='mx-2 my-0.5 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground'
      >
        <Plus size={16} className='shrink-0' />
        <span className='truncate'>新しいブックマークリスト</span>
      </button>
    </>
  );
}
