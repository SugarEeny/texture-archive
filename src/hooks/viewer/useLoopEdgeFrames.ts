/**
 * 責務: 区間の A のコマと B の直前コマの画像 URL を、下書きの a / b から作る。
 *       ドラッグ中の連打を避けるデバウンスと、新しい画像が読み終わるまで前の画像を残す処理を持つ
 * 利用元: LoopFramePair（動画の詳細調整モーダルのコマ対）
 * 依存: services/api/waveformApi（getExactFrameUrl）
 * 注意:
 *   - URL は a / b（秒）を ms に丸めて作る。変化から DEBOUNCE_MS 待って初めて取得対象にする
 *   - 取得対象が変わったら Image() で先読みし、読み終えた（または失敗した）時点で表示 URL を切り替える。
 *     それまでは前の URL を返し loading = true（呼び出し側が薄く表示する）。最初の 1 枚が来るまでは url = null
 *   - 失敗しても前の画像を残して loading を落とす（読み込み中のまま固まらない）
 *   - state は timer / onload の中でだけ更新する。アンマウントと対象の変更で timer と先読みを破棄する
 */
import { useEffect, useState } from 'react';
import { getExactFrameUrl } from '../../services/api/waveformApi';

export const EDGE_FRAME_DEBOUNCE_MS = 150;

interface Args {
  contentId: number;
  fileIndex: number;
  /** 作品の版（キャッシュ破棄用） */
  version?: string | number;
  a: number;
  b: number;
}

interface FrameState {
  url: string | null;
  loading: boolean;
}

/** target をデバウンスし、先読みが終わるまで前の url を返す */
function useSettledFrame(target: string): FrameState {
  const [debounced, setDebounced] = useState(target);
  const [shown, setShown] = useState<string | null>(null);
  // 先読みが終わった（成功・失敗とも）最新の URL。target と違う間が loading
  const [settled, setSettled] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(target), EDGE_FRAME_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [target]);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    const done = (ok: boolean) => {
      if (cancelled) return;
      // 失敗時は前の画像を残す（最初の 1 枚が失敗なら null のまま）
      setShown((prev) => (ok ? debounced : prev));
      setSettled(debounced);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = debounced;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [debounced]);

  return { url: shown, loading: settled !== target };
}

export function useLoopEdgeFrames({ contentId, fileIndex, version, a, b }: Args) {
  const aTarget = getExactFrameUrl(contentId, {
    fileIndex,
    tMs: a * 1000,
    side: 'at',
    v: version
  });
  const bTarget = getExactFrameUrl(contentId, {
    fileIndex,
    tMs: b * 1000,
    side: 'before',
    v: version
  });
  const fa = useSettledFrame(aTarget);
  const fb = useSettledFrame(bTarget);
  return { aUrl: fa.url, bUrl: fb.url, aLoading: fa.loading, bLoading: fb.loading };
}
