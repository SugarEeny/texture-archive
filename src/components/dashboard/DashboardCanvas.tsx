import {
  useCallback,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent
} from 'react';
import GridLayout, { getCompactor } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import { cn } from '@/lib/utils';
import type {
  DashboardBody,
  DashboardCols,
  DashboardFitMode,
  DashboardGroup,
  GridRect
} from '../../types/dashboard';
import { useContainerSize } from '../../hooks/viewer/useContainerSize';
import {
  CANVAS_MARGIN,
  CANVAS_PADDING,
  isGroupActive,
  resolveCanvasMetrics,
  resolveGuideRows,
  shouldShowCanvasGuides,
  shouldUseNarrowList,
  toRglLayout,
  fromRglLayout,
  type RglItem
} from '../../utils/dashboardLayout';
import {
  DashboardGroupBox,
  DASHBOARD_WIDGET_SELECTOR,
  DASHBOARD_PASSTHROUGH_SELECTOR
} from './DashboardGroupBox';
import { DashboardNarrowList } from './DashboardNarrowList';
import {
  CLICK_DRAG_TOLERANCE_PX,
  CLICK_REPEAT_TOLERANCE_PX,
  isWithin,
  resolveClickSelection
} from '../../utils/dashboardSelection';
import { GridGuides } from './GridGuides';

/**
 * キャンバス＝外側グリッド。アイテムはグループだけで、裸のウィジェットは存在しない。
 *
 * 「グループを動かすと中身も追従する」はグリッドを入れ子にすることで DOM の親子関係に任せている
 * （座標を自前で一括オフセットする実装は、リサイズ時の追従とグループ間移動をすべて手書きになる）。
 * 箱はどこを掴んでも動かせるので、入れ子の内外は `dragConfig.cancel` だけで分ける —
 * ウィジェットのグリッドアイテム（`[data-dashboard-widget]`）を掴んだ操作は外側で握り潰し、
 * グループの余白と見出しだけが外側に届く（→ DashboardGroupBox の説明）。
 *
 * 狭幅ではグリッドをやめて1列に展開し、編集も無効化する（2次元配置はスマホで実用にならない）。
 * ただし fit モードはフォトフレーム用途なので、狭幅でも縮小して1画面に収めたい —
 * その判断は呼び出し側（DashboardPage）が行い、ここには `forceGrid` で伝える。
 */
interface DashboardCanvasProps {
  body: DashboardBody;
  cols: DashboardCols;
  fitMode: DashboardFitMode;
  rowHeight: number;
  rows: number;
  isEditing: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBodyChange: (body: DashboardBody) => void;
  /** 要素どうしの重なりを許すか。既定は不可（外側・内側グリッドの両方に効く） */
  allowOverlap?: boolean;
  /** 狭幅でも1列展開せずグリッドのまま縮小する（fit モード＝フォトフレーム用途） */
  forceGrid?: boolean;
}

const RESIZE_HANDLES = ['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne'] as const;

// 圧縮なし。飾り棚なので「置いた場所に留まる」のが期待値で、縦圧縮が効くと
// 要素を消したときに残りが勝手に上へ詰まってしまう。
// 重なりの可否だけ2種類を**モジュールレベルで用意**する — レンダーのたびに getCompactor で
// 作ると RGL には毎回別物の関数に見え、レイアウト計算が無駄に走る
const COMPACTOR_FIXED = getCompactor(null, false, true);
const COMPACTOR_OVERLAP = getCompactor(null, true, false);

// 掴んだ操作をウィジェットに渡すか、グループに渡すか。ウィジェットのグリッドアイテムなら
// 外側は握り潰す — ただし「動かす余地が無い」印の付いたものだけは外側へ通す
const OUTER_DRAG_CANCEL = `${DASHBOARD_WIDGET_SELECTOR}:not(${DASHBOARD_PASSTHROUGH_SELECTOR})`;

