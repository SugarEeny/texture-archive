// サーバー描画が必要な画像（psd / clip）の拡張子表。何も import しない（フロントからも読む）。
// 述語は renderedImageKinds.ts（cbzArchiver 経由で fs を読むのでフロントからは import できない）

export type RenderedImageExt = 'psd' | 'clip';

/** サーバー描画が必要な拡張子（ドット無し・小文字） */
export const RENDERED_IMAGE_EXTENSIONS: readonly RenderedImageExt[] = ['psd', 'clip'];
