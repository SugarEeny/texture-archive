import { useEffect, useEffectEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronsRight, Settings2, X } from 'lucide-react';
import { Button } from '../../ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui/tabs';
import { AddPanel } from './AddPanel';
import { SelectionPanel } from './SelectionPanel';
import { CanvasPanel } from './CanvasPanel';
import { LayerPanel } from './LayerPanel';
import { addGroup, addWidget, findNewNodeId, findNode } from '../../../utils/dashboardFactory';
import type { DashboardBody, DashboardDetail, DashboardWidgetType } from '../../../types/dashboard';

/**
 * ダッシュボード編集ドロワー。追加 / 選択中 / レイヤー / キャンバス の4タブ。
 *
 * ContentsControlDrawer と同じ**非モーダル**の箱にしている（オーバーレイもフォーカストラップも
 * 持たない）。背後のキャンバスを見ながら触るのがこの UI の目的そのもので、下書きを挟まず
 * 操作は即座に onChange で確定する。
 *
 * **外側クリックでは閉じない**のがコントロールドロワーとの違い。編集中は「キャンバス上の要素を
 * 選ぶ」= ドロワーの外側をクリックする操作そのものなので、外側クリックで閉じると選ぶたびに
 * 閉じてしまう。閉じるのは ✕ だけ。
 *
 * ヘッダー等が containing block を作っても位置がずれないよう body へ portal する。
 *
 * **最小化**（✕ とは別のトグル）は右端の細いタブだけを残して畳む。ヘッダーの帯 / «» ボタンの
 * どちらからでも畳め、戻すのは細いタブから。状態はこのコンポーネントが
 * 持ち、**閉じて開き直しても維持する**。ここでリセットすると、親が持つ「本文の余白」の
 * ミラー（onMinimizedChange で受けた値）と食い違い、細いタブなのに広い余白が空いたままになる。
 * 親へはマウント時にも現在値を流すので、編集モードを出入りしても両者はずれない。
 */
interface DashboardEditorDrawerProps {
  open: boolean;
  onClose: () => void;
  dashboard: DashboardDetail;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** メタ・body いずれの変更もこれ1本で返す（呼び出し側が useDashboardEditor.update に繋ぐ） */
  onChange: (next: DashboardDetail) => void;
  /** 最小化の状態。親は本文の右余白をこれに合わせて詰める（マウント時にも現在値を1回流す） */
  onMinimizedChange?: (minimized: boolean) => void;
}

type EditorTab = 'add' | 'select' | 'canvas' | 'layers';

const CONTENT_CLASS = 'min-h-0 flex-1 overflow-y-auto px-4 pb-4';

