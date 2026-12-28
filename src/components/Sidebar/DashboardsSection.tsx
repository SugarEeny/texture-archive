import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UnifiedModal } from '../UnifiedModal';
import { DashboardNavItem } from './DashboardNavItem';
import { DashboardFormDialog } from '../dashboard/DashboardFormDialog';
import { useSharedVisibilitySetting } from '../../utils/sharedVisibilitySettingStore';
import { filterSharedForSidebar } from './sidebarSharedFilter';
import { removeDashboard, useDashboards } from '../../utils/dashboardsStore';
import type { DashboardSummary } from '../../types/dashboard';

interface Props {
  /** 現在開いているダッシュボード ID（URL の :dashboardId） */
  activeId: string | undefined;
  onNavigate: (id: string) => void;
}

/**
 * 自分のものを sortOrder 順で先に、他ユーザーの公開ダッシュボードを後に分ける。
 * 後者は**サーバーが返した順のまま**にする（他人の sortOrder は自分の並びと無関係な値なので、
 * 混ぜて並べ替えても意味のある順序にならない）。
 */
function splitDashboards(list: readonly DashboardSummary[]) {
  return {
    own: list.filter((d) => d.isOwner).sort((a, b) => a.sortOrder - b.sortOrder),
    others: list.filter((d) => !d.isOwner)
  };
}

/**
 * サイドバーの「ダッシュボード」セクションの中身。ContentListsSection と同じ骨格。
 *
 * 一覧が未取得（null）のうちは**何も描かない** — 0 件と区別が付かないと、
 * 取得前に見出しや追加行だけがちらついてしまう（`useDashboards` が取得も発火する）。
 *
 * 作成 / リネームのダイアログと削除確認は**このセクションが描画する**。行（メニュー）の
 * JSX 内に置くとメニューを閉じた瞬間にモーダルごとアンマウントされるため
 * （docs/patterns.md「グローバルダイアログホスト」）。サイドバーは仮想化されず常時
 * マウントなので、contentListDialogStore のようなアプリ全体ホストまでは要らない。
 */
export function DashboardsSection({ activeId, onNavigate }: Props) {
  const dashboards = useDashboards();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DashboardSummary | null>(null);
  const [deleting, setDeleting] = useState<DashboardSummary | null>(null);

  const showShared = useSharedVisibilitySetting()?.dashboards ?? null;
  const { own, others } = useMemo(
    () => splitDashboards(filterSharedForSidebar(dashboards ?? [], showShared)),
    [dashboards, showShared]
  );

  const closeForm = () => {
    setCreating(false);
    setEditing(null);
  };

  const handleDeleteConfirmed = () => {
    if (deleting) void removeDashboard(deleting.id);
    setDeleting(null);
  };

  if (dashboards === null) return null;

  const renderItem = (dashboard: DashboardSummary) => (
    <DashboardNavItem
      key={dashboard.id}
      dashboard={dashboard}
      active={dashboard.id === activeId}
      onClick={() => onNavigate(dashboard.id)}
      onRename={() => setEditing(dashboard)}
      onDelete={() => setDeleting(dashboard)}
    />
  );

  return (
    <>
      {own.map(renderItem)}
      {others.length > 0 && (
        <div className='px-3 pt-2 text-[10px] text-muted-foreground/70'>
          他のユーザーの公開ダッシュボード
        </div>
      )}
      {others.map(renderItem)}
      <button
        type='button'
        onClick={() => setCreating(true)}
        // button は div と違い幅が中身なりになるので、他の行と同じ見た目にするには
        // 明示的に幅を指定する（mx-2 の左右 8px = 1rem を差し引く）
        className='mx-2 my-0.5 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground'
      >
        <Plus size={16} className='shrink-0' />
        <span className='truncate'>新しいダッシュボード</span>
      </button>

      <DashboardFormDialog
        open={creating || editing !== null}
        onOpenChange={(next) => !next && closeForm()}
        dashboard={editing ?? undefined}
        onCreated={onNavigate}
      />

      {/* 削除はゴミ箱を経由せず即座に消えるので必ず確認を挟む（DeleteConfirmDialog と同じ形） */}
      <UnifiedModal
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        closeOnBackdropClick={false}
        className='w-full space-y-4 p-6 sm:max-w-md'
      >
        <div role='alertdialog' aria-modal='true'>
          <h2 className='text-lg font-semibold'>ダッシュボードを削除しますか？</h2>
          <p className='mt-2 text-sm text-muted-foreground'>
            「{deleting?.name}」を削除します。置いたウィジェットも一緒に消え、元に戻せません。
          </p>
          <div className='mt-4 flex justify-end gap-2'>
            <Button variant='outline' onClick={() => setDeleting(null)}>
              キャンセル
            </Button>
            <Button variant='destructive' onClick={handleDeleteConfirmed}>
              削除する
            </Button>
          </div>
        </div>
      </UnifiedModal>
    </>
  );
}
