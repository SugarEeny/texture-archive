/**
 * 責務: ダッシュボード body（グループ / ウィジェットの木）の生成・編集を行う純粋関数群
 * 利用元: 編集ドロワー（AddPanel / SelectionPanel）
 * 依存: dashboardLayout（findFreeSlot / groupContentRows）/ types/dashboard の既定値
 * 注意: React にも DOM にも依存しない。**すべて引数を破壊せず新しい body を返す**
 *       （編集は useDashboardEditor が丸ごと差し替えて保存するので、部分変更を持ち込むと
 *        保存対象と画面がずれる）。生成物は必ず server の dashboardBodySchema を通る形にすること。
 *       既定値は zod と二重管理になるため dashboardFactory.test.ts が一致を機械強制する。
 */
import { DEFAULT_BOX_STYLE } from '../types/dashboard';
import { findFreeSlot, groupContentRows } from './dashboardLayout';
import { safeRandomUUID } from './uuid';
import type {
  BoxStyle,
  DashboardBody,
  DashboardGroup,
  DashboardWidget,
  DashboardWidgetType,
  GridRect
} from '../types/dashboard';

/** グループ内グリッドの既定分解能（dashboardGroupSchema の既定値と揃える） */
const DEFAULT_INNER_COLS = 12;
const DEFAULT_INNER_ROWS = 6;
/** 既定サイズの基準となるキャンバス列数。実際の cols にはこの比率で拡縮する */
const BASE_COLS = 24;
/** 「グループを追加」で置く箱の大きさ（cols=24 基準） */
const GROUP_DEFAULT_SIZE = { w: 12, h: 8 };

interface WidgetPreset {
  /** グループ内グリッド（innerCols=12 基準）での既定サイズ */
  size: { w: number; h: number };
  /** 単体グループで包むときの、キャンバス上（cols=24 基準）の既定サイズ */
  groupSize: { w: number; h: number };
}

/**
 * 種別ごとの既定サイズ。リストは横いっぱい・単体作品は正方に近く・テキストは1〜2行、と
 * 「置いた直後にそれらしく見える」形を初期値にする（毎回リサイズさせない）。
 */
const WIDGET_PRESET: Record<DashboardWidgetType, WidgetPreset> = {
  'content-list': { size: { w: 12, h: 6 }, groupSize: { w: 12, h: 8 } },
  'content-single': { size: { w: 6, h: 6 }, groupSize: { w: 6, h: 8 } },
  text: { size: { w: 12, h: 2 }, groupSize: { w: 12, h: 2 } },
  link: { size: { w: 6, h: 4 }, groupSize: { w: 6, h: 4 } }
};

/** LAN の HTTP では crypto.randomUUID が無いので、代わりを持つ safeRandomUUID を使う */
function newId(): string {
  return safeRandomUUID();
}

/** cols=24 基準の幅を実際の列数へ拡縮する。分解能が変わっても見た目の比率を保つため */
function scaleWidth(w: number, cols: number): number {
  return Math.max(1, Math.min(cols, Math.round((w * cols) / BASE_COLS)));
}

/** グループ / ウィジェット固有の既定値。**zod スキーマの既定値と一致させること** */
function createWidget(type: DashboardWidgetType, layout: GridRect): DashboardWidget {
  const base = { id: newId(), layout, style: DEFAULT_BOX_STYLE };
  switch (type) {
    case 'content-list':
      return {
        ...base,
        type,
        query: '',
        limit: 12,
        display: 'tile',
        showTitle: true,
        showBadge: true
      };
    case 'content-single':
      return {
        ...base,
        type,
        mode: 'fixed',
        contentId: null,
        query: '',
        limit: 20,
        order: 'sequential',
        intervalSec: 10,
        transition: 'fade',
        fit: 'cover',
        showTitle: false
      };
    case 'text':
      return { ...base, type, text: '', size: 'md', align: 'left', weight: 'normal' };
    case 'link':
      return { ...base, type, items: [] };
  }
}

function createGroup(
  layout: GridRect,
  title?: string,
  innerRows = DEFAULT_INNER_ROWS
): DashboardGroup {
  return {
    id: newId(),
    layout,
    // 空文字は「見出し無し」。undefined のキーを積むと JSON に出ないので条件で足す
    ...(title ? { title } : {}),
    innerCols: DEFAULT_INNER_COLS,
    // 内側の行高はグループの高さ ÷ innerRows で逆算されるため、
    // 中身の高さと分解能が噛み合っていないと箱からはみ出して切れる
    innerRows,
    style: DEFAULT_BOX_STYLE,
    widgets: []
  };
}

/** グループを置ける空きを外側グリッドから探す */
function freeGroupSlot(
  body: DashboardBody,
  size: { w: number; h: number },
  cols: number
): GridRect {
  return findFreeSlot(
    body.groups.map((g) => g.layout),
    { w: scaleWidth(size.w, cols), h: size.h },
    cols
  );
}

