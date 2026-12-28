import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CustomViewNavItem } from './CustomViewNavItem';
import { ViewEditDialog } from './ViewEditDialog';
import { useCustomViews } from '../../hooks/useCustomViews';
import { buildViewSearch } from '../../utils/customViewQuery';
import { DEFAULT_VIEW_ICON } from '../../utils/viewIcons';
import type { CustomView } from '../../types/customView';

interface Props {
  pathname: string;
  navigate: (path: string) => void;
  /** ビュー経由で開いている作品の子アイテム。該当ビューの行の下へぶら下げる */
  subItem?: ReactNode;
}

/**
 * サイドバーのカスタムビュー一覧。「すべての作品」の直下に並ぶ。
 *
 * 押すと保存済みの条件を URL クエリへ展開して開く（`?view=<id>&ct=…`）。検索語や
 * 出版社/著者バナーは引き継がない — ビューは「保存した条件そのもの」を再現するものなので、
 * 直前に見ていた探し物を混ぜると保存時と結果が一致しなくなる。
 *
 * 1件も無いうちは行ごと出さない（使う前から場所だけ取らない）。作成はドロワーのフッターから行う。
 */
export function CustomViewsSection({ pathname, navigate, subItem }: Props) {
  const [searchParams] = useSearchParams();
  const { views, updateView, duplicateView, moveView, deleteView } = useCustomViews();
  const [editing, setEditing] = useState<CustomView | null>(null);

  // 作品一覧を見ているとき、および子アイテム（このビュー経由で開いた作品）を預かっているときが現在地
  const activeId = pathname === '/contents' || subItem ? searchParams.get('view') : null;

  const handleDelete = (view: CustomView) => {
    deleteView(view.id);
    if (activeId === view.id) navigate('/contents');
  };

  if (!views.length) return null;

  return (
    <>
      {views.map((view, index) => (
        <CustomViewNavItem
          key={view.id}
          view={view}
          active={activeId === view.id}
          isFirst={index === 0}
          isLast={index === views.length - 1}
          onOpen={() => navigate(`/contents?${buildViewSearch(view)}`)}
          onEdit={() => setEditing(view)}
          onDuplicate={() => duplicateView(view.id)}
          onMove={(delta) => moveView(view.id, delta)}
          onDelete={() => handleDelete(view)}
        >
          {view.id === activeId ? subItem : null}
        </CustomViewNavItem>
      ))}
      <ViewEditDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        currentName={editing?.name ?? ''}
        currentIcon={editing?.icon ?? DEFAULT_VIEW_ICON}
        onConfirm={(patch) => editing && updateView(editing.id, patch)}
      />
    </>
  );
}
