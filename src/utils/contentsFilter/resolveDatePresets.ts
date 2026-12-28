import { datePresetRange, isDatePreset, type DatePreset, type YmdParts } from './datePresets';

export interface ResolvedDateParams {
  preset: DatePreset | null;
  from: string | null;
  to: string | null;
}

/**
 * URL の印（pdpreset / rdpreset）と from/to から、状態へ入れる値を決める。
 * 印が有効なら from/to は today 基準の日付へ直す（URL の from/to は無視）。
 * 未知の印は無視して from/to を使う。today は呼び出し側が渡す（レンダー中に new Date() を読まないため）。
 */
export function resolveDatePresetParams(
  presetRaw: string | null,
  fromRaw: string | null,
  toRaw: string | null,
  today: YmdParts
): ResolvedDateParams {
  if (isDatePreset(presetRaw)) {
    const { from, to } = datePresetRange(presetRaw, today);
    return { preset: presetRaw, from, to };
  }
  return { preset: null, from: fromRaw, to: toRaw };
}
