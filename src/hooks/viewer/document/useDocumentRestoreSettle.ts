/**
 * 責務: コールド起動時、レイアウト最終確定（Web フォント読み込み・挿絵デコード・見開き段組の成立）
 *       まで待って復元位置を initialOffset へ**一度だけ**再ピンし、確定するまで本文表示を伏せるための
 *       settled フラグを返す。段組確定前の測定ズレ（縦書き見開き・挿絵つきで顕著）で誤った初期位置が
 *       一瞬見えるちらつきと、そのズレ位置の誤保存を防ぐ。
 * 利用元: useDocumentViewerOrchestrator（settled を本文の可視制御と復元完了判定に使う）
 * 依存: document.fonts.ready（feature-detect）/ HTMLImageElement.decode / requestAnimationFrame / gotoOffset
 * 注意: 再ピン・reveal は doneRef で一度きり。挿絵デコード待ちは container 内の img のみ（マウント中の
 *       チャンクに限られる）で、SETTLE_TIMEOUT_MS を上限に打ち切る（壊れた画像でも必ず reveal する）。
 *       fonts.ready / decode 未対応環境は該当待ちをスキップ。gotoOffset/initialOffset/container は ref
 *       経由で最新を読み、effect は enabled の立ち上がりでのみ発火する（model ロード後に一度だけ走らせる）。
 */
import { useEffect, useRef, useState } from 'react';

/** レイアウト確定待ちの上限（壊れた画像・極端に遅い読み込みでも必ず reveal する） */
const SETTLE_TIMEOUT_MS = 800;

interface UseDocumentRestoreSettleParams {
  /** model 準備済みか（本文ロード完了後に再ピンを走らせる） */
  enabled: boolean;
  /** 復元先の文字オフセット（URL ?pos= または進捗） */
  initialOffset: number;
  /** 現在の nav の位置ジャンプ（ページ送り / スクロール両対応） */
  gotoOffset: (offset: number) => void;
  /** 本文コンテナ（挿絵 img のデコード待ちに使う） */
  container: HTMLElement | null;
}

export function useDocumentRestoreSettle(params: UseDocumentRestoreSettleParams): {
  settled: boolean;
} {
  const { enabled, initialOffset, gotoOffset, container } = params;
  const [settled, setSettled] = useState(false);
  const doneRef = useRef(false);
  const gotoRef = useRef(gotoOffset);
  gotoRef.current = gotoOffset;
  const offsetRef = useRef(initialOffset);
  offsetRef.current = initialOffset;
  const containerRef = useRef(container);
  containerRef.current = container;

  useEffect(() => {
    if (!enabled || doneRef.current) return;
    doneRef.current = true;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;

    // 2 フレーム待って multicol の再レイアウトが1周した後に、確定レイアウトで再ピンして表示する
    const reveal = () => {
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          if (cancelled) return;
          gotoRef.current(offsetRef.current);
          setSettled(true);
        });
      });
    };

    // マウント中チャンクの挿絵がデコードされる（占有サイズが確定する）まで待つ
    const waitImages = (): Promise<unknown> => {
      const el = containerRef.current;
      if (!el) return Promise.resolve();
      const imgs = Array.from(el.querySelectorAll('img'));
      return Promise.all(
        imgs.map(img =>
          img.complete
            ? Promise.resolve()
            : typeof img.decode === 'function'
              ? img.decode().catch(() => {})
              : new Promise<void>(res => {
                  img.addEventListener('load', () => res(), { once: true });
                  img.addEventListener('error', () => res(), { once: true });
                })
        )
      );
    };

    const fonts = (document as { fonts?: { ready?: Promise<unknown> } }).fonts;
    const fontsReady = fonts?.ready ?? Promise.resolve();
    const timeout = new Promise<void>(res => {
      timer = setTimeout(res, SETTLE_TIMEOUT_MS) as unknown as number;
    });
    // フォント確定後に（コンテナが確実にマウントされた状態で）挿絵を待つ。上限で打ち切る
    Promise.race([fontsReady.catch(() => {}).then(() => waitImages()), timeout]).then(() => {
      if (!cancelled) reveal();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [enabled]);

  return { settled };
}
