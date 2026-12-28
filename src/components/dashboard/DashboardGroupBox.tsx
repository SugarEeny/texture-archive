import { useCallback, useRef } from 'react';
import GridLayout, { getCompactor } from 'react-grid-layout';
import type { DashboardGroup, GridRect } from '../../types/dashboard';
import { useContainerSize } from '../../hooks/viewer/useContainerSize';
import {
  GROUP_MARGIN,
  GROUP_PADDING,
  resolveGroupMetrics,
  toRglLayout,
  fromRglLayout,
  type RglItem
} from '../../utils/dashboardLayout';
import { WidgetFrame } from './WidgetFrame';
import { WidgetRenderer } from './WidgetRenderer';
import { GridGuides } from './GridGuides';

/**
 * グループの中身＝内側グリッド。外側（キャンバス）のグリッドアイテムの中で動く。
 *
 * セルを正方（rowHeight = colWidth）にしているのが肝で、これによりグループをリサイズすると
 * 中のウィジェットが縦横とも等比でスケールする。行高を固定にすると横だけ伸びて崩れる。
 *
 * **どちらが動くかの分岐**: 箱はどこを掴んでもドラッグできる（handle 指定なし）ので、
 * 入れ子の内側と外側が同じ mousedown を奪い合う。分けているのは下の目印1つだけで、
 * ウィジェットのグリッドアイテムにだけ `data-dashboard-widget` を付け、それを外側の
 * `dragConfig.cancel` に渡す。react-draggable は mousedown の発生元からグリッドアイテムまで
 * 遡って cancel セレクタに一致するかを見る（matchesSelectorAndParentsTo）ので、
 * ウィジェット上の操作だけが外側で握り潰され、グループの余白と見出しは外側に届く。
 */
interface DashboardGroupBoxProps {
  group: DashboardGroup;
  isEditing: boolean;
  selectedId: string | null;
  /**
   * このグループが編集の焦点か（自身の選択、または中のウィジェットの選択）。
   * キャンバスが前面へ持ち上げる判定と同じものなので、自前で計算せず受け取る
   * （同じ規則を2箇所に書くと片方だけ直して食い違う）。
   */
  isActive: boolean;
  onGroupChange: (group: DashboardGroup) => void;
  /** キャンバスから伝わる重なりの可否。内側グリッドにも同じ設定を効かせる */
  allowOverlap: boolean;
}

/**
 * ウィジェットのグリッドアイテムに付く目印のセレクタ。外側キャンバスが `dragConfig.cancel` に使う。
 * クラス名だと Tailwind のユーティリティと混ざって意図せず消え得るので data 属性で持つ。
 */
export const DASHBOARD_WIDGET_SELECTOR = '[data-dashboard-widget]';

/**
 * 「掴みをグループへ通す」ウィジェットの目印。**内側**グリッドの `dragConfig.cancel` に使う。
 *
 * 「テキスト」「作品リスト」の追加で作られる単体グループは中身が箱をちょうど埋める
 * （dashboardFactory が innerRows をウィジェットの高さに合わせる）。この形は内側で動く余地が
 * 無いため、そのまま掴ませると**どこを掴んでも何も起きない箱**になる — 実際に外側 8px の
 * 余白しか掴めなくなることを実機で確認した。動かせないウィジェットは掴みをグループへ譲る。
 */
export const DASHBOARD_PASSTHROUGH_SELECTOR = '[data-dashboard-passthrough]';

const RESIZE_HANDLES = ['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne'] as const;

// 圧縮なし。「置いた場所に留まる」のが飾り棚としての期待値で、縦圧縮が効くと
// ウィジェットを消したときに残りが勝手に上へ詰まってしまう。
// 重なりの可否だけ2種類をモジュールレベルで用意する（毎レンダー生成は RGL に別物と見える）
const COMPACTOR_FIXED = getCompactor(null, false, true);
const COMPACTOR_OVERLAP = getCompactor(null, true, false);

