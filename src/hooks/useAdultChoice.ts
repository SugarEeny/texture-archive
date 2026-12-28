import { useState } from 'react';

export type AdultChoiceValue = 'unset' | 'no' | 'yes';

export interface AdultChoiceApi {
  value: AdultChoiceValue;
  setValue: (value: AdultChoiceValue) => void;
  /** 成人向けしか触っていなくても保存できるようにするための dirty（ダイアログの hasChanges へ合流） */
  isDirty: boolean;
  /**
   * 保存 body へ合流させる成人向け。**未変更なら undefined**。
   * 省略するとサーバーは現状を維持する（開いている間に取り込みが埋めた値を潰さない）。
   */
  submitAdult: boolean | null | undefined;
  /** 送信成功後に初期状態へ戻す */
  resetAfterSubmit: () => void;
}

function toChoice(adult: boolean | null): AdultChoiceValue {
  return adult === null ? 'unset' : adult ? 'yes' : 'no';
}

function toAdult(value: AdultChoiceValue): boolean | null {
  return value === 'unset' ? null : value === 'yes';
}

/**
 * クリエイター編集ダイアログの成人向け 3 択の状態。
 * 初期値はマウント時に確定する（編集ダイアログは対象ごとに key で作り直される前提）。
 */
export function useAdultChoice(initial: boolean | null = null): AdultChoiceApi {
  const [initialValue] = useState(() => toChoice(initial));
  const [value, setValue] = useState<AdultChoiceValue>(initialValue);
  const isDirty = value !== initialValue;

  return {
    value,
    setValue,
    isDirty,
    submitAdult: isDirty ? toAdult(value) : undefined,
    resetAfterSubmit: () => setValue(initialValue)
  };
}
