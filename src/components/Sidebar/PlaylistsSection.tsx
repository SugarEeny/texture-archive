import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { PlaylistNavItem } from './PlaylistNavItem';
import { SidebarSortable } from './SidebarSortable';
import { SortableNavRow } from './SortableNavRow';
import { useSharedVisibilitySetting } from '../../utils/sharedVisibilitySettingStore';
import { filterSharedForSidebar } from './sidebarSharedFilter';
import { usePlaylists } from '../../hooks/usePlaylists';
import {
  openCreatePlaylistDialog,
  openEditPlaylistDialog,
  openDeletePlaylistDialog
} from '../../utils/playlistDialogStore';

interface Props {
  pathname: string;
  navigate: (path: string) => void;
}

/**
 * サイドバーのプレイリスト一覧。
 *
 * マイリスト（作品の棚。`/contents?list=N` の絞り込みとして開く）と違い、
 * プレイリストは**トラックの列**なので専用ページ `/playlists/:id` を開く。
 * そのため現在地は pathname だけで決まり、マーカー付きクエリ（from=list）は要らない。
 *
 * **現在地の判定に useParams を使わない**。Sidebar.test.tsx が react-router-dom を
 * 丸ごと vi.mock していて useParams が常に空を返すため、prop の pathname を読む
 * （ContentListsSection と同じ方針）。
 *
 * ダイアログは**この節では描かない**。作成はカードメニューやキューパネルからも開くので、
 * AppLayout 直下の PlaylistEditDialogHost に一本化してある
 * （DashboardsSection は自前で描いているが、あちらはサイドバー以外に導線が無い）。
 */
export function PlaylistsSection({ pathname, navigate }: Props) {
  const { playlists, reorder } = usePlaylists();
  const showShared = useSharedVisibilitySetting()?.playlists ?? null;
  // 他人の共有だけ絞る（ストアの一覧は絞らない。直リンクで開けるまま）
  // 自分の分（sortOrder 順のまま）→ 他人の共有の順。並べ替えは自分の分だけが対象
  const visiblePlaylists = useMemo(() => {
    const visible = filterSharedForSidebar(playlists, showShared);
    return [...visible.filter((p) => p.isOwner), ...visible.filter((p) => !p.isOwner)];
  }, [playlists, showShared]);
  const ownIds = useMemo(
    () => visiblePlaylists.filter((p) => p.isOwner).map((p) => p.id),
    [visiblePlaylists]
  );

  const activeId = pathname.startsWith('/playlists/') ? Number(pathname.split('/')[2]) : null;

  return (
    <>
      <SidebarSortable ids={ownIds} onReorder={(ids) => void reorder(ids)}>
        {visiblePlaylists.map((playlist) => (
          <SortableNavRow key={playlist.id} id={playlist.id} disabled={!playlist.isOwner}>
            <PlaylistNavItem
              playlist={playlist}
              active={playlist.id === activeId}
              onClick={() => navigate(`/playlists/${playlist.id}`)}
              onRename={() => openEditPlaylistDialog(playlist.id)}
              onDelete={() => openDeletePlaylistDialog(playlist.id)}
            />
          </SortableNavRow>
        ))}
      </SidebarSortable>
      <button
        type='button'
        onClick={() => openCreatePlaylistDialog()}
        // button は div と違い幅が中身なりになるので、他の行と同じ見た目にするには
        // 明示的に幅を指定する（mx-2 の左右 8px = 1rem を差し引く）
        className='mx-2 my-0.5 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground'
      >
        <Plus size={16} className='shrink-0' />
        <span className='truncate'>新しいプレイリスト</span>
      </button>
    </>
  );
}
