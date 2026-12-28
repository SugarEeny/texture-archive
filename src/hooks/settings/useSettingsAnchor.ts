/**
 * 責務: 設定画面の中身を、選んだ節の見出し（検索から来たときはその設定の行）までスクロールする。
 *       移動先（検索から来たときは設定の行、それ以外は節）をしばらく目立たせる。
 * 利用元: SettingsPanelView
 * 依存: SettingsSection の `id='settings-<id>'` / 設定の行の `data-setting='<項目名>'` /
 *       目立たせる見た目は index.css の `[data-setting-flash]`
 * 注意: 節の中身は後から読み込まれて高さが変わるので、DOM が変わるたびに合わせ直す。
 *       何秒で読み込み終わるかは決められないため時間では打ち切らず、利用者が触ったところで止める
 *       （スクロールを奪わない）。
 */
import { useEffect, type RefObject } from 'react';

export interface SettingsPlace {
  /** 移動先の節。null なら一番上 */
  anchorId: string | null;
  /** 目立たせる節。null なら目立たせない */
  flashId: string | null;
}

export interface SettingTarget {
  label: string;
  /** 条件がそろわず画面に出ていないときに、代わりに見せる設定 */
  shownBy?: string;
}

/** 見出しの上に残す余白（px） */
const TOP_GAP = 20;
/** 設定の行の上に残す余白（px）。どの節の設定かが分かるように、見出しが入るくらい空ける */
const SETTING_GAP = 96;
/** 目立たせる長さ（ms）。index.css の `setting-flash` と同じ（見せる 1.5 秒 + 消える 0.5 秒） */
const FLASH_MS = 2000;
const USER_INPUTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** 目立たせる。返り値を呼ぶとすぐに消す */
function flash(el: Element) {
  el.setAttribute('data-setting-flash', '');
  const clear = () => {
    clearTimeout(timer);
    el.removeAttribute('data-setting-flash');
  };
  const timer = setTimeout(clear, FLASH_MS);
  return clear;
}

/** `jump` は同じ項目をもう一度押したときにも移動するための印（押すたびに変わる） */
export function useSettingsAnchor(
  scrollerRef: RefObject<HTMLElement | null>,
  { anchorId, flashId }: SettingsPlace,
  setting: SettingTarget | null,
  jump: string
) {
  const label = setting?.label ?? null;
  const shownBy = setting?.shownBy ?? null;
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    // 一番上へ戻してから探す（設定の行がまだ読み込まれていない間は、一番上か節の見出しを見せる）
    scroller.scrollTop = 0;
    if (anchorId === null && flashId === null && label === null) return;

    const findRow = (name: string | null) =>
      name ? scroller.querySelector(`[data-setting="${CSS.escape(name)}"]`) : null;
    const findSection = (id: string | null) =>
      id ? scroller.querySelector(`#${CSS.escape(`settings-${id}`)}`) : null;
    let flashed: Element | null = null;
    let clearFlash: (() => void) | null = null;
    const show = (el: Element | null) => {
      if (!el || el === flashed) return;
      clearFlash?.();
      flashed = el;
      clearFlash = flash(el);
    };
    const align = () => {
      const row = findRow(label) || findRow(shownBy);
      show(row || findSection(flashId));
      const target = row || findSection(anchorId);
      if (!target) return;
      const delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTop += delta - (row ? SETTING_GAP : TOP_GAP);
    };
    align();

    const observer = new MutationObserver(align);
    observer.observe(scroller, { childList: true, subtree: true });
    const stop = () => {
      observer.disconnect();
      for (const type of USER_INPUTS) scroller.removeEventListener(type, stop);
    };
    for (const type of USER_INPUTS) scroller.addEventListener(type, stop, { passive: true });
    return () => {
      stop();
      clearFlash?.();
    };
  }, [scrollerRef, anchorId, flashId, label, shownBy, jump]);
}
