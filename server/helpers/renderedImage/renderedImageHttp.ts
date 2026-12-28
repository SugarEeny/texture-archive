// RenderedImageError（psd/clip が形式起因で描画できない）を、利用者向けの日本語文言を持つ
// HttpError(422) へ変換する。ページ配信（page.ts）・ページからのサムネ生成
// （thumbnailFromPage.ts）など、描画マスタ（getRenderedImageMaster 経由）を読む経路は
// すべてこの 1 か所を通す。reason ごとに文言を分けて揺れを無くす（mapPrismaError と同型）。
import { HttpError } from '../HttpError';
import { RenderedImageError, type RenderedImageFailureReason } from './renderedImageError';

const MESSAGE_BY_REASON: Record<RenderedImageFailureReason, string> = {
  'too-large': 'この画像は大きすぎて表示できません',
  'no-composite': 'この PSD は表示できません（統合画像が保存されていません）',
  unsupported: 'この画像は表示できません（対応していない形式です）',
  corrupt: 'この画像は表示できません（ファイルが壊れているか、形式が不正です）',
  'no-preview': 'この CLIP は表示できません（キャンバスプレビューが保存されていません）'
};

/**
 * `fn` を実行し、`RenderedImageError` が投げられたら reason に対応する日本語文言の
 * `HttpError(422)` に変換して throw する。それ以外の例外・正常な結果はそのまま伝播させる。
 */
export async function withRenderedImageHttpError<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof RenderedImageError) {
      throw new HttpError(422, MESSAGE_BY_REASON[error.reason]);
    }
    throw error;
  }
}
