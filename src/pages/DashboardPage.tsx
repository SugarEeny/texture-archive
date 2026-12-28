import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { AlertCircle, Minimize } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { FLUSH_PX_5 } from '../utils/safeArea';
import { useDashboardDetail } from '../hooks/useDashboardDetail';
import { useDashboardEditor } from '../hooks/useDashboardEditor';
import { useDashboardFullscreen } from '../hooks/useDashboardFullscreen';
// useDashboards は未取得なら自分で取得を促すので、ここから ensure を呼ぶ必要はない
import { useDashboards } from '../utils/dashboardsStore';
import { DashboardCanvas } from '../components/dashboard/DashboardCanvas';
import { DashboardToolbar } from '../components/dashboard/DashboardToolbar';
import { loadDashboardEditor } from '../components/dashboard/editor/dashboardEditorLoader';
import type { DashboardBody } from '../types/dashboard';

// 編集ドロワーは閲覧経路には要らない（他人の公開盤では編集モードに入れない）ので、
// ページのチャンクから外す。中身が抱える @dnd-kit 一式まで一緒に外れる
const DashboardEditorDrawer = lazy(() =>
  loadDashboardEditor().then((m) => ({ default: m.DashboardEditorDrawer }))
);

/**
 * ダッシュボード表示ページ。`/dashboard`（ID 無し）は自分の先頭ダッシュボードへ送る。
 * サーバーは初回取得時に既定ダッシュボードを用意するので、0件で行き止まりにはならない。
 *
 * 編集の入口をヘッダーではなくページ内ツールバーに置いているのは、ヘッダーへ差し込むと
 * AppLayout がダッシュボードの状態を知る必要が生まれ、今回一掃した専用分岐が戻るため。
 */