export function DashboardGroupBox({
  group,
  isEditing,
  selectedId,
  isActive,
  onGroupChange,
  allowOverlap
}: DashboardGroupBoxProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const { w, h } = useContainerSize(bodyRef);
  const metrics = resolveGroupMetrics({
    groupWidth: w,
    groupHeight: h,
    innerCols: group.innerCols,
    innerRows: group.innerRows,
    margin: GROUP_MARGIN,
    containerPadding: GROUP_PADDING
  });

  const handleLayoutChange = useCallback(
    (layout: readonly RglItem[]) => {
      const rects = fromRglLayout(layout);
      let changed = false;
      const widgets = group.widgets.map((widget) => {
        const next = rects.get(widget.id);
        if (!next || isSameRect(widget.layout, next)) return widget;
        changed = true;
        return { ...widget, layout: next };
      });
      if (!changed) return;
      onGroupChange({ ...group, widgets });
    },
    [group, onGroupChange]
  );

  return (
    <WidgetFrame
      box={group.style}
      title={group.title}
      kind='group'
      isEditing={isEditing}
      isSelected={selectedId === group.id}
    >
      <div ref={bodyRef} data-dashboard-inner className='relative h-full w-full'>
        {/* 内側の格子は「このグループを触っている間」だけ出す。全グループに常時敷くと
            キャンバスの格子と二重になって画面が線だらけになる */}
        {isEditing && isActive && w > 0 && (
          <GridGuides
            width={w}
            cols={group.innerCols}
            rowHeight={metrics.rowHeight}
            rows={group.innerRows}
            margin={GROUP_MARGIN}
            containerPadding={GROUP_PADDING}
          />
        )}
        {w > 0 && (
          <GridLayout
            width={w}
            layout={toRglLayout(group.widgets)}
            gridConfig={{
              cols: group.innerCols,
              rowHeight: metrics.rowHeight,
              margin: [GROUP_MARGIN, GROUP_MARGIN],
              containerPadding: [GROUP_PADDING, GROUP_PADDING],
              // 箱を埋めきる行数までしか置けない。はみ出させないことがこの設計の要
              maxRows: group.innerRows
            }}
            // handle を指定しない＝ウィジェットのどこを掴んでもドラッグできる。
            // ただし動かす余地の無い単体ウィジェットだけは掴みをグループへ通す
            dragConfig={{ enabled: isEditing, cancel: DASHBOARD_PASSTHROUGH_SELECTOR }}
            resizeConfig={{ enabled: isEditing, handles: RESIZE_HANDLES }}
            compactor={allowOverlap ? COMPACTOR_OVERLAP : COMPACTOR_FIXED}
            onLayoutChange={handleLayoutChange}
          >
            {group.widgets.map((widget) => (
              <div
                key={widget.id}
                data-dashboard-widget=''
                data-dashboard-node-id={widget.id}
                {...(fillsGroup(group, widget) ? { 'data-dashboard-passthrough': '' } : {})}
              >
                <WidgetFrame
                  box={widget.style}
                  isEditing={isEditing}
                  isSelected={selectedId === widget.id}
                >
                  <WidgetRenderer widget={widget} isEditing={isEditing} />
                </WidgetFrame>
              </div>
            ))}
          </GridLayout>
        )}
      </div>
    </WidgetFrame>
  );
}

function isSameRect(a: GridRect, b: GridRect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * 内側グリッドを埋めきる唯一のウィジェットか＝**動かす余地が無い**か。
 * 兄弟がいる場合は除く（重ねてある下のウィジェットを掴む手段まで塞いでしまうため）。
 */
function fillsGroup(group: DashboardGroup, widget: DashboardGroup['widgets'][number]): boolean {
  if (group.widgets.length !== 1) return false;
  const { x, y, w, h } = widget.layout;
  return x === 0 && y === 0 && w >= group.innerCols && h >= group.innerRows;
}
