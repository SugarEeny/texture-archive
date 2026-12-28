/**
 * フォームエラーのうち、指定された fieldOrder に従って最初のエラーフィールドにスクロールする。
 *
 * @param formErrors エラーメッセージマップ (key: error field ID)
 * @param fieldOrder 優先順に並んだ error field ID リスト
 * @param fieldIdMap エラー field ID → 実際の DOM id のマッピング
 */
export function scrollToFirstError(
  formErrors: Record<string, string>,
  fieldOrder: string[],
  fieldIdMap: Record<string, string>
) {
  const key = fieldOrder.find((k) => formErrors[k]);
  if (key)
    document
      .getElementById(fieldIdMap[key])
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
