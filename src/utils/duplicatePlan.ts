import { formatSize } from './fileUtils';
import { isAudioContentType, isImageContentType, isVideoContentType } from './contentTypeGroups';
import { formatReleaseDateTime } from './releaseDateTime';
import type {
  DuplicateAdoptChoice,
  DuplicateKind,
  DuplicateFileSourceResult,
  DuplicateMergeDiffField,
  DuplicateMergeResult,
  DuplicatePair,
  DuplicateContentBrief,
  DuplicateTransferChoice
} from '../types/duplicates';

/**
 * 重複整理の純粋関数。**どちらを残すか**の既定と、実行結果の文言を組み立てる。
 *
 * ここに寄せているのは、undo の無い操作の既定値がどう決まるかを 1 箇所で
 * テストできるようにするため（画面側は選択と表示だけを持つ）。
 */

/** 指紋の種別の表示名。1 作品の指紋は 1 種別しか持たない */
export const DUPLICATE_KIND_LABEL: Record<DuplicateKind, string> = {
  image: '画像',
  video: '動画',
  audio: '音声'
};

/** `union`（両方を合わせる）を選べる項目。単値の項目は keep / drop の 2 択 */
const UNION_KEYS: ReadonlySet<string> = new Set(['tags', 'creators']);

export function canAdoptUnion(key: string): boolean {
  return UNION_KEYS.has(key);
}

export function adoptChoicesFor(key: string): DuplicateAdoptChoice[] {
  return canAdoptUnion(key) ? ['keep', 'drop', 'union'] : ['keep', 'drop'];
}

export const ADOPT_CHOICE_LABEL: Record<DuplicateAdoptChoice, string> = {
  keep: '残す側',
  drop: '消える側',
  union: '両方'
};

/**
 * 既定で実体を残す側。**合計ファイルサイズが大きい方**（高画質版を残す）。
 * 同値ならページ数（`totalLength`）が多い方 → それも同じなら登録が古い方。
 *
 * 「古い方」を最後の決め手にするのは、後から入った方が二重アップロード事故で
 * ある確率が高く、購入記録としても先に登録された側のほうが素性が確かなため。
 */
export function pickKeepBrief(
  a: DuplicateContentBrief,
  b: DuplicateContentBrief
): DuplicateContentBrief {
  if (a.totalBytes !== b.totalBytes) return a.totalBytes > b.totalBytes ? a : b;
  if (a.totalLength !== b.totalLength) return a.totalLength > b.totalLength ? a : b;
  const ta = Date.parse(a.createdAt);
  const tb = Date.parse(b.createdAt);
  // 日付が読めない場合は順序を作れないので a に倒す（左が既定という一貫した見え方になる）
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a;
  return ta <= tb ? a : b;
}

/**
 * 進捗・しおりの既定。**ファイル数が違うなら「捨てる」**。
 * A の 3 番目のファイルと B の 3 番目が同じ中身とは限らず
 *（片方が 1 つの cbz、片方が 3 分割 zip というケースがある）、
 * 黙って移すと読書位置が別の場所を指す。
 */
export function defaultTransferChoice(pair: DuplicatePair): DuplicateTransferChoice {
  return pair.a.fileCount === pair.b.fileCount ? 'transfer' : 'discard';
}

/** 同じ値の項目は折りたたむので、差分のあるものと無いものに分ける */
export function splitDiffFields(diff: readonly DuplicateMergeDiffField[]): {
  changed: DuplicateMergeDiffField[];
  unchanged: DuplicateMergeDiffField[];
} {
  return {
    changed: diff.filter((f) => !f.same),
    unchanged: diff.filter((f) => f.same)
  };
}

/** 未設定を明示する。空文字を出すと「取得できていない」と区別が付かない */
/**
 * 差分の値の表示。日付の項目はサーバが `YYYY-MM-DD`（日付だけ）か瞬間の ISO（時刻あり）で返すので、
 * 前者は暦の日付、後者は端末の TZ で時刻まで出す
 */
export function formatDiffValue(value: string | null, key?: string): string {
  if (value === null || value === '') return '未設定';
  if (key !== 'releaseDate') return value;
  return value.length === 10
    ? value.replaceAll('-', '/')
    : (formatReleaseDateTime(null, value) ?? value);
}

/** 実行結果の 1 文。トーストが無いのでバナーへ出す文言をここで作る */
export function buildFileSourceMessage(
  keepTitle: string,
  result: DuplicateFileSourceResult
): string {
  const parts = [`${formatSize(result.freedBytes)} を解放`];
  if (result.transferredProgress > 0) parts.push(`進捗 ${result.transferredProgress} 件を引き継ぎ`);
  if (result.transferredBookmarks > 0)
    parts.push(`ブックマーク ${result.transferredBookmarks} 件を引き継ぎ`);
  // 消えたものを黙らせない。注釈は移せないので必ず消える
  if (result.removedAnnotations > 0) parts.push(`注釈 ${result.removedAnnotations} 件を削除`);
  return `実体を「${keepTitle}」に共有（${parts.join(' / ')}）`;
}

export function buildMergeMessage(keepTitle: string, result: DuplicateMergeResult): string {
  const parts = [
    `購入記録 ${result.movedPriceRecords} 件`,
    `ブックマーク ${result.movedBookmarks} 件`,
    `進捗 ${result.movedProgress} 件`,
    `閲覧履歴 ${result.movedViewSessions} 件`
  ];
  if (result.removedAnnotations > 0) parts.push(`注釈 ${result.removedAnnotations} 件を削除`);
  return `「${keepTitle}」に統合（${parts.join(' / ')}）`;
}

/**
 * 候補行の根拠。**一致率の % は出さず、数えた点の数を文字どおりに出す**（ユーザー指定）。
 * 分母が無い（`compared === 0`）= 精査できなかったペアで、理由（「ハッシュのあるトラックが無い」など）を
 * そのまま出す。数字にすると「0/0 が一致」という意味の無い文になる。
 */
export function formatMatchSummary(
  pair: Pick<DuplicatePair, 'kind' | 'matched' | 'compared' | 'reason'>
): string {
  if (pair.compared === 0) return pair.reason;
  if (pair.kind === 'audio') return `トラック ${pair.matched}/${pair.compared} が一致`;
  return `代表点 ${pair.matched}/${pair.compared} 点が一致`;
}

/**
 * 片側の長さ。画像系はページ数、動画・音声は分と秒（`totalLength` はミリ秒）。
 * 分からない種別や 0 は null を返し、呼び出し側が行ごと描かない（「0 ページ」を出さない）。
 * `kind` ではなく `contentTypeId` から導くのは、却下済み（`DuplicateDismissal`）が `kind` を持たないため。
 */
export function formatBriefLength(
  brief: Pick<DuplicateContentBrief, 'contentTypeId' | 'totalLength'>
): string | null {
  if (brief.totalLength <= 0) return null;
  if (isImageContentType(brief.contentTypeId)) return `${brief.totalLength} ページ`;
  if (isVideoContentType(brief.contentTypeId) || isAudioContentType(brief.contentTypeId)) {
    const totalSeconds = Math.floor(brief.totalLength / 1000);
    return `${Math.floor(totalSeconds / 60)} 分 ${totalSeconds % 60} 秒`;
  }
  return null;
}