export function DashboardCanvas({
  body,
  cols,
  fitMode,
  rowHeight,
  rows,
  isEditing,
  selectedId,
  onSelect,
  onBodyChange,
  allowOverlap = false,
  forceGrid = false
}: DashboardCanvasProps) {
  const areaRef = useRef<HTMLDivElement | null>(null);
  const { w, h } = useContainerSize(areaRef);

  const metrics = resolveCanvasMetrics({
    fitMode,
    rowHeight,
    rows,
    containerHeight: h,
    margin: CANVAS_MARGIN,
    containerPadding: CANVAS_PADDING
  });

  const handleLayoutChange = useCallback(
    (layout: readonly RglItem[]) => {
      const rects = fromRglLayout(layout);
      let changed = false;
      const groups = body.groups.map((group) => {
        const next = rects.get(group.id);
        if (!next || isSameRect(group.layout, next)) return group;
        changed = true;
        return { ...group, layout: next };
      });
      if (!changed) return;
      onBodyChange({ ...body, groups });
    },
    [body, onBodyChange]
  );

  const handleGroupChange = useCallback(
    (next: DashboardGroup) => {
      onBodyChange({ ...body, groups: body.groups.map((g) => (g.id === next.id ? next : g)) });
    },
    [body, onBodyChange]
  );

  // 押した位置。離した位置と比べてドラッグだったかを見る（ドラッグ直後は巡回させない）
  const pressedAtRef = useRef<{ x: number; y: number } | null>(null);
  // 直前に選択を決めたクリック位置。同じ場所を続けて押したときだけ奥へ送る
  const lastClickRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDownCapture = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    pressedAtRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  /**
   * 選択はキャンバスが**一手に引き受ける**。個々の箱が自分で onSelect すると、上に乗っている
   * ものがクリックを奪って下の箱を永久に選べなくなるため、キャプチャ段階で止めてここで決める。
   */
  const handleClickCapture = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!isEditing) return;
      e.stopPropagation();
      const point = { x: e.clientX, y: e.clientY };
      // 押した位置が取れていないとき（キーボード操作など）はドラッグではない。
      // isWithin は null を「離れている」と返すので、そのまま反転するとドラッグ扱いになってしまう
      const pressedAt = pressedAtRef.current;
      pressedAtRef.current = null;
      const didDrag = pressedAt !== null && !isWithin(pressedAt, point, CLICK_DRAG_TOLERANCE_PX);
      const isSamePoint = isWithin(lastClickRef.current, point, CLICK_REPEAT_TOLERANCE_PX);
      lastClickRef.current = point;
      onSelect(
        resolveClickSelection({
          candidates: collectNodeIdsAtPoint(point.x, point.y),
          selectedId,
          isSamePoint,
          didDrag
        })
      );
    },
    [isEditing, onSelect, selectedId]
  );

  const isNarrow = shouldUseNarrowList(w, forceGrid);

  return (
    <div
      ref={areaRef}
      // fit は「コンテナ高さ ÷ 行数」で行高を出すので高さが確定している必要がある。
      // scroll は中身の高さに任せ、スクロールは他ページと同じく #main-scroll-container に委ねる
      className={cn(
        'relative',
        fitMode === 'fit' ? 'h-full w-full overflow-hidden' : 'w-full',
        // ドラッグ中に見出しや本文が青く反転するのを止める。閲覧中は普通に選択できてよい
        isEditing && 'select-none'
      )}
      onPointerDownCapture={handlePointerDownCapture}
      onClickCapture={handleClickCapture}
      data-testid='dashboard-canvas'
    >
      {isNarrow ? (
        <DashboardNarrowList body={body} />
      ) : (
        // 幅が確定する前に描くと全アイテムが x=0 に重なって一瞬崩れて見える
        w > 0 && (
          <>
            {/* 格子は編集中だけ、しかも何も選んでいないときだけ敷く（選択中はグループ側が出す）。
                閲覧中に罫線が出ていると飾り棚の見た目を壊す */}
            {shouldShowCanvasGuides(isEditing, selectedId) && (
              <GridGuides
                width={w}
                cols={cols}
                rowHeight={metrics.rowHeight}
                rows={resolveGuideRows(body, metrics.maxRows)}
                margin={CANVAS_MARGIN}
                containerPadding={CANVAS_PADDING}
              />
            )}
            <GridLayout
              width={w}
              layout={toRglLayout(body.groups)}
              gridConfig={{
                cols,
                rowHeight: metrics.rowHeight,
                margin: [CANVAS_MARGIN, CANVAS_MARGIN],
                containerPadding: [CANVAS_PADDING, CANVAS_PADDING],
                maxRows: metrics.maxRows
              }}
              dragConfig={{ enabled: isEditing, cancel: OUTER_DRAG_CANCEL }}
              resizeConfig={{ enabled: isEditing, handles: RESIZE_HANDLES }}
              compactor={allowOverlap ? COMPACTOR_OVERLAP : COMPACTOR_FIXED}
              onLayoutChange={handleLayoutChange}
              autoSize={fitMode === 'scroll'}
            >
              {body.groups.map((group) => {
                const isActive = isGroupActive(group, selectedId);
                return (
                  <div key={group.id} data-dashboard-node-id={group.id}>
                    <DashboardGroupBox
                      group={group}
                      isEditing={isEditing}
                      selectedId={selectedId}
                      isActive={isActive}
                      onGroupChange={handleGroupChange}
                      allowOverlap={allowOverlap}
                    />
                  </div>
                );
              })}
            </GridLayout>
          </>
        )
      )}
    </div>
  );
}

/**
 * クリック地点にある選択可能な要素の ID を、**手前から奥の順**で集める。
 * elementsFromPoint は重なった要素を描画順で全部返すので、下に潜った箱も拾える
 * （pointer-events: none の飾り — 罫線や選択枠 — は目印を持たないので自然に除外される）。
 */
function collectNodeIdsAtPoint(x: number, y: number): string[] {
  const ids: string[] = [];
  for (const el of document.elementsFromPoint(x, y)) {
    const id = el instanceof HTMLElement ? el.dataset.dashboardNodeId : undefined;
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function isSameRect(a: GridRect, b: GridRect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}
