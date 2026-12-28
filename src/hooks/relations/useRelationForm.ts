import { useState } from 'react';
import {
  buildSubmission,
  resolveTarget,
  type RelationDialogMode,
  type RelationFormValues
} from './relationForm';
import type { RelationCandidate } from './relationCandidate';

const initialValues = (mode: RelationDialogMode): RelationFormValues => ({
  role: mode.type === 'add' ? (mode.initialRole ?? 'sequel') : mode.relation.role,
  note: mode.type === 'add' ? '' : (mode.relation.note ?? ''),
  source: 'library',
  selected: null,
  // 未所持の行の編集は、今の題名と URL から直し始める
  title: (mode.type === 'edit' && mode.relation.external?.title) || '',
  url: (mode.type === 'edit' && mode.relation.external?.url) || ''
});

/** 追加 / 編集 / 置き換えダイアログの入力状態と、そこから決まる確認文の相手・送る値 */
export function useRelationForm(mode: RelationDialogMode) {
  const [values, setValues] = useState(() => initialValues(mode));
  const set = <K extends keyof RelationFormValues>(key: K, value: RelationFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const target = resolveTarget(mode, values);
  // URL 登録は URL が揃う前でも、題名が入れば確認文を出す
  const typingUrl =
    (mode.type === 'add' && values.source === 'url') ||
    (mode.type === 'edit' && !!mode.relation.external);
  const partnerTitle = typingUrl
    ? values.title.trim()
    : (target?.work?.title ?? target?.external?.title ?? '');

  return {
    values,
    set,
    /** URL の一致から選んだ相手は、ライブラリ側の選択として扱う */
    selectFromLibrary: (selected: RelationCandidate) =>
      setValues((prev) => ({ ...prev, source: 'library', selected })),
    partnerTitle,
    partnerHasPage: !typingUrl && !!target?.work,
    submission: target ? buildSubmission(mode, values, target) : null
  };
}
