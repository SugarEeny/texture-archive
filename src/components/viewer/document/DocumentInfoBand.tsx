import { INFO_BAND_HEIGHT } from '../../../hooks/viewer/document/useDocumentInfoBands';

interface Props {
  side: 'top' | 'bottom';
  left: string;
  center: string;
  right: string;
}

/**
 * 本文の上（または下）に常時表示する情報帯。バーと違い読書中も出したままにする。
 *
 * 本文コンテナの「外側」に置く（コンテナは DocumentViewerBody 側でこの帯の高さ + 余白ぶん
 * inset されている）。画面端との余白は縦横とも INFO_BAND_EDGE_GAP で揃える（内側 padding では
 * なく位置そのものをずらす）。文字色はルートのテーマ色を currentColor で継承し opacity で控えめに。
 * pointer-events-none: 帯の上をタップしても本文のページ送り判定に干渉させない。
 */
export function DocumentInfoBand({ side, left, center, right }: Props) {
  const sideCls =
    side === 'top'
      ? 'top-[calc(var(--viewer-safe-top)+12px)]'
      : 'bottom-[calc(var(--viewer-safe-bottom)+12px)]';
  return (
    <div
      data-testid={`document-info-${side}`}
      // grid-cols-[1fr_auto_1fr]: 中央枠を画面中央に固定しつつ、長い章タイトルには必要な幅を与える
      // （grid-cols-3 だと中央が常に 1/3 幅で早々に truncate する）
      className={`pointer-events-none absolute right-[calc(var(--viewer-safe-right)+12px)] left-[calc(var(--viewer-safe-left)+12px)] ${sideCls} grid select-none grid-cols-[1fr_auto_1fr] items-center gap-4 text-xs opacity-45 tabular-nums`}
      style={{ height: INFO_BAND_HEIGHT }}
    >
      {left !== '' && <span className='min-w-0 truncate justify-self-start'>{left}</span>}
      {center !== '' && (
        <span className='col-start-2 min-w-0 truncate justify-self-center text-center'>
          {center}
        </span>
      )}
      {right !== '' && (
        <span className='col-start-3 min-w-0 truncate justify-self-end text-right'>{right}</span>
      )}
    </div>
  );
}
