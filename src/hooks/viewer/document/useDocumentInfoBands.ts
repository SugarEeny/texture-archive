/**
 * 責務: 本文の上下に常時表示する情報帯（上下 × 左/中央/右の6枠）の中身と高さを組み立てる。
 *       設定の6スロット（info{Top,Bottom}{Left,Center,Right}）を表示文字列へ解決し、
 *       段ごとに「表示するものが無ければ帯自体を出さない（高さ 0）」まで決める。
 * 利用元: useDocumentViewerOrchestrator（→ DocumentViewerBody / DocumentInfoBand）
 * 依存: resolveInfoSlot / activeTocEntry（現在の章）/ useClock（時計スロットがある時だけ毎分更新）
 * 注意: 帯の有無は「設定」だけで決める（解決後の文字列で決めない）。章タイトルが出た瞬間や
 *       総ページ数が確定した瞬間に帯が現れると、本文領域が変わって読書中に再ページネーションが走る。
 *       帯の高さも実測せず固定（INFO_BAND_HEIGHT）。実測すると
 *       帯の高さ → 本文コンテナ実測 → viewport → 再ページネーション のループを招く。
 *       高さは DocumentViewerBody がルートの CSS 変数 --doc-info-top/bottom へ流し、
 *       本文コンテナを inset で縮める（padding は使えない: useContainerSize が content box を返すため）。
 */
import { useMemo } from 'react';
import { useClock } from '../../useClock';
import type { DocumentModel } from '../../../utils/document/documentModel';
import { resolveInfoSlot, type InfoSlotContext } from '../../../utils/document/infoSlots';
import { activeTocEntry } from '../../../utils/document/tocLookup';
import type {
  DocumentProgressDisplay,
  DocumentViewerSettings
} from '../../../utils/document/viewerSettings';

/** 情報帯1本の高さ（px）。DocumentInfoBand の高さと必ず一致させること */
export const INFO_BAND_HEIGHT = 24;
/** 帯と画面端（safe-area）との余白（px）。縦横で同じ値にする。DocumentInfoBand の位置と一致させること */
export const INFO_BAND_EDGE_GAP = 12;
/**
 * 帯が1本占有する高さ（画面端側の余白 + 帯 + 本文/border 側の余白）。本文コンテナはこの分だけ
 * inset される。帯の上下に同じ EDGE_GAP を取り、帯を「画面端まで」と「本文（横書きスクロールは
 * 境界線 border）まで」で上下対称にする。
 */
const INFO_BAND_SPACE = INFO_BAND_EDGE_GAP + INFO_BAND_HEIGHT + INFO_BAND_EDGE_GAP;

export interface DocumentInfoBand {
  left: string;
  center: string;
  right: string;
}

export interface DocumentInfoBands {
  /** 3枠とも設定が 'none' なら null（帯を描かない）。表示内容が空でも帯は維持する */
  top: DocumentInfoBand | null;
  bottom: DocumentInfoBand | null;
  /** ルートの --doc-info-top へ渡す CSS 長さ（余白 + 帯） */
  topHeight: string;
  /** ルートの --doc-info-bottom へ渡す CSS 長さ（余白 + 帯） */
  bottomHeight: string;
}

interface Params {
  settings: DocumentViewerSettings;
  model: DocumentModel | null;
  title: string;
  anchorOffset: number;
  globalPage: number;
  /** 見開きの2ページ目。単ページ / 文書末尾では null */
  secondPage: number | null;
  totalPages: number;
  isTotalExact: boolean;
  progressPercent: number;
  /** 'page' 枠の見せ方。ページ送りモードでは 'page' 固定（orchestrator が保証する） */
  progressDisplay: DocumentProgressDisplay;
}

export function useDocumentInfoBands({
  settings,
  model,
  title,
  anchorOffset,
  globalPage,
  secondPage,
  totalPages,
  isTotalExact,
  progressPercent,
  progressDisplay
}: Params): DocumentInfoBands {
  const slots = [
    settings.infoTopLeft,
    settings.infoTopCenter,
    settings.infoTopRight,
    settings.infoBottomLeft,
    settings.infoBottomCenter,
    settings.infoBottomRight
  ];
  const clock = useClock(slots.includes('clock'));

  const chapter = useMemo(
    () => (model ? (activeTocEntry(model.toc, anchorOffset)?.title ?? null) : null),
    [model, anchorOffset]
  );

  const ctx: InfoSlotContext = {
    title,
    chapter,
    clock,
    globalPage,
    secondPage,
    writingMode: settings.writingMode,
    totalPages,
    isTotalExact,
    progressPercent,
    progressDisplay
  };

  // 帯を出すかは設定のみで決める（中身が空でも高さは維持し、本文領域を安定させる）
  const hasTop =
    settings.infoTopLeft !== 'none' ||
    settings.infoTopCenter !== 'none' ||
    settings.infoTopRight !== 'none';
  const hasBottom =
    settings.infoBottomLeft !== 'none' ||
    settings.infoBottomCenter !== 'none' ||
    settings.infoBottomRight !== 'none';

  const top = hasTop
    ? {
        left: resolveInfoSlot(settings.infoTopLeft, ctx),
        center: resolveInfoSlot(settings.infoTopCenter, ctx),
        right: resolveInfoSlot(settings.infoTopRight, ctx)
      }
    : null;
  const bottom = hasBottom
    ? {
        left: resolveInfoSlot(settings.infoBottomLeft, ctx),
        center: resolveInfoSlot(settings.infoBottomCenter, ctx),
        right: resolveInfoSlot(settings.infoBottomRight, ctx)
      }
    : null;

  return {
    top,
    bottom,
    topHeight: top ? `${INFO_BAND_SPACE}px` : '0px',
    bottomHeight: bottom ? `${INFO_BAND_SPACE}px` : '0px'
  };
}
