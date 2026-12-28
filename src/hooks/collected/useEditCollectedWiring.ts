import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PlatformType } from '../../services/api';
import type {
  EditShellFormLike,
  EditShellPageLike
} from '../../components/edit-content/EditContentShellTypes';
import type { MetadataImportFormBridge } from '../fileMetadata/metadataImportBridge';
import { PURCHASE_CURRENCIES } from '../../utils/pricePreset';
import type { MetadataPatch } from '../../utils/fileMetadata/applyMetadataImport';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import { useCollectedImportParam } from './useCollectedImportParam';
import { useCollectedCandidate } from './useCollectedCandidate';
import { useCollectedImportWiring } from './useCollectedImportWiring';

const NO_CURRENCIES: readonly string[] = [];
const noop = () => {};

interface Params {
  form: EditShellFormLike;
  page: Pick<EditShellPageLike, 'thumbnailPreview' | 'setThumbnail' | 'setAfterSave'>;
  platformTypeFilter: PlatformType;
  /** 作品形式のラジオが選べる候補。作品形式の変更可否（アップロード済み + 候補1つ）の判定に使う */
  compatibleContentTypes?: { id: string; name: string }[];
  /** 日付欄の呼び名。EditContentShell が platformTypeFilter から releaseDateLabelOf で 1 回だけ求めて渡す */
  releaseDateLabel: string;
  /** 採録由来の記事の下書きの反映先（useApplyCollectedDrafts） */
  onCollectedDrafts: (drafts: ArticleDraft[]) => void;
}

/**
 * 編集ページの採録配線を 1 つに束ねる。AddContentShell 側の useAddCollectedWiring と同型。
 *
 * 候補の来かたは 3 つ: ① `?collected=`（採録一覧の「既存作品へ」）は読込時に取得
 * ② 「採録から取り込む」を押したとき、作品に鍵があれば**同じ鍵の採録を一度だけ**探す（読込時には
 * 探さない — 紐付け済みの作品を開くたびにダイアログが出るのを避ける）③ 当たらなければ / 鍵が無ければ
 * ピッカーで人が選ぶ。保存後の副作用（attach）は page.setAfterSave に一回きりで登録し、記事は下書きにする
 */
