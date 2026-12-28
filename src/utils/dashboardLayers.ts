/**
 * 責務: 編集ドロワーのレイヤーパネル（Figma 風のレイヤーツリー）の表示整形と並べ替え
 * 利用元: レイヤーパネル UI / AddPanel / SelectionPanel（種別名・アイコンの共有元）
 * 依存: types/dashboard の型 / dashboardFactory.findNode / lucide-react のアイコン（値として持つ。
 *       UI 側と絵を揃えるためで、`viewIcons.ts` と同じ置き方）。React も DOM も触らない純粋関数
 * 注意: 重なり順は z-index を持たず **body.groups[] / widgets[] の配列順そのもの**（後ろほど手前）。
 *       一覧は「上が最前面」に見せたいので buildLayerTree で**逆順**にする。並べ替えは ID しか
 *       受け取らない（表示 index を渡すと逆順の反転がどちらの座標系の話か分からなくなる）。
 *       dashboardFactory と同じく **引数を破壊せず新しい body を返す**。
 */
import { Image, LayoutList, Link2, Type } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { findNode } from './dashboardFactory';
import type {
  ContentListWidget,
  ContentSingleWidget,
  DashboardBody,
  DashboardGroup,
  DashboardWidget,
  DashboardWidgetType
} from '../types/dashboard';

/**
 * 種別名。SelectionPanel / AddPanel / レイヤーパネルで同じ名前を出すために共有する。
 * `.tsx` に置くと「コンポーネント以外の export」になり react-refresh/only-export-components に
 * 触れるため、置き場所はこの `.ts` 側。
 */
export const WIDGET_TYPE_LABEL: Record<DashboardWidgetType, string> = {
  'content-list': '作品リスト',
  'content-single': '単体作品',
  text: 'テキスト',
  link: 'クイックリンク'
};

/**
 * 種別アイコン。AddPanel とレイヤーパネルで同じ絵を出すために共有する
 * （別々に持つと種別を足したときに片方だけ古い絵になる）。
 */
export const WIDGET_TYPE_ICON: Record<DashboardWidgetType, LucideIcon> = {
  'content-list': LayoutList,
  'content-single': Image,
  text: Type,
  link: Link2
};

/**
 * 一覧（逆順）での端。**表示順を知っているのはここだけ**なので、端の判定もノードへ畳んで渡す
 * （UI 側で行ごとに body を引き直すと O(行数 × ノード数) になり、レイヤータブを開いたまま
 * キャンバスをドラッグすれば body が毎フレーム変わるぶんだけ全行ぶん繰り返される）。
 * 一覧は上が最前面なので先頭が atFront。要素が1つだけなら両端を兼ねる（↑↓ とも動かす先が無い）。
 */
interface LayerEdge {
  atFront: boolean;
  atBack: boolean;
}

const edgeAt = (index: number, total: number): LayerEdge => ({
  atFront: index === 0,
  atBack: index === total - 1
});

export interface LayerWidgetNode extends LayerEdge {
  id: string;
  type: DashboardWidgetType;
  label: string;
  /** 中身の要約。設定が空なら空文字（UI 側は行を細らせずに省略する） */
  summary: string;
}

export interface LayerGroupNode extends LayerEdge {
  id: string;
  label: string;
  /** 見出しを持たない = ウィジェット追加で自動生成された透明グループ */
  isImplicit: boolean;
  widgets: LayerWidgetNode[];
}

/** 本文プレビューの上限。行の高さを一定に保つため、これを超えたら省略記号で打ち切る */
const TEXT_SUMMARY_MAX = 20;

/**
 * 表示形式 / 表示モードの短い名前。ContentListFields / ContentSingleFields の選択肢と同じ語を使う
 * （一覧と設定欄で呼び名が違うと、どの設定を要約しているのか読み手が対応付けられない）。
 * 向こうは説明文付きの選択肢オブジェクトで UI 固有なので、語だけをここに持つ。
 */
const CONTENT_LIST_DISPLAY_LABEL: Record<ContentListWidget['display'], string> = {
  card: 'カード',
  tile: 'タイル',
  row: 'リスト'
};

const CONTENT_SINGLE_MODE_LABEL: Record<ContentSingleWidget['mode'], string> = {
  fixed: '固定',
  slideshow: 'スライドショー'
};

