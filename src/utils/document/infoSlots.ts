// 本文の上下に常時表示する情報帯（4隅）のスロット解決。
// 設定値 → 表示文字列の変換だけを担う純粋関数（表示位置・スタイルは DocumentInfoBand の責務）。

import type {
  DocumentInfoItem,
  DocumentProgressDisplay,
  DocumentWritingModeSetting
} from './viewerSettings';

/** 設定 UI（DocumentInfoSlotFields）で使う選択肢。並びがそのままセレクトの並びになる */
export const INFO_ITEM_OPTIONS: { value: DocumentInfoItem; label: string }[] = [
  { value: 'none', label: 'なし' },
  { value: 'title', label: '作品タイトル' },
  { value: 'chapter', label: '章タイトル' },
  { value: 'page', label: 'ページ' },
  { value: 'clock', label: '現在時刻' }
];

export interface InfoSlotContext {
  title: string;
  /** 現在の章。見出しの無い作品では null */
  chapter: string | null;
  /** HH:mm。時計スロットが無効なら空文字 */
  clock: string;
  globalPage: number;
  /** 見開きの2ページ目。単ページ / 文書末尾では null */
  secondPage: number | null;
  /** 見開きの並び順に使う（縦書きは若いページが右） */
  writingMode: DocumentWritingModeSetting;
  totalPages: number;
  /** false のとき総ページ数に「約」を付す（未実測チャンクを含む） */
  isTotalExact: boolean;
  /** 0〜100 */
  progressPercent: number;
  /** 'page' 枠の見せ方。ページ送りモードでは常に 'page'（呼び出し側が保証する） */
  progressDisplay: DocumentProgressDisplay;
}

/**
 * 表示ページラベル。見開きなら「3 - 4」、単ページなら「3」。
 * 縦書き(RTL)は若いページが右に来るため、物理配置（左→右）の順に反転する。
 *
 * 画像ビューアの pageGrouping（formatPageLabel / orderPagesForDisplay）と同じ書式・同じ規約だが、
 * utils → hooks の依存を作らないため独立して持つ（変えるときは両方揃えること）。
 */
export function formatDocumentPageLabel(
  page: number,
  secondPage: number | null,
  writingMode: DocumentWritingModeSetting
): string {
  if (secondPage === null) return String(page);
  return (writingMode === 'vertical' ? [secondPage, page] : [page, secondPage]).join(' - ');
}

/**
 * スロットの表示文字列。表示するものが無い場合（'none' / 章が無い / 未ロード）は空文字を返し、
 * 呼び出し側は何も描かない。
 */
export function resolveInfoSlot(item: DocumentInfoItem, ctx: InfoSlotContext): string {
  switch (item) {
    case 'none':
      return '';
    case 'title':
      return ctx.title;
    case 'chapter':
      return ctx.chapter ?? '';
    case 'clock':
      return ctx.clock;
    case 'page':
      // 連続スクロールでは「Nページ目」という単位が無いため、既定では進捗率で見せる
      if (ctx.progressDisplay === 'percent') return `${ctx.progressPercent}%`;
      if (ctx.totalPages <= 0) return '';
      // 下部バー（DocumentBottomBar）と同じ「約」ルールに揃える。
      // 見開きでも分母は物理ページ数のまま（単ページ↔見開きで総数が変わらない）
      return `${formatDocumentPageLabel(ctx.globalPage, ctx.secondPage, ctx.writingMode)} / ${
        ctx.isTotalExact ? ctx.totalPages : `約${ctx.totalPages}`
      }`;
  }
}
