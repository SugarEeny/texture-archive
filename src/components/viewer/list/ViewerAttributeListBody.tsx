/**
 * 責務: ギャラリー「属性」タブの中身。選択バー + 属性グリッド + 一括ツールバーを束ね、
 *       選択（usePageSelection）と一括適用（usePageAttributeBulkApply）の 2 フックを持つ
 * 利用元: ViewerBodyModals
 * 依存: usePageSelection / usePageAttributeBulkApply（buildBulkInput / CLEAR_TYPE_AND_SPREAD_INPUT）/
 *       buildPageAttributeBadges / ViewerAttributeSelectionBar / ViewerAttributeGrid /
 *       ViewerAttributeBulkToolbar / useCoarsePointer（「なぞって選択」トグルの出し分け）
 * 注意: 選択・種別と単独表示の選択肢・進捗・なぞって選択モードはこのコンポーネントの state で、
 *       タブ切替やギャラリーを閉じると unmount で消える（ViewerListModal はアクティブタブの
 *       content だけ描く）。バッジは DB 行と cbz の ComicInfo を別々に受けて組む
 *       （mergePageAttributes の結果からは由来が復元できないため）。初期スクロール位置だけ現在
 *       ページに合わせ、現在ページの強調は出さない（選択の枠と競合する）。SP かどうかの判断は
 *       祖先のビューポートでなくこのルートの幅（モーダル自身の幅）で行う（`@container`。子は
 *       `@max-3xl:` で参照する）。`container-type: inline-size` は縦方向に効かないため、
 *       `h-full` と VirtuosoGrid の `height:100%` は不変。
 *       一括適用（適用 / 消す / 再試行）が全ページ成功したら、**適用したページだけ**を選択から
 *       外す（適用中に足した選択は守る）。一部失敗なら選択はそのまま残す（種別を変えて全体に
 *       やり直せるように。再試行の導線は進捗側にある）。再試行で残りが成功したときは、元の
 *       適用ページ全体を外す（ref に控える）。`skipped`（実行中の再入）では触らない。
 *       「なぞって選択」トグルはタッチ端末（`pointer: coarse`）だけ出す（`useCoarsePointer`）。
 *       モード中はグリッドに `touch-action: none` が付き、内側スクローラの指スクロールも止まる。
 */
import { useMemo, useRef, useState } from 'react';
import { usePageSelection } from '../../../hooks/viewer/usePageSelection';
import { useCoarsePointer } from '../../../hooks/useCoarsePointer';
import {
  usePageAttributeBulkApply,
  buildBulkInput,
  CLEAR_TYPE_AND_SPREAD_INPUT,
  type BulkApplyOutcome,
  type BulkTypeChoice,
  type BulkSpreadChoice
} from '../../../hooks/viewer/usePageAttributeBulkApply';
import { buildPageAttributeBadges } from '../../../utils/pageAttributeBadges';
import { ViewerAttributeSelectionBar } from './ViewerAttributeSelectionBar';
import { ViewerAttributeGrid } from './ViewerAttributeGrid';
import { ViewerAttributeBulkToolbar } from './ViewerAttributeBulkToolbar';
import type { usePageAttributes } from '../../../hooks/viewer/usePageAttributes';
import type { ComicInfo } from '../../../types/comicInfo';
import type { PageAttributeInput } from '../../../types/pageAttribute';

interface Props {
  contentId: number;
  totalPages: number;
  /** 初期スクロール位置（現在ページ） */
  currentPage: number;
  comicInfo: ComicInfo | null;
  pageAttrs: Pick<ReturnType<typeof usePageAttributes>, 'list' | 'save'>;
}

export function ViewerAttributeListBody({
  contentId,
  totalPages,
  currentPage,
  comicInfo,
  pageAttrs
}: Props) {
  const selection = usePageSelection(totalPages);
  const bulk = usePageAttributeBulkApply(pageAttrs.save);
  const [typeChoice, setTypeChoice] = useState<BulkTypeChoice>('keep');
  const [spreadChoice, setSpreadChoice] = useState<BulkSpreadChoice>('keep');
  const [sweepMode, setSweepMode] = useState(false);
  const coarsePointer = useCoarsePointer();

  const badges = useMemo(
    () => buildPageAttributeBadges(comicInfo, pageAttrs.list),
    [comicInfo, pageAttrs.list]
  );
  const selectedPages = useMemo(
    () => [...selection.selected].sort((a, b) => a - b),
    [selection.selected]
  );

  /** 直近の一括適用の対象ページ。再試行で残りが成功したときに外す範囲 */
  const appliedPagesRef = useRef<readonly number[]>([]);
  const releaseIfAllDone = (outcome: BulkApplyOutcome) => {
    if (outcome.status !== 'done' || outcome.failedPages.length > 0) return;
    selection.setMany(appliedPagesRef.current, false);
  };
  const applyThenRelease = async (pages: readonly number[], input: PageAttributeInput) => {
    appliedPagesRef.current = pages;
    releaseIfAllDone(await bulk.apply(pages, input));
  };

  const handleApply = () => {
    const input = buildBulkInput(typeChoice, spreadChoice);
    if (!input) return;
    void applyThenRelease(selectedPages, input);
  };
  const handleClear = () => {
    void applyThenRelease(selectedPages, CLEAR_TYPE_AND_SPREAD_INPUT);
  };
  const handleRetry = () => {
    void bulk.retry().then(releaseIfAllDone);
  };

  return (
    <div data-testid='attribute-list-body' className='@container flex h-full flex-col'>
      <ViewerAttributeSelectionBar
        count={selection.count}
        totalPages={totalPages}
        onSelectAll={selection.selectAll}
        onClear={selection.clear}
        onSelectRange={selection.selectRange}
        showSweepToggle={coarsePointer}
        sweepMode={sweepMode}
        onSweepModeChange={setSweepMode}
      />
      <div className='min-h-0 flex-1'>
        <ViewerAttributeGrid
          contentId={contentId}
          totalPages={totalPages}
          initialPage={currentPage}
          selected={selection.selected}
          badges={badges}
          onToggle={selection.toggle}
          onSweep={selection.setMany}
          touchSweep={sweepMode}
        />
      </div>
      <ViewerAttributeBulkToolbar
        count={selection.count}
        typeChoice={typeChoice}
        onTypeChange={setTypeChoice}
        spreadChoice={spreadChoice}
        onSpreadChange={setSpreadChoice}
        onApply={handleApply}
        onClear={handleClear}
        progress={bulk.progress}
        onRetry={handleRetry}
      />
    </div>
  );
}
