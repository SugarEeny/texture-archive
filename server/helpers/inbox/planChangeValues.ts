// 変更点（PlanChange）の値の整形と「置き換えかどうか」の判定。planChanges の各部品が共有する。

import type { PlanChange } from './applyPlanTypes';

/** 表示用の日付（YYYY-MM-DD）。releaseDate は日付までしか意味を持たない */
export function dateLabel(value: string): string {
  return value.slice(0, 10);
}

/** 空文字（trim 後）を「値が無い」とみなす */
export function hasValue(value: string): boolean {
  return value.trim() !== '';
}

/** 金額の表示用文字列。3桁区切り + 通貨（例: 1,320 JPY） */
export function moneyLabel(price: number, currency: string): string {
  return `${price.toLocaleString('en-US')} ${currency}`;
}

/** 説明文の抜粋。長い本文をそのまま警告枠に出すと画面が壊れるので先頭で切る */
const DESCRIPTION_BEFORE_LENGTH = 80;
export function descriptionExcerpt(body: string): string {
  return body.length > DESCRIPTION_BEFORE_LENGTH
    ? `${body.slice(0, DESCRIPTION_BEFORE_LENGTH)}…`
    : body;
}

/**
 * `replaces` / `before` をまとめて作る。**上書きモードかつ現在値があるときだけ「置き換え」**。
 * 上書きモードでも現在値が空なら、それは空欄を埋めているだけ（`replaces: false`）
 */
export function replaceInfo(
  overwrite: boolean,
  current: string
): Pick<PlanChange, 'replaces' | 'before'> {
  if (!overwrite || !hasValue(current)) return { replaces: false };
  return { replaces: true, before: current };
}