export function useEditCollectedWiring({
  form,
  page,
  platformTypeFilter,
  compatibleContentTypes = [],
  releaseDateLabel,
  onCollectedDrafts
}: Params) {
  const param = useCollectedImportParam();
  const [requested, setRequested] = useState(false);
  // アップロード済み（path あり）かつ形式の候補が実質1つなら変更不可
  // （EditContentShellRightPanel の contentTypeLocked と同じ式）
  const canChangeContentType = form.content.path == null || compatibleContentTypes.length > 1;
  const isPurchase = platformTypeFilter === 'purchase';

  const { platformId, externalId } = form;
  // 作品の現在の鍵。両方揃っているときだけ「鍵」として扱う（片方だけでは突き合わせられない）。
  // externalId は型上 string だが、Shell を部分的に組むテストでは欠けるので空扱いにする
  const contentKey = useMemo(() => {
    const trimmed = (externalId ?? '').trim();
    return platformId !== '' && platformId !== undefined && trimmed !== ''
      ? { platformId, externalId: trimmed }
      : null;
  }, [platformId, externalId]);

  const candidate = useCollectedCandidate({
    collectedId: param.collectedId,
    contentKey,
    contentId: form.content.id,
    platformType: platformTypeFilter,
    platforms: form.masterData.platforms,
    enabled: param.collectedId !== null || requested
  });

  // 実フォーム（useEdit*Form）は creatorForm / tagForm を展開して持つ。型上は任意なので無い場合は no-op
  const bridge: MetadataImportFormBridge = {
    ...form,
    setCreators: form.setCreators ?? noop,
    setTags: form.setTags ?? noop,
    openNewTagDialog: form.openNewTagDialog ?? noop,
    hasThumbnail: Boolean(page.thumbnailPreview),
    hasDescription: candidate.candidate?.hasDescription ?? false,
    hasCollectedArticle: candidate.candidate?.hasCollectedArticle ?? null,
    hasListPrice: candidate.candidate?.hasListPrice ?? false
  };

  const { clear } = param;
  const { clearCandidate } = candidate;
  const onCandidateConsumed = useCallback(() => {
    clear();
    clearCandidate();
  }, [clear, clearCandidate]);

  const isArticleWork = form.content.contentTypeId === 'article';
  const articleAsMain = useCallback(
    (patch: MetadataPatch) => isArticleWork && patch.articleBody !== undefined,
    [isArticleWork]
  );

  const wiring = useCollectedImportWiring({
    form: bridge,
    target: 'edit',
    candidate: candidate.candidate,
    // 編集中の作品は既にファイルを持つ。作品形式はダイアログで聞かない
    hasMainFiles: true,
    existingKey: contentKey,
    creatorTypes: form.masterData.creatorTypes,
    // 編集ページに価格欄は無いが、購入プラットフォームなら保存後の副作用で定価を作れる
    supportedCurrencies: isPurchase ? PURCHASE_CURRENCIES : NO_CURRENCIES,
    canSetListPrice: isPurchase,
    releaseDateLabel,
    setThumbnailFromFile: page.setThumbnail,
    onCandidateConsumed,
    contentTypes: form.masterData.contentTypes,
    maturityRatings: form.masterData.maturityRatings,
    canChangeContentType,
    onCollectedDrafts,
    // 本体が記事の作品なら、採録の本文は本体の下書きへ（保存済みの本体があれば足されない: reducer の規則）
    articleAsMain
  });

  // 保存後: attach → 候補を手放す（失敗しても手放す。作品は保存済みで、紐付けは一覧から直せる）
  const { afterSave: runAfterSave, onSaved } = wiring;
  const afterSave = useCallback(
    async (contentId: number) => {
      try {
        await runAfterSave(contentId);
      } finally {
        onSaved();
      }
    },
    [runAfterSave, onSaved]
  );

  const { setAfterSave } = page;
  const candidateId = candidate.candidate?.collected.id ?? null;
  useEffect(() => {
    if (!setAfterSave || candidateId === null) return;
    setAfterSave(afterSave);
    return () => setAfterSave(null);
  }, [setAfterSave, afterSave, candidateId]);

  const { openPicker, closePicker, pick, isLoading } = candidate;
  const { openDialog } = wiring;
  const onImportClick = useCallback(() => {
    if (isLoading) return;
    if (candidate.candidate) {
      openDialog();
      return;
    }
    // 鍵一致の検索は一度だけ。当たればダイアログが自動で開き、外れればピッカーが開く
    if (contentKey && !requested) {
      setRequested(true);
      return;
    }
    openPicker();
  }, [isLoading, candidate.candidate, openDialog, contentKey, requested, openPicker]);

  const [dismissedCandidateError, setDismissedCandidateError] = useState<string | null>(null);
  const candidateError = candidate.error !== dismissedCandidateError ? candidate.error : null;
  const { clearError: clearWiringError } = wiring;
  const clearError = useCallback(() => {
    clearWiringError();
    setDismissedCandidateError(candidate.error);
  }, [clearWiringError, candidate.error]);

  return {
    banner: wiring.banner,
    dialogProps: wiring.dialogProps,
    pickerProps: {
      open: candidate.pickerOpen,
      onOpenChange: (open: boolean) => {
        if (!open) closePicker();
      },
      items: candidate.unlinked,
      onSelect: (id: number) => {
        void pick(id);
      }
    },
    headerAction: { label: '採録から取り込む', onClick: onImportClick, disabled: isLoading },
    error: wiring.error ?? candidateError,
    clearError
  };
}
