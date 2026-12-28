import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ContentListNavItem } from './ContentListNavItem';
import { useContentLists } from '../../hooks/useContentLists';
import { useSharedVisibilitySetting } from '../../utils/sharedVisibilitySettingStore';
import { filterSharedForSidebar } from './sidebarSharedFilter';
import { activeListId, buildListSearch } from '../../utils/contentListQuery';
import {
  openCreateContentListDialog,
  openEditContentListDialog
} from '../../utils/contentListDialogStore';

interface Props {
  pathname: string;
  navigate: (path: string) => void;
  /** リスト経由で開いている作品の子アイテム。該当リストの行の下へぶら下げる */
  subItem?: ReactNode;
}

/**
 * サイドバーのマイリスト一覧。カスタムビューの直下に並ぶ。
 *
 * カスタムビュー（保存した絞り込み条件 = 動的）と違い、マイリストは**手で選んだ作品の集合**。
 * 開くと `/contents?list=<id>&from=list` になり、表示形式・検索・他フィルタはそのまま使える。
 * `from=list` は「この行から開いた」印で、絞り込みドロワーが書く同じ形の `?list=` と
 * 区別するためだけに付く（→ `utils/contentListQuery`）。
 *
 * `CustomViewsSection` は 0 件なら行ごと出さないが、こちらは
 * **お気に入りだけは 0 件でも常に出す**（★の受け皿がどこにあるか分からなくなるため）。
 *
 * 編集・作成ダイアログは AppLayout 直下の単一ホストが描画する（ここでは開くだけ）。
 */
export function ContentListsSection({ pathname, navigate, subItem }: Props) {
  const [searchParams] = useSearchParams();
  const { lists, update, remove } = useContentLists();
  const showShared = useSharedVisibilitySetting()?.contentLists ?? null;
  // 他人の共有だけ絞る。お気に入り等のシステムリストは自分のもの（isOwner）なので常に出る。
  // ストアの一覧自体は絞らない（直リンクで開けるまま）
  const visibleLists = filterSharedForSidebar(lists, showShared);

  // マーカー付き（＝この行から開いた）ときだけ現在地。一覧の絞り込みドロワーで
  // 同じリストを選んだだけなら現在地は「すべての作品」側にある。
  // 子アイテム（このリスト経由で開いた作品）を預かっているときも現在地
  const activeId = pathname === '/contents' || subItem ? activeListId(searchParams) : null;

  const handleDelete = (listId: number) => {
    remove(listId);
    // 開いていたリストを消したら一覧へ戻す（絞り込みだけ残ると空表示になる）
    if (activeId === listId) navigate('/contents');
  };

  return (
    <>
      {visibleLists.map((list) => (
        <ContentListNavItem
          key={list.id}
          list={list}
          active={activeId === list.id}
          onOpen={() => navigate(`/contents?${buildListSearch(list.id)}`)}
          onEdit={() => openEditContentListDialog(list.id)}
          onToggleShared={() => update(list.id, { isShared: !list.isShared })}
          onDelete={() => handleDelete(list.id)}
        >
          {list.id === activeId ? subItem : null}
        </ContentListNavItem>
      ))}
      <button
        type='button'
        onClick={() => openCreateContentListDialog()}
        // button は div と違い幅が中身なりになるので、他の行と同じ見た目にするには
        // 明示的に幅を指定する（mx-2 の左右 8px = 1rem を差し引く）
        className='mx-2 my-0.5 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground'
      >
        <Plus size={16} className='shrink-0' />
        <span className='truncate'>新しいリスト</span>
      </button>
    </>
  );
}
