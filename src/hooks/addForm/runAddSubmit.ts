import type { CreatePriceRecordInput } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';
import type { useUploadQueue } from '../useUploadQueue';
import { buildCommonBody } from './buildCommonBody';
import { submitContent, type BeforeEnqueue } from './submitContent';
import type { RelationDraft } from '../relations/relationDrafts';

interface RunAddSubmitParams {
  validate: (fileSlots: FileSlot[], onValidationError?: () => void) => boolean;
  isSubmitting: boolean;
  setIsSubmitting: (v: boolean) => void;
  setError: (msg: string | null) => void;
  title: string;
  score: number | null;
  volNumber?: number | null;
  seriesName?: string;
  contentTypeId: string;
  maturityRatingId: string;
  platformId: number | '';
  externalId?: string;
  url?: string;
  description?: string;
  releaseDate: string;
  creators: { id: number | null; name: string; roleId: string }[];
  tags: { id: number | null; name: string }[];
  relations?: RelationDraft[];
  fileSlots: FileSlot[];
  thumbnailBlob?: Blob | null;
  priceInputs?: CreatePriceRecordInput[];
  beforeSubmit?: () => Promise<unknown>;
  buildPlatformSection: (pre?: unknown) => Record<string, unknown>;
  enqueueUpload: ReturnType<typeof useUploadQueue>['enqueueUpload'];
  beforeEnqueue?: BeforeEnqueue;
  onValidationError?: () => void;
  /** 作成された作品の id を受け取る。保存後の副作用（採録の紐付け等）を含むので完了まで待つ */
  onSuccess?: (id: number) => void | Promise<void>;
  refreshMasterData?: () => void | Promise<void>;
}

export async function runAddSubmit({
  validate,
  isSubmitting,
  setIsSubmitting,
  setError,
  title,
  score,
  volNumber,
  seriesName,
  contentTypeId,
  maturityRatingId,
  platformId,
  externalId,
  url,
  description,
  releaseDate,
  creators,
  tags,
  relations,
  fileSlots,
  thumbnailBlob,
  priceInputs,
  beforeSubmit,
  buildPlatformSection,
  enqueueUpload,
  beforeEnqueue,
  onValidationError,
  onSuccess,
  refreshMasterData
}: RunAddSubmitParams): Promise<void> {
  if (!validate(fileSlots, onValidationError)) return;
  if (isSubmitting) return;

  setIsSubmitting(true);
  setError(null);

  try {
    const pre = beforeSubmit ? await beforeSubmit() : undefined;
    const platformSection = buildPlatformSection(pre);
    const trimmedTitle = title.trim();

    const body = buildCommonBody({
      title: trimmedTitle,
      score,
      volNumber,
      seriesName,
      contentTypeId,
      maturityRatingId,
      platformId,
      externalId,
      url,
      description,
      releaseDate,
      fileSlots,
      creators,
      tags,
      relations,
      platformSection
    });

    const result = await submitContent({
      body,
      thumbnailBlob,
      priceInputs,
      fileSlots,
      contentTitle: trimmedTitle,
      contentTypeId: contentTypeId || null,
      enqueueUpload,
      beforeEnqueue
    });

    if (!result.success) {
      setError(result.error);
      return;
    }
    await refreshMasterData?.();
    // try の中で待つ: 副作用の失敗も setError に落ち、finally が送信中を解く
    await onSuccess?.(result.id);
  } catch (err) {
    setError(err instanceof Error ? err.message : 'エラーが発生しました');
  } finally {
    setIsSubmitting(false);
  }
}
