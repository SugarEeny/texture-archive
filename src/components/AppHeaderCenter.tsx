import { useState, type MouseEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ContentsPageHeader } from './contents/ContentsPageHeader';
import { MiniPlayer } from './MiniPlayer';
import { ContentsLocationBar } from './HeaderLocation/ContentsLocationBar';
import { HeaderViewToggleButton } from './HeaderLocation/HeaderViewToggleButton';
import { HeaderViewSlide } from './HeaderLocation/HeaderViewSlide';
import { useHeaderViewSlide } from '../hooks/useHeaderViewSlide';
import { useHeaderViewGesture } from '../hooks/useHeaderViewGesture';
import { useContentsHeaderView } from '../hooks/useContentsHeaderView';
import { useContentSelectionCtx } from '../contexts/ContentSelectionContext';
import { useContentsListScope } from '../hooks/useContentsListScope';

interface Props {
  /** 検索欄の代わりにパンくずを出せるか（SP 幅のとき true。PC は検索欄のまま） */
  allowLocation: boolean;
}

/**
 * コンテンツ一覧（/contents・/trash）ページのヘッダー中央スロット。
 * 「検索欄 / パンくず / ミニプレイヤー」のうち 1 つを出し、右端の 1 ボタンで順に回す
 * （押すと出るものがアイコンと名前。PC でもミニが出せるなら右端に置く）。
 * 既定は、音声再生中と「音声のみ」モードならミニプレイヤー、それ以外（動画 PiP 含む）は検索欄。
 * 中央枠は SP の横スワイプ / PC のホイールでも同じ順に回せる（useHeaderViewGesture。左・下 = 次、右・上 = 前）。
 * 選択モード中は SelectionModeBar を優先してボタンを出さない（選んだ表示は残り、解除で戻る）。
 */
export function AppHeaderCenter({ allowLocation }: Props) {
  const { selectionMode, selectedCount, clearSelection, triggerBatch } = useContentSelectionCtx();
  // 一括操作の実体は一覧ページ側が Context へ登録する。ここは種別を投げるだけ
  const scope = useContentsListScope();
  const { view, next, cycle, cyclePrev } = useContentsHeaderView({ allowLocation });
  const [searchParams] = useSearchParams();
  // 中央枠のスワイプ（SP）/ ホイール（PC）でも切り替える。選択モード中と切り替え先が無い時は無効
  const { slideKey, direction, go } = useHeaderViewSlide();
  const goNext = () => go('next', cycle);
  const goPrev = () => go('prev', cyclePrev);
  const [gestureEl, setGestureEl] = useState<HTMLElement | null>(null);
  const { consumeSuppressedClick } = useHeaderViewGesture({
    el: gestureEl,
    enabled: !selectionMode && next !== null,
    onNext: goNext,
    onPrev: goPrev
  });
  const dropSwipeClick = (e: MouseEvent) => {
    if (!consumeSuppressedClick()) return;
    e.stopPropagation();
    e.preventDefault();
  };
  const hasSearchQuery = (searchParams.get('q') ?? '') !== '';

  const searchHeader = (
    <ContentsPageHeader
      scope={scope ?? undefined}
      selectionMode={selectionMode}
      selectedCount={selectedCount}
      clearSelection={clearSelection}
      onBatchComplete={() => {}}
      onBatchResetProgress={() => {}}
      onBatchDelete={() => triggerBatch('delete')}
      onBatchRestore={() => triggerBatch('restore')}
      onBatchPermanentDelete={() => triggerBatch('permanentDelete')}
    />
  );

  if (selectionMode) {
    return <div className='flex w-full min-w-0 items-center gap-1'>{searchHeader}</div>;
  }

  return (
    <div
      ref={setGestureEl}
      onClickCapture={dropSwipeClick}
      className='flex w-full min-w-0 items-center gap-2'
    >
      <HeaderViewSlide slideKey={slideKey} direction={direction} axis={allowLocation ? 'x' : 'y'}>
        {view === 'mini' && (
          <div className='flex justify-center'>
            <MiniPlayer variant='header' />
          </div>
        )}
        {view === 'location' && <ContentsLocationBar />}
        {view === 'search' && searchHeader}
      </HeaderViewSlide>
      <HeaderViewToggleButton
        next={next}
        onToggle={goNext}
        dotted={view !== 'search' && hasSearchQuery}
      />
    </div>
  );
}