export function DashboardEditorDrawer({
  open,
  onClose,
  dashboard,
  selectedId,
  onSelect,
  onChange,
  onMinimizedChange
}: DashboardEditorDrawerProps) {
  // 選択されたものがある状態で開いたら、最初から設定を見せる
  const [tab, setTab] = useState<EditorTab>(selectedId ? 'select' : 'add');
  const [minimized, setMinimized] = useState(false);

  // 親は毎レンダーで新しい関数を渡してくるので、購読ではなく useEffectEvent で最新を読む
  const notifyMinimized = useEffectEvent((next: boolean) => onMinimizedChange?.(next));
  useEffect(() => {
    notifyMinimized(minimized);
  }, [minimized]);

  // キャンバス上で要素を選んだら設定へ直行させる。切り替えるのは selectedId が
  // **変化した**ときだけなので、手でタブを戻した後に同じ要素のまま再描画されても動かない。
  // 解除（null）でも動かさないのは、見ていた設定から追い出さないため。
  // useEffect 内の setState は react-hooks/set-state-in-effect に抵触するため、
  // 「render 中に前回値と比較して調整する」React 公式パターンで表現する
  // （CardThumbnail.tsx / useInfiniteContents.ts の prev* と同型）。
  // **レイヤータブにいる間は動かさない**。ツリーを見ながら次の行を選ぶのがあのタブの
  // 目的そのもので、選ぶたびに設定へ飛ぶとツリーが消えて並べ替えが続けられない。
  // 判定材料を「いまどのタブか」にしてあるのが要点で、「どこから選ばれたか」を
  // state で持つと onSelect の呼び出し側すべてにその責務が漏れる
  const [prevSelectedId, setPrevSelectedId] = useState(selectedId);
  if (prevSelectedId !== selectedId) {
    setPrevSelectedId(selectedId);
    if (selectedId && tab !== 'layers') setTab('select');
  }

  if (!open) return null;
  if (minimized) {
    return createPortal(<MinimizedTab onExpand={() => setMinimized(false)} />, document.body);
  }

  const selected = selectedId ? findNode(dashboard.body, selectedId) : null;
  const targetGroup = selected?.kind === 'group' ? selected.group : null;

  const applyBody = (body: DashboardBody) => onChange({ ...dashboard, body });

  /** 追加したものをそのまま設定できるよう、選択を移して「選択中」タブへ送る */
  const applyAdded = (body: DashboardBody) => {
    applyBody(body);
    const addedId = findNewNodeId(dashboard.body, body);
    if (addedId) onSelect(addedId);
    setTab('select');
  };

  const handleAddWidget = (type: DashboardWidgetType) => {
    applyAdded(addWidget(dashboard.body, type, targetGroup?.id ?? null, dashboard.cols));
  };

  /** 重なりがオフのときの導線。レイヤーパネルから設定の在り処へ送る */
  const handleGoToCanvas = () => setTab('canvas');

  const handleAddGroup = () => {
    applyAdded(addGroup(dashboard.body, dashboard.cols, '新しいグループ'));
  };

  return createPortal(
    <div
      role='dialog'
      aria-label='ダッシュボードを編集'
      className='fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-2xl border-t border-border bg-background shadow-lg sm:inset-x-auto sm:top-20 sm:right-4 sm:bottom-4 sm:w-96 sm:rounded-2xl sm:border lg:w-110'
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
    >
      <div className='flex shrink-0 items-center gap-2 px-4 py-3'>
        {/*
          タイトルの帯そのものを押しても畳めるようにする。**ネイティブの button** にしたので
          Enter / Space・フォーカスリングは素で効き、✕ と最小化ボタンは入れ子ではなく
          **兄弟**なので誤発火し得ない（role='button' の div で帯全体を包むと、中のボタンを
          押すたび stopPropagation で握り潰す必要があり、取りこぼすと閉じると同時に畳まれる）
        */}
        <button
          type='button'
          aria-expanded
          title='クリックで最小化'
          onClick={() => setMinimized(true)}
          className='-mx-1 min-w-0 flex-1 rounded-md px-1 py-1 text-left text-sm font-semibold text-foreground transition-colors outline-none hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50'
        >
          ダッシュボードを編集
        </button>
        {/*
          SP は下から出る全幅のシートなので、畳んでもキャンバスの見える面積はほとんど増えない。
          最小化に意味があるのは横に並ぶ PC 幅だけなので、そこでしか出さない。
          帯を押せるようになっても**このボタンは残す** — 帯が押せることは見た目に出ないので、
          «» のアイコンが「畳める」ことを知らせる唯一の手掛かりになる
        */}
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='最小化'
          className='hidden sm:inline-flex'
          onClick={() => setMinimized(true)}
        >
          <ChevronsRight className='h-4 w-4' />
        </Button>
        <Button type='button' variant='ghost' size='icon' aria-label='閉じる' onClick={onClose}>
          <X className='h-4 w-4' />
        </Button>
      </div>

      {/* スクロールするのは TabsContent の中だけ。本体ごと流すとタブバーが消えて戻れなくなる */}
      <div className='flex h-[60vh] min-h-0 flex-col overflow-hidden pb-2 sm:h-auto sm:flex-1'>
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as EditorTab)}
          className='flex min-h-0 flex-1 flex-col'
        >
          {/* 4つ並ぶので既定の px-2 のままだと sm 幅（384px）で「キャンバス」が窮屈になる */}
          <TabsList className='mx-4 w-auto shrink-0'>
            <TabsTrigger value='add' className='flex-1 px-1'>
              追加
            </TabsTrigger>
            <TabsTrigger value='select' className='flex-1 px-1'>
              選択中
            </TabsTrigger>
            <TabsTrigger value='layers' className='flex-1 px-1'>
              レイヤー
            </TabsTrigger>
            <TabsTrigger value='canvas' className='flex-1 px-1'>
              キャンバス
            </TabsTrigger>
          </TabsList>

          <TabsContent value='add' className={CONTENT_CLASS}>
            <AddPanel
              onAddWidget={handleAddWidget}
              onAddGroup={handleAddGroup}
              targetGroupTitle={targetGroup?.title ?? null}
              hasTargetGroup={Boolean(targetGroup)}
            />
          </TabsContent>
          <TabsContent value='select' className={CONTENT_CLASS}>
            <SelectionPanel
              body={dashboard.body}
              cols={dashboard.cols}
              selectedId={selectedId}
              onBodyChange={applyBody}
              onSelect={onSelect}
            />
          </TabsContent>
          <TabsContent value='layers' className={CONTENT_CLASS}>
            <LayerPanel
              body={dashboard.body}
              allowOverlap={dashboard.allowOverlap}
              selectedId={selectedId}
              onSelect={onSelect}
              onBodyChange={applyBody}
              onGoToCanvas={handleGoToCanvas}
            />
          </TabsContent>
          <TabsContent value='canvas' className={CONTENT_CLASS}>
            <CanvasPanel dashboard={dashboard} onChange={onChange} />
          </TabsContent>
        </Tabs>
      </div>
    </div>,
    document.body
  );
}

/**
 * 最小化中に右端へ残す掴みしろ。編集中であることを示しつつ、キャンバスをほぼ全面見せる。
 * 閉じる操作はここからは出さない（戻してから ✕ / Esc）。細さを優先し、
 * 「閉じたつもりが最小化だった」と誤解させないよう文字を添える。
 */
function MinimizedTab({ onExpand }: { onExpand: () => void }) {
  return (
    <button
      type='button'
      aria-label='編集パネルを開く'
      onClick={onExpand}
      className='fixed top-24 right-0 z-40 flex flex-col items-center gap-2 rounded-l-xl border border-r-0 border-border bg-card px-2 py-4 text-muted-foreground shadow-lg transition-colors hover:bg-muted/60 hover:text-foreground'
    >
      <Settings2 className='h-4 w-4' />
      <span className='text-xs [writing-mode:vertical-rl]'>編集</span>
    </button>
  );
}
