/** 元のファイルを消さなかった理由。画面では、この文ごとにまとめて出す */
export const KEEP_REASONS = {
  sourceChanged: 'スキャンの後に変わったか、無くなりました',
  mismatch: '中身が保存先と違います',
  trashed: '作品がゴミ箱にあります',
  busy: '作品のファイルを更新しているところです',
  noSavedFiles: '保存先のファイルが見つかりません',
  savedChanged: '確かめている間に、保存先のファイルが変わりました',
  insideData: 'アプリのデータの置き場所と同じ場所にあります',
  noPermission: '元ファイルを消す権限がありません',
  readOnly: '移行元が読み取り専用です',
  unreadable: 'ファイルを読めませんでした'
} as const;

/** この作品の元ファイルは消さない、と決まったとき */
export class KeepSourceError extends Error {}

/** 失敗を、画面に出す理由に直す。`isSystemError` は、ほかの作品でも起こりそうなもの */
export function keepReasonOf(err: unknown): { reason: string; isSystemError: boolean } {
  if (err instanceof KeepSourceError) return { reason: err.message, isSystemError: false };
  const { code, syscall } = err as NodeJS.ErrnoException;
  if (code === 'EROFS') return { reason: KEEP_REASONS.readOnly, isSystemError: true };
  if (syscall === 'unlink' && (code === 'EACCES' || code === 'EPERM')) {
    return { reason: KEEP_REASONS.noPermission, isSystemError: true };
  }
  return { reason: KEEP_REASONS.unreadable, isSystemError: true };
}
