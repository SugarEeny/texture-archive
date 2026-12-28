import { useReducer, useMemo, useCallback, useState } from 'react';
import { isFieldVisible } from './fields';
import type { FieldDef } from './fields';

export type FieldValue = string | number | null;
export type FieldsState = Record<string, FieldValue>;
export type IconState = { iconFile: File | null; removeIcon: boolean };

export interface FormState {
  values: FieldsState;
  icons: Record<string, IconState>;
}

export interface FieldsStateApi {
  values: FieldsState;
  iconValues: Record<string, IconState>;
  setField: (key: string, value: FieldValue) => void;
  setIcon: (key: string, file: File | null) => void;
  isDirty: (key: string) => boolean;
  resetField: (key: string) => void;
  hasChanges: boolean;
  isValid: boolean;
  reset: () => void;
}

function buildInitials(fields: ReadonlyArray<FieldDef>, iv?: Record<string, unknown>): FieldsState {
  const out: FieldsState = {};
  for (const f of fields) {
    if (f.kind === 'iconPicker') continue;
    const raw = iv?.[f.key];
    if (raw !== undefined && raw !== null) {
      out[f.key] = String(raw);
    } else if (f.kind === 'select' || f.kind === 'searchableSelect') {
      // required は「利用者が選ぶ」意味なので既定値を入れない。
      // options はマスタの非同期取得後に組み立てられ、ここでは空配列のことがある。
      // 先頭を既定にすると「まだ何も選んでいないのに選ばれている」状態が作れてしまう
      out[f.key] = f.required ? '' : (f.options[0]?.value ?? '');
    } else {
      out[f.key] = '';
    }
  }
  return out;
}

function buildIconInitials(fields: ReadonlyArray<FieldDef>): Record<string, IconState> {
  return Object.fromEntries(
    fields
      .filter((f): f is Extract<FieldDef, { kind: 'iconPicker' }> => f.kind === 'iconPicker')
      .map((f) => [f.key, { iconFile: null, removeIcon: false }])
  );
}

type Action =
  | { type: 'SET'; key: string; value: FieldValue }
  | { type: 'RESET_FIELD'; key: string; value: FieldValue }
  | { type: 'RESET_ALL'; state: FieldsState };

function reducer(state: FieldsState, action: Action): FieldsState {
  if (action.type === 'SET') return { ...state, [action.key]: action.value };
  if (action.type === 'RESET_FIELD') return { ...state, [action.key]: action.value };
  return action.state;
}

export function useFieldsState(
  fields: ReadonlyArray<FieldDef>,
  initialValues?: Record<string, unknown>
): FieldsStateApi {
  // 初期値はマウント時に確定する安定値（useState の initializer で一度だけ構築）
  const [initials] = useState(() => buildInitials(fields, initialValues));
  const [values, dispatch] = useReducer(reducer, initials);
  const [iconValues, setIconValues] = useState<Record<string, IconState>>(() =>
    buildIconInitials(fields)
  );

  const setField = useCallback(
    (key: string, value: FieldValue) => dispatch({ type: 'SET', key, value }),
    []
  );

  const setIcon = useCallback((key: string, file: File | null) => {
    setIconValues((prev) => ({
      ...prev,
      [key]:
        file !== null ? { iconFile: file, removeIcon: false } : { iconFile: null, removeIcon: true }
    }));
  }, []);

  const isDirty = useCallback(
    (key: string) => {
      const field = fields.find((f) => f.key === key);
      if (field?.kind === 'iconPicker') {
        const icon = iconValues[key];
        return !!(icon?.iconFile || icon?.removeIcon);
      }
      return !!(initialValues && values[key] !== initials[key]);
    },
    [values, initialValues, iconValues, fields, initials]
  );

  const hasChanges = useMemo(
    () =>
      !initialValues ||
      fields.some((f) => {
        if (f.kind === 'iconPicker') {
          const icon = iconValues[f.key];
          return !!(icon?.iconFile || icon?.removeIcon);
        }
        return values[f.key] !== initials[f.key];
      }),
    [fields, values, initialValues, iconValues, initials]
  );

  const isValid = useMemo(
    () =>
      fields.every((f) => {
        if (!f.required || !isFieldVisible(f, values)) return true;
        if (f.kind === 'text' || f.kind === 'textarea')
          return String(values[f.key] ?? '').trim().length > 0;
        // パスワードは前後の空白も有効文字なので trim しない
        if (f.kind === 'password') return String(values[f.key] ?? '').length > 0;
        if (f.kind === 'number') {
          return f.minExclusive
            ? Number(values[f.key] ?? 0) > (f.min ?? 0)
            : String(values[f.key] ?? '') !== '';
        }
        // 日付入力は不完全な入力を空文字として返すので、非空 = YYYY-MM-DD が揃っている
        if (f.kind === 'date') return String(values[f.key] ?? '') !== '';
        // 既定値を入れていないので、未選択のまま保存させない
        if (f.kind === 'select' || f.kind === 'searchableSelect')
          return String(values[f.key] ?? '') !== '';
        if (f.kind === 'asyncSelect') return String(values[f.key] ?? '') !== '';
        return true;
      }),
    [fields, values]
  );

  const resetField = useCallback(
    (key: string) => {
      const field = fields.find((f) => f.key === key);
      if (field?.kind === 'iconPicker') {
        setIconValues((prev) => ({ ...prev, [key]: { iconFile: null, removeIcon: false } }));
      } else {
        dispatch({ type: 'RESET_FIELD', key, value: initials[key] ?? '' });
      }
    },
    [fields, initials]
  );

  const reset = useCallback(() => {
    dispatch({ type: 'RESET_ALL', state: buildInitials(fields, undefined) });
    setIconValues(buildIconInitials(fields));
  }, [fields]);

  return { values, iconValues, setField, setIcon, isDirty, resetField, hasChanges, isValid, reset };
}