export function addGroup(body: DashboardBody, cols: number, title?: string): DashboardBody {
  const layout = freeGroupSlot(body, GROUP_DEFAULT_SIZE, cols);
  return { ...body, groups: [...body.groups, createGroup(layout, title)] };
}

/**
 * ウィジェットを1つ足す。groupId が null（または見つからない）ときは
 * ウィジェット1個分の透明な単体グループを作ってそこへ入れる。
 * ウィジェットは必ずグループ配下という設計なので、裸で置く道は用意しない。
 */
export function addWidget(
  body: DashboardBody,
  type: DashboardWidgetType,
  groupId: string | null,
  cols: number
): DashboardBody {
  const preset = WIDGET_PRESET[type];
  const target = groupId ? body.groups.find((g) => g.id === groupId) : undefined;

  if (!target) {
    // 単体グループの内側行数はウィジェットの高さそのもの = 中身が箱をちょうど埋める
    const group = createGroup(
      freeGroupSlot(body, preset.groupSize, cols),
      undefined,
      preset.size.h
    );
    const layout = findFreeSlot([], preset.size, group.innerCols);
    return {
      ...body,
      groups: [...body.groups, { ...group, widgets: [createWidget(type, layout)] }]
    };
  }

  const layout = findFreeSlot(
    target.widgets.map((w) => w.layout),
    // 内側行数より高いと箱からはみ出して切れるので、置く前に収める
    { w: preset.size.w, h: Math.min(preset.size.h, target.innerRows) },
    target.innerCols
  );
  return replaceGroup(body, target.id, (g) => ({
    ...g,
    widgets: [...g.widgets, createWidget(type, layout)]
  }));
}

/** グループ / ウィジェットを ID で削除する。グループを消すと中身も一緒に消える */
export function removeNode(body: DashboardBody, id: string): DashboardBody {
  if (body.groups.some((g) => g.id === id)) {
    return { ...body, groups: body.groups.filter((g) => g.id !== id) };
  }
  const groups = body.groups
    .map((g) =>
      g.widgets.some((w) => w.id === id)
        ? { ...g, widgets: g.widgets.filter((w) => w.id !== id) }
        : g
    )
    // ウィジェットを追加すると見出し無しの単体グループが自動で作られるので、その最後の
    // ウィジェットを消したら箱ごと畳む。残すと「何も見えないのに場所を取る空グループ」が
    // キャンバスに溜まり、掴めるのは小さなドラッグつまみだけという状態になる（実機で発覚）。
    // 見出しを付けたグループは意図して作られた入れ物なので、空でも残す
    .filter((g) => g.widgets.length > 0 || !!g.title);
  return { ...body, groups };
}

/** グループ / ウィジェットを複製して隣の空きに置く。ID は全て新採番する（重複は保存できない） */
export function duplicateNode(body: DashboardBody, id: string, cols: number): DashboardBody {
  const found = findNode(body, id);
  if (!found) return body;

  if (found.kind === 'group') {
    // 複製元のサイズは既にキャンバスの列数で表現されているので、既定サイズのような拡縮は掛けない
    const layout = findFreeSlot(
      body.groups.map((g) => g.layout),
      found.group.layout,
      cols
    );
    const copy: DashboardGroup = {
      ...found.group,
      id: newId(),
      layout,
      widgets: found.group.widgets.map((w) => ({ ...w, id: newId() }))
    };
    return { ...body, groups: [...body.groups, copy] };
  }

  const { group, widget } = found;
  const layout = findFreeSlot(
    group.widgets.map((w) => w.layout),
    widget.layout,
    group.innerCols
  );
  return replaceGroup(body, group.id, (g) => ({
    ...g,
    widgets: [...g.widgets, { ...widget, id: newId(), layout }]
  }));
}

/** 重なり順の動かし方。前面 = 配列の後ろ（DOM の後ろほど手前に描かれる） */
export type ReorderMove = 'front' | 'forward' | 'backward' | 'back';

/** 端に達していれば null（= 何も変わらない）を返す */
function movedArray<T>(items: readonly T[], index: number, move: ReorderMove): T[] | null {
  const last = items.length - 1;
  const to =
    move === 'front' ? last : move === 'back' ? 0 : move === 'forward' ? index + 1 : index - 1;
  if (to === index || to < 0 || to > last) return null;
  const next = [...items];
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}

/**
 * 重なり順を変える。グループはキャンバス内、ウィジェットは所属グループ内で動く。
 *
 * **z-index は持たせない**。グリッドアイテムは絶対配置で z-index を持たないため、
 * 描画順 = children の配列順（react-grid-layout は React.Children.map で子をそのまま並べる）が
 * そのまま重なり順になる。配列を並べ替えるだけで済むので、保存形式を増やさない。
 */
