// Re-export viewer types from the server-side Zod schema (single source of truth).
// schema.ts has no Node-side imports, so type-only import is safe across the
// frontend tsconfig boundary (verified: only `import { z } from 'zod'`).
export type {
  ViewerSettings,
  ViewerContentTypeSettings,
  ViewerSurfaceSettings,
  ViewerSurface,
  ViewerDirection,
  ViewerDirectionSource,
  ViewerLayout,
  ViewerPageMode,
  TextViewerSurfaceSettings,
  TextViewerContentTypeSettings,
  ImageInterpolation,
  ImageInterpolationRule,
  ViewerImageCommonSettings
} from '../../server/helpers/appSettings/schema';

import type { PageGroup } from '../hooks/viewer/pageGrouping';

/** 画像系ビューア設定のキー（text は別サーフェス型のため含めない） */
export type ImageViewerKey = 'manga' | 'cg' | 'image';

export type ViewerZoomMode = 'fit' | 'fit-width' | 'dot' | 'custom';

export type PinchCenter = { x: number; y: number };

/** iOS CSS 擬似回転の回転角（0=通常, 90=90°CW 回転）*/
export type ViewerRotation = 0 | 90;

export interface ViewerSlideTrackProps {
  contentId: number;
  currentGroup: PageGroup;
  prevGroup: PageGroup | null;
  nextGroup: PageGroup | null;
  zoomMode: ViewerZoomMode;
  imageGap: number;
  naturalSizes: Map<number, { width: number; height: number }>;
  /**
   * 描画するグループごとの実効倍率。fit の倍率はページサイズごとに違うので、
   * 現在グループの modeScale を前後スロットへ流用すると別倍率で描かれる。
   */
  resolveScale: (group: PageGroup | null) => number;
  quality?: import('./pageQuality').PageQuality;
  /** 読み方向。ttb（縦読み）でも paged 時は本インターフェース経由で縦スワイプを処理する */
  direction: 'ltr' | 'rtl' | 'ttb';
  containerWidth: number;
  containerHeight: number;
  onPageChange: (dir: 'next' | 'prev') => void;
  onTap: (zone: 'left' | 'center' | 'right' | 'top' | 'bottom') => void;
  onCommitZoom?: (scale: number, center?: PinchCenter) => void;
  /** iOS CSS 回転モード（デフォルト: 0）*/
  rotation?: ViewerRotation;
  /**
   * 回転（ボタン/物理）・向き変化を表すエポック値。変化時のみ全スロットを remount し、
   * iOS が拡大方向のスロット box に fit 画像を再フィットしない問題を強制的に解消する。
   * ページ送り時は不変に保つこと（暗転防止のためスロット再利用を維持する）。
   */
  fitEpoch?: string | number;
  className?: string;
  /** 拡大時の補間を当てる callback ref。省略可にしない（渡し忘れを型で防ぐ）*/
  imgRef: import('react').RefCallback<HTMLImageElement>;
}
