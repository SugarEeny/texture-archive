/**
 * 責務: 記事ビューアーから作品のビューアーへ移って戻った（POP）とき、押したリンクの位置へスクロールを戻す。
 * 利用元: ArticleViewerBody（rememberArticleScroll は関連作品メニューからの離脱にも使う）
 * 依存: react-router-dom（useLocation / useNavigationType）/ スクロール容器内の `[data-ta-viewer-link]`
 * 注意:
 *   - 記録は click の capture で取る（容器内の何番目のリンクか・容器上端からの見かけの位置・click 時の scrollTop）。
 *     鍵は location.key。モジュール内 Map（上限 20 件）だけに置き、Storage には書かない。
 *   - 画像は lazy で高さが後から伸びるため、一発書きにしない。毎フレーム「記録と同じ見かけの位置」に
 *     なっているかを測り、ずれていれば書き直す（書いた値は次フレームの測定で読み戻して確かめる =
 *     iOS WebKit が黙って落とした書き込みも再試行される）。目標は 0..最大スクロール量にクランプする。
 *   - 終了条件: ずれの無いフレームが STABLE_FRAMES 続いた / 合計 MAX_FRAMES フレームに達した /
 *     ユーザー操作（touchstart / wheel / pointerdown / keydown）。終了したら記録を消す。
 *   - 復元中は restoringRef が true。useHideOnScrollDown の suspendRef に渡すと、書き込み由来の
 *     scroll で浮遊バーが点滅しない。
 *   - 要素が見つからない（本文が変わった等）ときは click 時の scrollTop をクランプして書く。
 */
import { useEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const LINK_SELECTOR = '[data-ta-viewer-link]';
const MAX_RECORDS = 20;
/** ずれの無いフレームがこれだけ続いたら終える（約 0.25 秒） */
const STABLE_FRAMES = 15;
/** どんな場合もここで打ち切る（約 2 秒） */
const MAX_FRAMES = 120;
const TOLERANCE = 1;
const USER_EVENTS = ['touchstart', 'wheel', 'pointerdown'] as const;

interface ScrollRecord {
  index: number;
  /** リンクの上端の、容器上端からの見かけの位置 */
  top: number;
  scrollTop: number;
}

const records = new Map<string, ScrollRecord>();

function remember(key: string, rec: ScrollRecord) {
  records.delete(key);
  records.set(key, rec);
  if (records.size > MAX_RECORDS) {
    const oldest = records.keys().next().value;
    if (oldest !== undefined) records.delete(oldest);
  }
}

/**
 * 本文のリンクを押さずに記事を離れる（関連作品メニュー）ときに、今の位置を残す。
 * 鍵は離れる側の location.key。リンクを持たない記録なので scrollTop をそのまま書き戻す
 */
export function rememberArticleScroll(key: string, scrollTop: number) {
  remember(key, { index: -1, top: 0, scrollTop });
}

/** テスト専用 */
export function resetArticleScrollRestoreForTest() {
  records.clear();
}

/** 記録に合わせるための目標 scrollTop（クランプ済み） */
function targetScrollTop(el: HTMLElement, rec: ScrollRecord): number {
  const max = Math.max(0, el.scrollHeight - el.clientHeight);
  const link = el.querySelectorAll(LINK_SELECTOR)[rec.index];
  const raw = link
    ? el.scrollTop + (link.getBoundingClientRect().top - el.getBoundingClientRect().top) - rec.top
    : rec.scrollTop;
  return Math.min(Math.max(raw, 0), max);
}

export function useArticleScrollRestore(
  scrollRef: RefObject<HTMLElement | null>,
  ready: boolean,
  restoringRef: { current: boolean }
): void {
  const { key } = useLocation();
  const navType = useNavigationType();
  const restoreKey = ready && navType === 'POP' ? key : null;
  const keyRef = useRef(key);
  keyRef.current = key;

  // 記録: 押したビューアーリンクの位置
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest(LINK_SELECTOR) : null;
      if (!link) return;
      const index = Array.from(el.querySelectorAll(LINK_SELECTOR)).indexOf(link);
      if (index < 0) return;
      remember(keyRef.current, {
        index,
        top: link.getBoundingClientRect().top - el.getBoundingClientRect().top,
        scrollTop: el.scrollTop
      });
    };
    el.addEventListener('click', onClick, true);
    return () => el.removeEventListener('click', onClick, true);
  }, [scrollRef]);

  // 復元: 本文が描けた後、レイアウトが落ち着くまで合わせ直す
  useEffect(() => {
    const el = scrollRef.current;
    const rec = restoreKey !== null ? records.get(restoreKey) : undefined;
    if (!el || restoreKey === null || !rec) return;

    let frame = 0;
    let stable = 0;
    let raf = 0;
    restoringRef.current = true;

    const stop = (consumed: boolean) => {
      cancelAnimationFrame(raf);
      for (const t of USER_EVENTS) el.removeEventListener(t, onUser);
      window.removeEventListener('keydown', onUser);
      restoringRef.current = false;
      if (consumed) records.delete(restoreKey);
    };
    const onUser = () => stop(true);
    for (const t of USER_EVENTS) el.addEventListener(t, onUser, { passive: true });
    window.addEventListener('keydown', onUser);

    const tick = () => {
      frame++;
      const target = targetScrollTop(el, rec);
      if (Math.abs(el.scrollTop - target) > TOLERANCE) {
        el.scrollTop = target;
        stable = 0;
      } else {
        stable++;
      }
      if (stable >= STABLE_FRAMES || frame >= MAX_FRAMES) stop(true);
      else raf = requestAnimationFrame(tick);
    };
    tick();

    // 再実行・アンマウントでは記録を残す（StrictMode の二重実行で消さない）
    return () => stop(false);
  }, [scrollRef, restoreKey, restoringRef]);
}