export default function DashboardPage() {
  const { dashboardId } = useParams<{ dashboardId: string }>();
  const dashboards = useDashboards();
  const { dashboard, setDashboard, isLoading, error } = useDashboardDetail(dashboardId);
  const { isEditing, setIsEditing, update, saveState, retry } = useDashboardEditor(
    dashboard,
    setDashboard
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // ドロワーが自分で持つ最小化状態のミラー。本文の余白をそれに合わせて詰めるために要る
  const [drawerMinimized, setDrawerMinimized] = useState(false);
  // フォトフレーム用途の全画面。ヘッダー / サイドバー / ボトムナビは Fullscreen API が
  // 画面外へ追いやるので、この要素を対象にするだけで CSS の出し分けは要らない
  const rootRef = useRef<HTMLDivElement>(null);
  const {
    isFullscreen,
    isSupported: canFullscreen,
    enter: enterFullscreen,
    exit: exitFullscreen
  } = useDashboardFullscreen(rootRef);

  const handleEnterFullscreen = useCallback(() => void enterFullscreen(), [enterFullscreen]);
  const handleExitFullscreen = useCallback(() => void exitFullscreen(), [exitFullscreen]);

  const handleToggleEditing = useCallback(() => {
    setIsEditing(!isEditing);
    // 編集に入ったら設定ドロワーも開く（何もできない編集モードに入り込ませない）。
    // 抜けるときは選択も畳む
    setDrawerOpen(!isEditing);
    if (isEditing) setSelectedId(null);
  }, [isEditing, setIsEditing]);

  // Esc は「選択解除 → ドロワーを閉じる」の順に効かせる。逆にすると、要素を選んだまま
  // ドロワーだけ閉じてしまい、選択枠が残ったのに設定できない状態になる。
  // setState の updater は純粋でなければならない（StrictMode で二重実行される）ので、
  // 分岐は updater の外で selectedId を読んで書く
  useEffect(() => {
    if (!isEditing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedId) setSelectedId(null);
      else setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditing, selectedId]);

  // ID 無しで来たら自分の先頭へ。一覧には他ユーザーの公開ダッシュボードも混ざるので所有分に絞る
  if (!dashboardId) {
    if (dashboards === null) return <PageGate state='loading' />;
    const own = dashboards.find((d) => d.isOwner);
    if (!own) return <PageGate state='empty' />;
    return <Navigate to={`/dashboard/${own.id}`} replace />;
  }

  if (isLoading) return <PageGate state='loading' />;
  if (error || !dashboard) return <PageGate state='error' message={error} />;

  const handleBodyChange = (body: DashboardBody) => update({ ...dashboard, body });
  const isFit = dashboard.fitMode === 'fit';
  // ドロワーは非モーダルで右側に浮くので、開いている間はその幅ぶん本文を寄せる。
  // 寄せないとツールバーの「編集を終了」がパネルの下に隠れて押せなくなる
  // （SP ではドロワーが下から出るので寄せる必要はない）。
  // 最小化中は細いタブしか残らないので、余白もそのぶんだけに詰める
  const drawerGutter =
    isEditing && drawerOpen ? (drawerMinimized ? 'sm:pr-10' : 'sm:pr-[26rem] lg:pr-[29.5rem]') : '';

  // 通常時: fit は1画面に収めるので高さを固定する。scroll は中身に任せ、スクロールは
  // 他ページと同じく #main-scroll-container が引き受ける（ScrollTopButton 等の挙動を揃える）。
  // 全画面時: ページのガター（py-2 / FLUSH_PX_5）を落としてキャンバスを画面いっぱいに出す。
  // scroll 表示では自前で overflow-auto を持つ必要がある —
  // 普段スクロールを引き受けている #main-scroll-container は全画面要素の外に残るため
  const rootClass = isFullscreen
    ? `flex h-full flex-col bg-background ${isFit ? '' : 'overflow-auto'}`
    : `flex flex-col ${isFit ? 'h-full' : ''} py-2 ${FLUSH_PX_5} ${drawerGutter} transition-[padding] duration-200`;

  return (
    <div ref={rootRef} className={rootClass}>
      {/* 全画面はツールバーごと消す。棚 / フォトフレームとして「キャンバスだけ」を見せる用途なので、
          タイトルと操作は復帰ボタン以外いらない */}
      {!isFullscreen && (
        <DashboardToolbar
          name={dashboard.name}
          ownerName={dashboard.isOwner ? null : dashboard.ownerName}
          isOwner={dashboard.isOwner}
          isEditing={isEditing}
          onToggleEditing={handleToggleEditing}
          onOpenDrawer={() => setDrawerOpen(true)}
          saveState={saveState}
          onRetry={retry}
          canFullscreen={canFullscreen}
          onEnterFullscreen={handleEnterFullscreen}
        />
      )}

      {isFullscreen && <FullscreenExitButton onClick={handleExitFullscreen} />}

      <div className={isFit ? 'min-h-0 flex-1' : ''}>
        <DashboardCanvas
          body={dashboard.body}
          cols={dashboard.cols}
          fitMode={dashboard.fitMode}
          rowHeight={dashboard.rowHeight}
          rows={dashboard.rows}
          isEditing={isEditing}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onBodyChange={handleBodyChange}
          allowOverlap={dashboard.allowOverlap}
          forceGrid={isFit}
        />
      </div>

      {/* 取得中は何も出さない。キャンバスは既に編集モードの見た目（方眼）に変わっており、
          編集ボタンの hover / 押下で先読みしてあるので、待ちが見えることはまずない */}
      {isEditing && (
        <Suspense fallback={null}>
          <DashboardEditorDrawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            dashboard={dashboard}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChange={update}
            onMinimizedChange={setDrawerMinimized}
          />
        </Suspense>
      )}
    </div>
  );
}

/**
 * 全画面からの復帰ボタン。Esc は OS / ブラウザが処理してくれるが、タッチ端末には Esc が
 * 無いので画面内にも導線が要る。フォトフレームの邪魔をしないよう普段は薄く置き、
 * ホバー / フォーカスで立ち上げる。
 * fixed は全画面要素の中では「その要素の箱」基準になるので、scroll 表示でも右上に残る。
 */
function FullscreenExitButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant='secondary'
      size='icon'
      onClick={onClick}
      title='全画面表示を終了'
      aria-label='全画面表示を終了'
      className='fixed right-3 top-3 z-30 rounded-xl opacity-20 transition-opacity hover:opacity-100 focus-visible:opacity-100'
    >
      <Minimize size={16} />
    </Button>
  );
}

/** 読み込み中 / エラー / 空 の 3 状態（EditContentPageScaffold と同じ形） */
function PageGate({
  state,
  message
}: {
  state: 'loading' | 'error' | 'empty';
  message?: string | null;
}) {
  if (state === 'loading') {
    return (
      <div
        role='status'
        aria-label='読み込み中'
        className='flex h-full items-center justify-center py-24'
      >
        <BrandSpinner size={32} className='text-muted-foreground' />
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className='flex h-full flex-col items-center justify-center gap-3 py-24 text-destructive'>
        <AlertCircle className='size-8' />
        <p className='text-sm'>{message ?? 'ダッシュボードを読み込めませんでした'}</p>
      </div>
    );
  }
  return (
    <div className='flex h-full flex-col items-center justify-center gap-3 py-24 text-muted-foreground'>
      <p className='font-medium'>ダッシュボードがありません</p>
      <p className='text-sm'>サイドバーから作成できます</p>
    </div>
  );
}
