import { Pencil, Check, SlidersHorizontal, AlertCircle, Maximize } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { prefetchDashboardEditor } from './editor/dashboardEditorLoader';
import type { DashboardSaveState } from '../../hooks/useDashboardEditor';

/**
 * ダッシュボードのページ内ツールバー。タイトル左 / 操作右は MasterTableLayout・PeopleListLayout と
 * 同じ骨格で、他ページと手触りを揃えるためにヘッダーではなくページ側に置いている
 * （ヘッダーへ差し込むと AppLayout がダッシュボードの状態を知る必要が生まれ、
 *  今回一掃したばかりの専用分岐が戻ってきてしまう）。
 */
interface DashboardToolbarProps {
  name: string;
  ownerName: string | null;
  isOwner: boolean;
  isEditing: boolean;
  onToggleEditing: () => void;
  onOpenDrawer: () => void;
  saveState: DashboardSaveState;
  onRetry: () => void;
  /** Fullscreen API 非対応（iOS Safari 等）なら false。ボタンごと出さない */
  canFullscreen: boolean;
  onEnterFullscreen: () => void;
}

export function DashboardToolbar({
  name,
  ownerName,
  isOwner,
  isEditing,
  onToggleEditing,
  onOpenDrawer,
  saveState,
  onRetry,
  canFullscreen,
  onEnterFullscreen
}: DashboardToolbarProps) {
  return (
    <div className='flex shrink-0 items-center gap-3 pb-2'>
      <h1 className='truncate text-xl font-semibold'>{name}</h1>
      {ownerName && (
        <span className='shrink-0 truncate text-xs text-muted-foreground/70'>{ownerName}</span>
      )}

      <div className='ml-auto flex shrink-0 items-center gap-2'>
        <SaveIndicator state={saveState} onRetry={onRetry} />
        {/*
          全画面は「見る」ための機能なので、編集ボタンと違い所有者かどうかで出し分けない
          （他人の公開ダッシュボードも大画面で眺められるようにする）。
          編集中だけ隠すのは、編集ドロワーが createPortal(document.body) で全画面要素の
          外に出てしまい、全画面のまま編集に入ると操作不能になるため。
        */}
        {canFullscreen && !isEditing && (
          <Button
            variant='secondary'
            size='sm'
            className='h-9 gap-1.5 rounded-xl px-2 lg:px-3'
            onClick={onEnterFullscreen}
            title='全画面表示'
            // lg 未満はラベルが display:none になるので、読み上げ名を明示しておく
            aria-label='全画面表示'
          >
            <Maximize size={14} />
            <span className='hidden lg:inline'>全画面</span>
          </Button>
        )}
        {isOwner && isEditing && (
          <Button
            variant='secondary'
            size='sm'
            className='h-9 gap-1.5 rounded-xl px-2 lg:px-3'
            onClick={onOpenDrawer}
          >
            <SlidersHorizontal size={14} />
            <span className='hidden lg:inline'>設定</span>
          </Button>
        )}
        {isOwner && (
          <Button
            variant={isEditing ? 'default' : 'secondary'}
            size='sm'
            className='h-9 gap-1.5 rounded-xl px-2 lg:px-3'
            onClick={onToggleEditing}
            // 編集ドロワーは遅延読み込みなので、押される前に取りに行く（押した瞬間には揃っている）
            onPointerEnter={prefetchDashboardEditor}
            onPointerDown={prefetchDashboardEditor}
          >
            {isEditing ? <Check size={14} /> : <Pencil size={14} />}
            <span className='hidden lg:inline'>{isEditing ? '編集を終了' : '編集'}</span>
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * 保存は 600ms デバウンスで裏に流れるので、成功時は何も出さない（通知が鬱陶しいだけ）。
 * 失敗のときだけ、手で並べた結果が消えていないこと + 再送できることを伝える。
 */
function SaveIndicator({ state, onRetry }: { state: DashboardSaveState; onRetry: () => void }) {
  if (state === 'saving') {
    return (
      <span className='flex items-center gap-1 text-xs text-muted-foreground'>
        <BrandSpinner size={12} />
        保存中
      </span>
    );
  }
  if (state === 'error') {
    return (
      <span className='flex items-center gap-1.5 text-xs text-destructive'>
        <AlertCircle className='size-3.5' />
        保存できませんでした
        <Button variant='ghost' size='xs' onClick={onRetry}>
          再試行
        </Button>
      </span>
    );
  }
  return null;
}
