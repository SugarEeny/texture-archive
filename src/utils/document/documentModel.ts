// 文章ビューアー共通ドキュメントモデル
//
// 正準形（オフセット空間）の定義:
//   全 blocks の text を '\n' 1文字区切りで連結した文字列が「抽出済みテキスト」であり、
//   しおり・進捗・注釈が参照するグローバル文字オフセットはこの文字列に対する位置。
//   不変条件: blocks[i+1].offset === blocks[i].offset + blocks[i].text.length + 1
//   ルビの読み（rt）はオフセット空間に含めない。
//   この正準形を変えるとユーザーの保存済みしおり位置がずれるため、
//   パーサ改修時も既対応構文の出力を変えないこと（テストで凍結）。

/** ブロック内ローカル文字範囲のルビ。start/end は block.text 上のインデックス（end は排他的） */
export interface DocRuby {
  start: number;
  end: number;
  ruby: string;
}

/** 装飾範囲（青空: 傍点 / epub: em・strong）。start/end は block.text 上のインデックス（end は排他的） */
export interface DocDecoration {
  start: number;
  end: number;
  kind: 'emphasisDots' | 'bold';
}

interface DocBlockBase {
  /** 作品全体の抽出テキストに対するグローバル開始オフセット */
  offset: number;
  /** ブロックの本文。画像ブロックは U+FFFC（オブジェクト置換文字）1文字を占有する */
  text: string;
  rubies: DocRuby[];
  decorations: DocDecoration[];
  /**
   * 描画専用: このブロックの直前で強制改ページする（epub の章区切り / 青空の ［＃改ページ］）。
   *
   * **正準形（オフセット空間）には参加しない**。改ページを専用ブロックの「追加」で表現しないのは、
   * ブロック1個が区切り文字 '\n' を1文字消費し、後続ブロックの offset が全てずれて
   * ユーザーの保存済みしおり位置が壊れるため（冒頭の不変条件を参照）。同じ理由で改ページの
   * 「抑制」もブロック削除ではなく、ブロックを残したままこのフラグを落として表現する。
   *
   * 複数の理由（spine 境界 / 見出し）が同位置で成立しても boolean なので改ページは1回だけ。
   * 連続スクロールモードは multicol を使わないため CSS ごと no-op になる（意図どおり）。
   */
  breakBefore?: boolean;
}

export type DocBlock =
  | (DocBlockBase & { type: 'paragraph'; indent?: number; align?: 'end' })
  | (DocBlockBase & {
      type: 'heading';
      level: 1 | 2 | 3;
      /**
       * 描画専用: 見出しの字下げ（em）。青空は ［＃N字下げ］ 系の注記があるときだけ設定し、
       * 既定字下げは当てない（注記どおりに組まれた作品の見た目を崩さないため）。
       * epub は字下げ注記が存在しないため章タイトル（level 1）に既定値を当てる。
       */
      indent?: number;
      /**
       * 描画専用: 1ページ（連続スクロールでは1画面）をまるごと使って中央表示する
       * （青空の大見出し）。ページ送りではカラム1枚分の block-size を占有する。
       */
      fullPage?: boolean;
    })
  | (DocBlockBase & { type: 'image'; imageKey: string; alt: string })
  | (DocBlockBase & { type: 'pageBreak' });

export interface DocTocEntry {
  level: 1 | 2 | 3;
  title: string;
  offset: number;
  blockIndex: number;
}

export interface DocumentModel {
  blocks: DocBlock[];
  /** 正準形テキスト全体の文字数（= 最終ブロックの offset + text.length） */
  totalLength: number;
  toc: DocTocEntry[];
  /** epub の挿絵。imageKey → Blob。txt では空 Map */
  images: Map<string, Blob>;
}

/** 画像ブロックが text に占有する 1 文字（U+FFFC OBJECT REPLACEMENT CHARACTER） */
export const IMAGE_PLACEHOLDER = '￼';
