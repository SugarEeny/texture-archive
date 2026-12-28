/**
 * 拡大波形の上の 2 段のルーラー。上段 = A/B のチップ段、下段 = 時間目盛り段。
 * 表示範囲の外の端はここでは描かない（画面外の端チップは別部品）。
 */
import { formatPreciseTime } from '@/utils/loopDraft';
import { rulerTicks } from '@/utils/waveformRuler';
import { edgeChipSide, timeToX, type WaveformView } from '@/utils/waveformView';

/** 目盛りラベルどうしの最小間隔（px） */
const MIN_LABEL_PX = 64;

interface Props {
  view: WaveformView;
  widthPx: number;
  range: { a: number; b: number } | null;
  /** 画面外の端のチップを押したとき、その時刻を表示の中央へ寄せる */
  onCenterOn?: (t: number) => void;
}

const CHIP =
  'absolute top-0.5 whitespace-nowrap rounded-sm bg-primary-soft px-1.5 text-xs text-primary';

const EDGE_CHIP =
  'whitespace-nowrap rounded-sm bg-muted px-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground';

/** 画面外の端を示すチップ。押すとその端を表示の中央へ */
function EdgeChip({
  label,
  t,
  onCenterOn
}: {
  label: string;
  t: number;
  onCenterOn?: (t: number) => void;
}) {
  return (
    <button type='button' className={EDGE_CHIP} onClick={() => onCenterOn?.(t)}>
      {label}
    </button>
  );
}

export function WaveformRuler({ view, widthPx, range, onCenterOn }: Props) {
  const ticks = widthPx > 0 ? rulerTicks(view, widthPx, MIN_LABEL_PX) : [];
  const aVisible = !!range && edgeChipSide(range.a, view) === 'visible';
  const bVisible = !!range && edgeChipSide(range.b, view) === 'visible';
  const edges = range
    ? [
        { key: 'a', t: range.a, text: `A ${formatPreciseTime(range.a)}` },
        { key: 'b', t: range.b, text: `B ${formatPreciseTime(range.b)}` }
      ]
    : [];
  const offLeft = edges.filter((e) => edgeChipSide(e.t, view) === 'left');
  const offRight = edges.filter((e) => edgeChipSide(e.t, view) === 'right');
  return (
    <div className='select-none' data-testid='waveform-ruler'>
      {/* 両段とも overflow-hidden: 右端の目盛りのラベル（線の右に置く）や端寄りのチップが欄の外へ出ると、
          ドラッグで出入りするたびにモーダルの横スクロールバーが出入りして高さが揺れる */}
      <div className='relative h-6 overflow-hidden' data-testid='waveform-ruler-chips'>
        {range && aVisible && (
          <span className={CHIP} style={{ left: timeToX(range.a, view, widthPx) }}>
            A {formatPreciseTime(range.a)}
          </span>
        )}
        {range && bVisible && (
          <span className={CHIP} style={{ right: widthPx - timeToX(range.b, view, widthPx) }}>
            B {formatPreciseTime(range.b)}
          </span>
        )}
        <div className='absolute inset-y-0 left-0 flex items-center gap-1'>
          {offLeft.map((e) => (
            <EdgeChip key={e.key} label={`◂ ${e.text}`} t={e.t} onCenterOn={onCenterOn} />
          ))}
        </div>
        <div className='absolute inset-y-0 right-0 flex items-center gap-1'>
          {offRight.map((e) => (
            <EdgeChip key={e.key} label={`${e.text} ▸`} t={e.t} onCenterOn={onCenterOn} />
          ))}
        </div>
      </div>
      <div
        className='relative h-5 overflow-hidden border-b border-border'
        data-testid='waveform-ruler-ticks'
      >
        {ticks.map((tk) => (
          <span
            key={tk.t}
            className='absolute bottom-0 border-l border-border pl-1 text-xs leading-4 text-muted-foreground'
            style={{ left: timeToX(tk.t, view, widthPx) }}
          >
            {tk.label}
          </span>
        ))}
      </div>
    </div>
  );
}
