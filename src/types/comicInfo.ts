// cbz 同梱の ComicInfo.xml を表示制御用に正規化したもの。
// ページ番号はサーバ側で 1 始まりへ揃えて返されるため、フロントは 0 始まりの
// Image 属性を意識しない。

import type {
  ComicInfoDropped,
  ComicInfoExisting
} from '../../server/helpers/comicInfo/comicInfoSource';

export type ComicInfoPage = {
  /** 1 始まりのページ番号 */
  page: number;
  /** ComicInfo の Type 属性（FrontCover / Story など）。未指定は null */
  type: string | null;
  doublePage: boolean;
};

export type ComicInfoTocEntry = { page: number; title: string };

export type ComicInfo = {
  /** <Manga>YesAndRightToLeft</Manga> のときだけ 'rtl' */
  direction: 'rtl' | null;
  pages: ComicInfoPage[];
  toc: ComicInfoTocEntry[];
};

/** ComicInfo を採用しなかった理由（デバッグ用。UI には出さない） */
export type ComicInfoReason =
  | 'not-found'
  | 'parse-error'
  | 'page-count-mismatch'
  | 'unsupported'
  | null;

export type ComicInfoResponse = { comicInfo: ComicInfo | null; reason: ComicInfoReason };

// ---------------------------------------------------------------------------
// 書き出し（DB → ComicInfo.xml）のプレビュー
// 落とした項目の型はサーバの純粋モジュール（import ゼロ）から type-only で再 export する
// （境界を跨ぐ型は写さない。src/types/pageAttribute.ts と同じ取り決め。import は先頭）
// ---------------------------------------------------------------------------
export type { ComicInfoDropped, ComicInfoExisting };

/** xml が null のときの理由。unsupported = 種別 / PDF / cbz 無し、multi-file = 複数ファイル、no-pages = 0 ページ */
export type ComicInfoPreviewReason = 'unsupported' | 'multi-file' | 'no-pages';

export type ComicInfoPreviewResponse = {
  xml: string | null;
  reason: ComicInfoPreviewReason | null;
  /** ComicInfo に写せず書かなかった項目（プレビューで注記する）。xml が null のときは空 */
  dropped: ComicInfoDropped;
  /** cbz に既存の ComicInfo.xml があるか / mdc 製か他ツール製か */
  existing: ComicInfoExisting;
  /** 今の DB から組み立てた xml のハッシュ（sha256）。xml が null なら null */
  currentHash: string | null;
  /** 最後に cbz へ書き込んだ xml のハッシュ。まだ書き込んでいなければ null */
  writtenHash: string | null;
  /** 最後に cbz へ書き込んだ日時（ISO 文字列）。まだ書き込んでいなければ null */
  writtenAt: string | null;
};

// ---------------------------------------------------------------------------
// 書き込み（cbz を作り直して ComicInfo.xml を差し替える）
// ---------------------------------------------------------------------------

/** PUT /contents/:id/comic-info の成功応答。skipped-foreign はエラーではない（他ツール製で上書き未指定） */
export type ComicInfoWriteResponse =
  | {
      status: 'written';
      writtenHash: string;
      writtenAt: string;
      fileSize: number;
      existingBefore: ComicInfoExisting;
    }
  | { status: 'skipped-foreign' };
