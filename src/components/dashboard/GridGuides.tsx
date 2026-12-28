import { memo, useMemo } from 'react';

/**
 * キャンバス（および編集中のグループ）の格子ガイド。**編集中だけ**背面に敷く。
 *
 * 行数・列数を変えても画面上では「箱が少し伸び縮みした」ようにしか見えず、実際にどんな
 * 分解能になったのか分からない、という指摘への対応。方眼紙のように細い罫線で分割を見せる。
 *
 * 行数の解決をこの中に閉じ込めているのは、呼び出し側（キャンバス / グループ）が持っている
 * のが `maxRows` と実測高さだけで、両方から「何行ぶん描けるか」を出すのはこの部品の責務のため。
 */
export interface GridGuidesProps {
  /** 実測幅(px)。0（未測定）なら何も描かない */
  width: number;
  cols: number;
  rowHeight: number;
  /**
   * 何行ぶん敷くか。**呼び出し側が解決済みの値を渡す**（→ dashboardLayout.resolveGuideRows）。
   * ここで実測高さから逆算していた頃は、計測を取りこぼすと罫線が丸ごと消えていた。
   */
  rows: number;
  margin: number;
  containerPadding: number;
}

/**
 * 1軸ぶんの罫線位置（count+1 本）を RGL の座標系で出す。
 *
 * RGL の `calcGridItemPosition` はアイテムの左端(上端)を
 * `Math.round((cellSize + margin) * index + containerPadding)` で出す。罫線もこの丸めを
 * そのまま通すことで、セル境界と 1px もずれない（自前で floor/ceil すると必ず食い違う）。
 *
 * 隣り合うセルの間には `margin` ぶんの隙間があるため境界は「線」ではなく「帯」になる。
 * ここでは**帯の中央に 1 本だけ**引く。セルの輪郭をなぞる（左端・右端の 2 本を引く）と
 * 8px 間隔の二重線が列数ぶん並んで梯子のように見え、方眼紙にならないため。
 * 中央に引けばアイテムは自分の升目のちょうど中央に収まり、方眼として素直に読める。
 *
 * 両端だけは帯の中央ではなく「置ける領域の縁」（containerPadding / total - containerPadding）に
 * 合わせる。外側には隙間の相手がおらず、中央を取ると罫線が箱の外へはみ出すため。
 */
function buildLinePositions(
  count: number,
  cellSize: number,
  margin: number,
  containerPadding: number,
  total: number
): number[] {
  const pitch = cellSize + margin;
  const positions = [containerPadding];
  for (let index = 1; index < count; index += 1) {
    positions.push(Math.round(pitch * index + containerPadding) - margin / 2);
  }
  positions.push(total - containerPadding);
  return positions;
}

function GridGuidesInner(props: GridGuidesProps) {
  const { width, cols, rowHeight, rows, margin, containerPadding } = props;
  // 外周の高さ。RGL がコンテナ高さを出すのに使う式と同じもの
  const height = containerPadding * 2 + rows * rowHeight + (rows - 1) * margin;

  const xs = useMemo(() => {
    // RGL の calcGridColWidth と同一式。列幅は割り切れないのが普通（例: 111.5）なので丸めない
    const colWidth = (width - margin * (cols - 1) - containerPadding * 2) / cols;
    return buildLinePositions(cols, colWidth, margin, containerPadding, width);
  }, [width, cols, margin, containerPadding]);

  const ys = useMemo(
    () => buildLinePositions(rows, rowHeight, margin, containerPadding, height),
    [rows, rowHeight, margin, containerPadding, height]
  );

  if (width <= 0 || rows <= 0) return null;

  const top = containerPadding;
  const bottom = height - containerPadding;
  const left = containerPadding;
  const right = width - containerPadding;

  return (
    <div
      data-testid='grid-guides'
      aria-hidden
      className='pointer-events-none absolute inset-0 z-0 overflow-hidden'
    >
      {/* stroke は継承する SVG プレゼンテーション属性なので、色は svg 側に 1 回だけ当てる。
          ライトは `--border` で十分だが、ダークの `--border` は白 10% で地に沈んで消えるため
          `--muted-foreground` の低い不透明度に差し替える（`src/index.css` のリサイズハンドルと同じ理由）。
          shapeRendering=crispEdges はアンチエイリアスを切って 1px 罫線をぼやけさせないため */}
      <svg
        data-testid='grid-guides-lines'
        width={width}
        height={height}
        className='absolute top-0 left-0 stroke-border dark:stroke-muted-foreground/30'
        strokeWidth={1}
        shapeRendering='crispEdges'
      >
        {/* key に座標を使わないのは、幅が極端に狭いと丸めで座標が重複して key 衝突を起こすため。
            並び順も本数も cols / rows でしか変わらないのでインデックスで問題ない */}
        {xs.map((x, index) => (
          <line key={`v-${index}`} data-orientation='vertical' x1={x} x2={x} y1={top} y2={bottom} />
        ))}
        {ys.map((y, index) => (
          <line
            key={`h-${index}`}
            data-orientation='horizontal'
            x1={left}
            x2={right}
            y1={y}
            y2={y}
          />
        ))}
      </svg>
      {/* 外周。破線にしているのは、選択中の箱（primary の実線 / 破線）と役割が違うことを一目で分けるため。
          色が `--border` でなく `--muted-foreground` なのは、前者がダークで淡すぎて消えるから
          （`src/index.css` のリサイズハンドルの節と同じ理由。実機で確認済み） */}
      <div
        data-testid='grid-guides-outline'
        className='absolute top-0 left-0 rounded-xl border border-dashed border-muted-foreground/40'
        style={{ width, height }}
      />
    </div>
  );
}

/**
 * props は全てプリミティブなので memo が素直に効く。キャンバスはドラッグのたびに
 * 再レンダーされるが、罫線（`cols + rows + 2` 本）はメトリクスが変わるまで作り直さない。
 */
export const GridGuides = memo(GridGuidesInner);
