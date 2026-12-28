/**
 * 責務: 見開き（2ページ並置）の成立条件と寸法を決める純関数。画面が見開きに耐えるか（canUseSpread）と、
 *       フロー1枚が担当する領域（spreadFlowViewport）を返す。
 * 利用元: useDocumentViewerOrchestrator（spreadActive / flowViewport の算出）
 * 依存: viewerSurface の VIEWER_SURFACE_BREAKPOINT（AppLayout / useTouchSurface / pageQualityAuto と共通閾値）
 * 注意: 画像ビューアは画面サイズ判定を持たず pc/sp 既定だけで見開きを運用しているが、文章ビューアは実寸で
 *       判定する。画像は拡大縮小で小画面を救えるのに対し、小説は文字サイズが固定で救えないため。
 *       横長を要求するのは iPad 縦（1024x1366）等で半ページが細長くなるのを避けるため。
 *       ノドは「隣り合うページの向かい合う余白 2×pageMargin」という DocumentPageTrack の既存規則に従う。
 *       **2*flowWidth + gutter === viewport.width を必ず保つこと**: 見開き全体の幅が単ページ時の本文幅と
 *       一致するので、DocumentPageTrack のスロット中央寄せと commitDistance がそのまま効く。
 */
import { VIEWER_SURFACE_BREAKPOINT } from '../viewerSurface';

interface Size {
  width: number;
  height: number;
}

/**
 * 見開きの最小ノド幅（px）。pageMargin=0 でも左右ページが密着しないようにする。
 * DOCUMENT_PAGE_GAP と同値だが別概念（あちらはフロー内のカラム間隔）なので独立して持つ。
 */
export const MIN_SPREAD_GUTTER = 40;

/** 見開きが成立する画面か（大きな横長のみ）。ページ送り方式と設定値は呼び出し側が判定する */
export function canUseSpread(size: Size): boolean {
  return size.width >= VIEWER_SURFACE_BREAKPOINT && size.width > size.height;
}

/** ノド幅（px）。向かい合う余白 2×pageMargin だが最小幅を下回らない */
export function spreadGutter(pageMargin: number): number {
  return Math.max(2 * pageMargin, MIN_SPREAD_GUTTER);
}

/** 見開き時にフロー1枚が担当する領域（半幅・全高） */
export function spreadFlowViewport(viewport: Size, pageMargin: number): Size {
  return {
    width: Math.max(0, (viewport.width - spreadGutter(pageMargin)) / 2),
    height: viewport.height
  };
}
