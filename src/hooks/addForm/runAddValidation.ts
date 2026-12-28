import type { FileSlot } from '../../utils/fileUtils';
import { isArticleContentType } from '../../utils/contentTypeGroups';
import type { MasterData } from '../../services/api';
import { validateVariantSlots } from './validateVariantSlots';

interface RunAddValidationParams {
  title: string;
  contentTypeId: string;
  extraErrors: Record<string, string>;
  fileSlots: FileSlot[];
  /** 渡すと、束を載せた差分の作品形式が束のファイルを受けられるかも検証する */
  masterData?: MasterData | null;
  requireMainSlot: boolean;
  setFormErrors: (errors: Record<string, string>) => void;
  setError: (msg: string | null) => void;
  setVariantErrors: (ids: Set<string>) => void;
  onValidationError?: () => void;
  onSlotError?: (slotId: string) => void;
}

export function runAddValidation({
  title,
  contentTypeId,
  extraErrors,
  fileSlots,
  masterData,
  requireMainSlot,
  setFormErrors,
  setError,
  setVariantErrors,
  onValidationError,
  onSlotError
}: RunAddValidationParams): boolean {
  const errors: Record<string, string> = {};
  if (!title.trim()) errors.title = 'タイトルは必須です';
  if (!contentTypeId) errors.category = '作品形式を選択してください';
  Object.assign(errors, extraErrors);
  setFormErrors(errors);

  if (Object.keys(errors).length > 0) {
    setError('入力内容に不備があります。赤枠の項目を確認してください。');
    onValidationError?.();
    return false;
  }

  // 作品形式「記事」はファイルを持たないので、本体スロットを必須にしない
  const result = validateVariantSlots(fileSlots, {
    requireMainSlot: requireMainSlot && !isArticleContentType(contentTypeId),
    masterData
  });
  if (!result.ok) {
    if (result.invalidVariantIds) setVariantErrors(new Set(result.invalidVariantIds));
    setError(result.error);
    onValidationError?.();
    if (result.slotId) onSlotError?.(result.slotId);
    return false;
  }

  return true;
}
