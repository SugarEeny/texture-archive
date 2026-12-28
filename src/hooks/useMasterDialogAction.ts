import { useCallback, useState } from 'react';

const DEFAULT_FALLBACK = '操作に失敗しました';

export interface MasterActionOptions {
  /** Error 以外（または message が空の Error）が投げられたときの文言。既定は「操作に失敗しました」 */
  fallback?: string;
  /**
   * 失敗の文言を自前で作る（409 の detail から「N 件の作品で使われている」を組み立てる等）。
   * 渡すと Error の message・fallback より優先される
   */
  toMessage?: (err: unknown) => string;
}

function resolveMessage(err: unknown, { fallback, toMessage }: MasterActionOptions): string {
  if (toMessage) return toMessage(err);
  if (err instanceof Error && err.message) return err.message;
  return fallback ?? DEFAULT_FALLBACK;
}

/**
 * マスタの編集ダイアログの中の操作（削除・廃止・有効化/無効化など、Promise を返す関数）を実行し、
 * 失敗を文にして持つ。`error` は `MasterDialogActions.error`（フッターの上の role=alert）へ渡す。
 *
 * `run` は成功で true・失敗で false を返し、例外は外へ漏らさない。呼び出し側は
 * 「true なら編集ダイアログを閉じる / false なら開いたまま理由を見せる」だけを決める。
 * 実行を始めた時点で前のエラーを消すので、再実行中に古い失敗が残らない。
 * `run` / `clearError` の参照は不変（actions を memo しても作り直されない）。
 */
export function useMasterDialogAction() {
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (fn: () => Promise<unknown>, options: MasterActionOptions = {}): Promise<boolean> => {
      setError(null);
      try {
        await fn();
        return true;
      } catch (err) {
        setError(resolveMessage(err, options));
        return false;
      }
    },
    []
  );

  const clearError = useCallback(() => setError(null), []);

  return { error, run, clearError };
}
