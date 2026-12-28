/**
 * 責務: 作品を開いている間だけ、まだ表示していない psd ページ（プレースホルダーのまま）を憶える。
 *       「どのページが psd か」の判定自体は持たない（呼び出し側が findPsdPageNumbers で求めた
 *       Set をそのまま psdPages として渡す）
 * 利用元: useViewerOrchestrator（orch.psdReveal として配線。alwaysShow は usePsdAlwaysShow の
 *        「PSD ファイルを常に表示する」設定を渡す）
 * 依存: なし（型のみ）
 * 注意:
 *   - 内部状態は { contentId, pages }（pages = 明示的に reveal したページの集合）。
 *     contentId が現在の呼び出しと一致しないときは effect でリセットせず、その場で空集合を
 *     導出する（psd レイヤーパネルの反転集合が使う予定の「鍵不一致→空集合」と同じパターン）。
 *     これにより作品を閉じる／別作品を開く／バリアント切替のいずれでも、次に開いたときは
 *     自動的に「すべて未表示」へ戻る（effect 経由のリセットだと一瞬前の状態が見えてしまう）
 *   - hidden は psdPages のうち revealed に無いものだけの Set。useMemo の依存（psdPages と
 *     revealed の参照）が変わらない限り同じ参照を返す（呼び出し側の不要な再計算・再描画を防ぐ）
 *   - alwaysShow=true のときは hidden を常に EMPTY_SET（モジュール定数、参照安定）にする。
 *     pageSource・先読み・閲覧統計・レイヤーパネルの対象ページ判定はすべてこの hidden から
 *     導かれているため、ここ 1 か所の分岐だけで全体に効く。reveal 済み状態（revealed）自体は
 *     alwaysShow の値に関わらず裏で保持し続けるので、途中で alwaysShow を false に戻しても
 *     個別に reveal したページの表示状態はそのまま残る
 *   - スロット（ページ表示位置）側には状態を置かない。回転（横→縦画面の再構築）でスロットは
 *     作り直されるため、そちらに置くと表示状態が消えてしまう
 */
import { useCallback, useMemo, useState } from 'react';

const EMPTY_SET: ReadonlySet<number> = new Set();

interface PsdRevealState {
  contentId: number;
  /** 明示的に reveal したページ番号の集合（psdPages との交差だけが意味を持つ） */
  pages: ReadonlySet<number>;
}

export interface PsdPageReveal {
  /** psdPages のうち、まだ表示していない（プレースホルダーのまま）ページ */
  hidden: ReadonlySet<number>;
  hiddenCount: number;
  isHidden: (page: number) => boolean;
  reveal: (page: number) => void;
}

export function usePsdPageReveal(
  contentId: number,
  psdPages: ReadonlySet<number>,
  /** 「PSD ファイルを常に表示する」設定（既定 false）。true なら hidden は常に空集合 */
  alwaysShow = false
): PsdPageReveal {
  const [state, setState] = useState<PsdRevealState>({ contentId, pages: EMPTY_SET });
  const revealed = state.contentId === contentId ? state.pages : EMPTY_SET;

  const hidden = useMemo(() => {
    if (alwaysShow) return EMPTY_SET;
    const next = new Set<number>();
    for (const page of psdPages) {
      if (!revealed.has(page)) next.add(page);
    }
    return next;
  }, [alwaysShow, psdPages, revealed]);

  const isHidden = useCallback((page: number) => hidden.has(page), [hidden]);

  const reveal = useCallback(
    (page: number) => {
      setState((prev) => {
        const base = prev.contentId === contentId ? prev.pages : EMPTY_SET;
        if (base.has(page)) return prev;
        const next = new Set(base);
        next.add(page);
        return { contentId, pages: next };
      });
    },
    [contentId]
  );

  return { hidden, hiddenCount: hidden.size, isHidden, reveal };
}