/**
 * 本文を1行のプレビューへ。改行を残すと一覧の行に2行目が食い込んで高さが揃わないため、
 * 空白類はまとめて1つの空白に潰す。
 */
function summarizeText(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  // サロゲートペア（絵文字）を途中で割らないよう、コードポイント単位で数えて切る
  const chars = [...oneLine];
  return chars.length > TEXT_SUMMARY_MAX
    ? `${chars.slice(0, TEXT_SUMMARY_MAX).join('')}…`
    : oneLine;
}

/**
 * 中身の要約。**追加の API 通信はしない**ので body だけで書ける情報に限る
 * （単体作品の作品名はここでは出せない。ID から名前を引くのは設定欄側の責務）。
 * 設定が空なら空文字を返し、UI 側は種別名だけの行にする。
 */
export function widgetSummary(widget: DashboardWidget): string {
  switch (widget.type) {
    case 'text':
      return summarizeText(widget.text);
    case 'link': {
      const [first, ...rest] = widget.items;
      if (!first) return '';
      return rest.length > 0 ? `${first.label} 他${rest.length}件` : first.label;
    }
    case 'content-single':
      return CONTENT_SINGLE_MODE_LABEL[widget.mode];
    case 'content-list':
      return CONTENT_LIST_DISPLAY_LABEL[widget.display];
  }
}

function toWidgetNode(widget: DashboardWidget, edge: LayerEdge): LayerWidgetNode {
  return {
    id: widget.id,
    type: widget.type,
    label: WIDGET_TYPE_LABEL[widget.type],
    summary: widgetSummary(widget),
    ...edge
  };
}

function toGroupNode(group: DashboardGroup, edge: LayerEdge): LayerGroupNode {
  // 中身も逆順。グループ側とめくり方が違うと、掴んだ行と動く箱が食い違って見える
  const widgets = [...group.widgets].reverse();
  return {
    id: group.id,
    label: group.title || 'グループ',
    // 空文字の見出しは「見出し無し」（zod では optional なので保存済みデータには両方あり得る）
    isImplicit: !group.title,
    widgets: widgets.map((w, i) => toWidgetNode(w, edgeAt(i, widgets.length))),
    ...edge
  };
}

/**
 * 表示用ツリー。groups も widgets も**逆順**にして「一覧の上 = 最前面」にする。
 * 見出しの無いグループも省略せず1行として出す（畳むとキャンバス上の箱と行数が食い違い、
 * 選択がどこへ行ったか追えなくなる）。
 */
export function buildLayerTree(body: DashboardBody): LayerGroupNode[] {
  const groups = [...body.groups].reverse();
  return groups.map((group, index) => toGroupNode(group, edgeAt(index, groups.length)));
}

/** from の要素を抜いて to の位置へ差し込む（dashboardFactory の movedArray と同じ非破壊 splice） */
function movedTo<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * D&D の結果を body へ反映する。**異なるスコープ間なら body をそのまま返す**（階層越えの拒否）:
 * グループとウィジェット / 別グループのウィジェット同士は、並べ替えではなく「移し替え」という
 * 別の操作になるため、ここでは受け付けない。同一参照を返すので呼び出し側は保存の要否も判る。
 *
 * 逆順表示との対応: 受け取るのは ID だけで表示 index は受け取らない（表示座標を渡すと、どちらの
 * 座標系で反転するのか呼び出し側と食い違う）。配列 index で「active を over の位置へ差し込む」と、
 * 反転しても順序関係は保たれるので、一覧上でも「掴んだ行が離した行の場所に入る」ように見える。
 */
export function moveLayerNode(
  body: DashboardBody,
  activeId: string,
  overId: string
): DashboardBody {
  if (activeId === overId) return body;
  const active = findNode(body, activeId);
  const over = findNode(body, overId);
  if (!active || !over) return body;

  if (active.kind === 'group' && over.kind === 'group') {
    const groups = movedTo(
      body.groups,
      body.groups.indexOf(active.group),
      body.groups.indexOf(over.group)
    );
    return { ...body, groups };
  }
  if (active.kind !== 'widget' || over.kind !== 'widget') return body;
  if (active.group.id !== over.group.id) return body;

  const { group } = active;
  const widgets = movedTo(
    group.widgets,
    group.widgets.indexOf(active.widget),
    group.widgets.indexOf(over.widget)
  );
  return {
    ...body,
    groups: body.groups.map((g) => (g.id === group.id ? { ...g, widgets } : g))
  };
}
