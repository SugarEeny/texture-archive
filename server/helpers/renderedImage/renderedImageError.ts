/**
 * サーバで描画する画像（psd / clip）が「ファイルの形式が原因で」描けなかったことを表す。
 * EIO などの入出力エラーには使わない（形式起因の失敗だけ記録して再デコードを避けるため）。
 */
export type RenderedImageFailureReason =
  /** 画素数やファイルサイズが上限を超えた */
  | 'too-large'
  /** psd に統合画像が保存されていない（互換性を優先を切って保存したもの） */
  | 'no-composite'
  /** 対応していない色モード・ビット深度 */
  | 'unsupported'
  /** 途中で切れている・形式が違う */
  | 'corrupt'
  /** clip にキャンバスプレビューが無い */
  | 'no-preview';

export class RenderedImageError extends Error {
  constructor(
    readonly reason: RenderedImageFailureReason,
    message: string
  ) {
    super(message);
    this.name = 'RenderedImageError';
  }
}
