/**
 * 責務: ページ送り（useDocumentPagination）と連続スクロール（useDocumentScroll）が
 *       共通で満たすナビゲーション契約。
 * 利用元: useDocumentNav / DocumentBottomBar / useDocumentInfoBands / useDocumentProgress など
 *         「読書位置を知りたいだけ」の消費側すべて
 * 依存: utils/document/chunking の DocChunk
 * 注意: 消費側にモード分岐を書かないための型。next/prev の意味だけがモードで変わる
 *       （ページ送り = 次ページ / スクロール = 1画面分進む）。
 */
import type { DocChunk } from '../../../utils/document/chunking';

export interface DocumentNavApi {
  /** 現在の読書位置（グローバル文字オフセット）。進捗保存とモード切替の引き継ぎに使う */
  anchorOffset: number;
  chunks: DocChunk[];
  /** 1始まりの表示用ページ（未実測分の推定を含む） */
  globalPage: number;
  totalPages: number;
  /** 全チャンク実測済みなら true（false なら UI は「約N」表示） */
  isTotalExact: boolean;
  atStart: boolean;
  atEnd: boolean;
  next: () => void;
  prev: () => void;
  gotoOffset: (offset: number) => void;
}