export function reorderNode(body: DashboardBody, id: string, move: ReorderMove): DashboardBody {
  const found = findNode(body, id);
  if (!found) return body;

  if (found.kind === 'group') {
    const groups = movedArray(body.groups, body.groups.indexOf(found.group), move);
    return groups ? { ...body, groups } : body;
  }
  const { group, widget } = found;
  const widgets = movedArray(group.widgets, group.widgets.indexOf(widget), move);
  return widgets ? replaceGroup(body, group.id, (g) => ({ ...g, widgets })) : body;
}

/**
 * 重なり順の現在位置。index は 0 が最背面で、total-1 が最前面。
 * 端のボタンを無効化したり「3 個中 1 番目」と見せたりするために使う。
 */
export function findNodeOrder(
  body: DashboardBody,
  id: string
): { index: number; total: number } | null {
  const found = findNode(body, id);
  if (!found) return null;
  if (found.kind === 'group') {
    return { index: body.groups.indexOf(found.group), total: body.groups.length };
  }
  const { widgets } = found.group;
  return { index: widgets.indexOf(found.widget), total: widgets.length };
}

export type FoundNode =
  | { kind: 'group'; group: DashboardGroup }
  | { kind: 'widget'; group: DashboardGroup; widget: DashboardWidget };

/** ID から対象を引く。編集パネルが「いま何を選んでいるか」を知るために使う */
export function findNode(body: DashboardBody, id: string): FoundNode | null {
  for (const group of body.groups) {
    if (group.id === id) return { kind: 'group', group };
    const widget = group.widgets.find((w) => w.id === id);
    if (widget) return { kind: 'widget', group, widget };
  }
  return null;
}

/**
 * prev には無く next にある最初のノード ID。追加直後にそれを選択させるために使う
 * （追加系は body しか返さないので、呼び出し側が差分から新 ID を知る必要がある）。
 */
export function findNewNodeId(prev: DashboardBody, next: DashboardBody): string | null {
  const known = new Set<string>();
  for (const group of prev.groups) {
    known.add(group.id);
    for (const widget of group.widgets) known.add(widget.id);
  }
  for (const group of next.groups) {
    if (!known.has(group.id)) return group.widgets[0]?.id ?? group.id;
    for (const widget of group.widgets) if (!known.has(widget.id)) return widget.id;
  }
  return null;
}

function replaceGroup(
  body: DashboardBody,
  id: string,
  fn: (group: DashboardGroup) => DashboardGroup
): DashboardBody {
  return { ...body, groups: body.groups.map((g) => (g.id === id ? fn(g) : g)) };
}

function replaceWidget(
  body: DashboardBody,
  id: string,
  fn: (widget: DashboardWidget) => DashboardWidget
): DashboardBody {
  return {
    ...body,
    groups: body.groups.map((g) =>
      g.widgets.some((w) => w.id === id)
        ? { ...g, widgets: g.widgets.map((w) => (w.id === id ? fn(w) : w)) }
        : g
    )
  };
}

/** 選択中ノード（グループ / ウィジェットどちらでも）の BoxStyle を差し替える */
export function updateNodeStyle(body: DashboardBody, id: string, style: BoxStyle): DashboardBody {
  if (body.groups.some((g) => g.id === id)) return replaceGroup(body, id, (g) => ({ ...g, style }));
  return replaceWidget(body, id, (w) => ({ ...w, style }));
}

/** グループのメタ（見出し / 内側グリッドの分解能）を部分更新する */
export function updateGroup(
  body: DashboardBody,
  id: string,
  patch: Partial<Pick<DashboardGroup, 'title' | 'innerCols' | 'innerRows'>>
): DashboardBody {
  return replaceGroup(body, id, (group) => {
    const next: DashboardGroup = { ...group, ...patch };
    // 空文字の見出しは「見出し無し」= キーごと落とす（zod の optional に合わせる）
    if ('title' in patch && !patch.title) delete next.title;
    return next;
  });
}

/**
 * ウィジェット固有の設定を部分更新する。id / type / layout は patch から変えられない
 * （type を変えると別スキーマになり、layout はキャンバス側の操作が正）。
 */
export function updateWidget(
  body: DashboardBody,
  id: string,
  patch: Partial<DashboardWidget>
): DashboardBody {
  return replaceWidget(body, id, (widget) => {
    // 判別ユニオンへの部分更新は型で表せないため、不変キーを後置きしてキャストする
    const next = { ...widget, ...patch, id: widget.id, type: widget.type, layout: widget.layout };
    return next as DashboardWidget;
  });
}

/** グループの高さを中身の行数に合わせる（余った下側の空白を詰めるボタン） */
export function fitGroupHeight(body: DashboardBody, groupId: string): DashboardBody {
  return replaceGroup(body, groupId, (group) => ({
    ...group,
    layout: { ...group.layout, h: groupContentRows(group) }
  }));
}
