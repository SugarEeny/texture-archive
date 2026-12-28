/**
 * マスタの使用件数から「削除できない理由」の文を作る。削除できるなら undefined。
 *
 * 使用中のマスタは削除できない（サーバも 409）ので、ダイアログの削除ボタンを無効化して
 * 理由を見せるのに使う。
 *
 * @param usageCount 使用件数。undefined はゲートなし（タグのように使用中でも削除できるマスタ）、
 *   0 以下は未使用として理由なし
 * @param unit 使用している側の数え方。既定は「コンテンツ」。タグカテゴリは使われ方が違い
 *   「N件のタグで使用中」になるので `'タグ'` を渡す
 */
export function masterDeleteReason(
  usageCount: number | undefined,
  unit: string = '作品'
): string | undefined {
  if (usageCount === undefined || !(usageCount > 0)) return undefined;
  return `${usageCount}件の${unit}で使用中のため削除できません`;
}
