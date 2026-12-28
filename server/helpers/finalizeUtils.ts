/**
 * スロットインデックスとスロット固有のcontentTypeIdからスロットのcontentTypeIdを解決する。
 * スロット0（メイン）はメインのcontentTypeIdを返す。
 * バリアントはスロット固有のcontentTypeIdを優先し、なければメインのcontentTypeIdを返す。
 */
export function resolveSlotContentTypeId(
  slotIndex: number,
  slotContentTypeId: string | undefined,
  mainContentTypeId: string | undefined
): string | undefined {
  if (slotIndex === 0) return mainContentTypeId;
  return slotContentTypeId || mainContentTypeId;
}

/**
 * contentTypeIdに基づいてcbz自動変換が必要かどうかを返す。
 * manga/cg の場合のみ true。
 */
export function shouldAutoArchive(contentTypeId: string | undefined): boolean {
  return ['manga', 'cg'].includes(contentTypeId ?? '');
}
