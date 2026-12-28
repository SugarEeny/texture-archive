import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import type { PlatformType } from '../../services/api';
import type { useFileSlots } from '../useFileSlots';
import { stripFileExtension } from '../../utils/fileUtils';
import { PURCHASE_CURRENCIES } from '../../utils/pricePreset';
import { applyCollectedFilesToSlots } from '../../utils/collected/applyCollectedFilesToSlots';
import { COLLECTED_FILE_KIND_LABELS } from '../../utils/collected/collectedFileSetView';
import { buildPricePreset } from '../../utils/collected/buildPricePreset';
import {
  toSlotCollectedFilesByKind,
  type ToSlotCollectedFilesFailureReason
} from '../../utils/collected/collectedFilesImport';
import { buildCollectedDialogFileSets } from '../../utils/collected/collectedFilesChoice';
import type { CollectedFilesImportRequest } from '../../utils/collected/collectedTypes';
import type {
  AddShellFormLike,
  AddShellPageLike
} from '../../components/add-content/AddContentShellTypes';
import type { MetadataImportFormBridge } from '../fileMetadata/metadataImportBridge';
import type { MetadataPatch } from '../../utils/fileMetadata/applyMetadataImport';
import { useCollectedImportParam } from './useCollectedImportParam';
import { useCollectedCandidate } from './useCollectedCandidate';
import { useInboxMainKindOrder } from './useInboxMainKindOrder';
import { useCollectedImportWiring } from './useCollectedImportWiring';
import { logger } from '../../utils/logger';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';

const MOD = 'collected/addWiring';

const EMPTY_PLATFORMS: { id: string; name: string; type: PlatformType }[] = [];
const EMPTY_CREATOR_TYPES: { id: string; name: string }[] = [];

/** 価格 preset の鍵。同じ値を続けて流しても「新しい取り込み」として写させる */
let presetSeq = 0;

/** `toSlotCollectedFilesByKind` の失敗理由 → 日本語の文言（取り込みの問題の一覧へ積む） */
const FILES_IMPORT_PROBLEM: Record<ToSlotCollectedFilesFailureReason, string> = {
  notFound: '作品ファイルが見つかりませんでした',
  setMismatch: '作品ファイルが新しく届いたため取り込めませんでした。もう一度開き直してください',
  imported: 'この作品ファイルは取り込み済みです',
  missing: '作品ファイルの一部が欠けているため取り込めませんでした'
};

interface Params {
  form: AddShellFormLike;
  files: Pick<ReturnType<typeof useFileSlots>, 'fileSlots' | 'updateSlot' | 'setFileSlots'>;
  page: Pick<AddShellPageLike, 'setAfterCreate'>;
  platformKind: PlatformType;
  /** 日付欄の呼び名。AddContentShell が platformKind から releaseDateLabelOf で 1 回だけ求めて渡す */
  releaseDateLabel: string;
  /** 採録由来の記事の下書きの反映先（useApplyCollectedDrafts） */
  onCollectedDrafts: (drafts: ArticleDraft[]) => void;
}

/**
 * 追加ページの採録配線を 1 つに束ねる: `?collected=` → 候補の取得 → 取り込みダイアログ → フォーム反映 →
 * 保存後の副作用（attach）を page.setAfterCreate に登録し、記事は下書きにする。AddContentShell から 1 行で呼ぶ。
 *
 * 追加ページには鍵一致もピッカーも無い（作品がまだ無い）。候補は URL の id だけから来る
 */
export function useAddCollectedWiring({
  form,
  files,
  page,
  platformKind,
  releaseDateLabel,
  onCollectedDrafts
}: Params) {
  const param = useCollectedImportParam();
  const platforms = form.masterData?.platforms ?? EMPTY_PLATFORMS;
  const candidate = useCollectedCandidate({
    collectedId: param.collectedId,
    platformType: platformKind,
    platforms,
    enabled: form.masterData !== null
  });

  const mainSlot = files.fileSlots.find((s) => s.type === 'main') ?? files.fileSlots[0];
  const mainSlotId = mainSlot?.id ?? 'main';
  const hasMainFiles = (mainSlot?.files.length ?? 0) > 0;
  const mainFileName = mainSlot?.files[0]?.name ?? mainSlot?.fileMetas?.[0]?.name;

  // サムネは main スロットの既存経路（thumbnailFile → 保存時に POST /thumbnail）へ乗せる
  const { updateSlot } = files;
  const setThumbnailFromFile = useCallback(
    (file: File, preview: string) =>
      updateSlot(mainSlotId, {
        thumbnailFile: file,
        thumbnailPreview: preview,
        isThumbnailManual: true
      }),
    [updateSlot, mainSlotId]
  );

  /**
   * ダイアログで取り込む束が確定したときに呼ばれる（extras.importPlan）。本体の束をメインスロットへ、
   * 本体以外の束を差分スロットへ、`applyCollectedFilesToSlots` で一度に当てる（何度当てても同じ結果）。
   * 詳細の取得は 1 回。**1 つの束だけ取り込めなくても残りは載せ**、その理由は 1 つの文字列にまとめて返す
   * （差分の理由には種類名を前置する）。本体なしで差分も無い（何も選ばない確定）ときは、詳細を取らずにこの採録の束だけを外す。
   * `clearSlotFiles` は使わない — それが呼ぶ `onSlotEmpty` は main の作品形式を空にしてしまい、
   * ダイアログが入れたばかりの作品形式を消してしまうため
   */
  const { setFileSlots } = files;
  const onImportFiles = useCallback(
    async ({
      collectedId,
      platformName,
      externalId,
      plan,
      sets
    }: CollectedFilesImportRequest): Promise<string | null> => {
      if (plan.main === null && plan.variants.length === 0) {
        // 何も選ばない確定: 詳細は取りに行かず、前回載せたこの採録の束だけを外す
        setFileSlots((prev) =>
          applyCollectedFilesToSlots(prev, { collectedId, main: null, variants: [] })
        );
        return null;
      }
      let detail;
      try {
        detail = await api.getCollectedFiles(collectedId);
      } catch (err) {
        logger.warn(MOD, '作品ファイルを取得できませんでした', { err });
        return '作品ファイルを取得できませんでした';
      }
      const problems: string[] = [];
      const slotFilesOf = (setId: number, prefix: string) => {
        const set = sets.find((s) => s.setId === setId);
        if (!set) {
          problems.push(prefix + FILES_IMPORT_PROBLEM.notFound);
          return null;
        }
        const result = toSlotCollectedFilesByKind(detail, {
          collectedId,
          setId,
          kind: set.kind,
          platformName,
          externalId
        });
        if (result.ok) return result.value;
        problems.push(prefix + FILES_IMPORT_PROBLEM[result.reason]);
        return null;
      };
      const main = plan.main === null ? null : slotFilesOf(plan.main, '');
      const variants = plan.variants.flatMap((v) => {
        const slotFiles = slotFilesOf(v.setId, `${COLLECTED_FILE_KIND_LABELS[v.kind].label}: `);
        return slotFiles
          ? [{ setId: v.setId, files: slotFiles, contentTypeId: v.contentTypeId }]
          : [];
      });
      setFileSlots((prev) => applyCollectedFilesToSlots(prev, { collectedId, main, variants }));
      return problems.length > 0 ? problems.join(' / ') : null;
    },
    [setFileSlots]
  );

  const bridge: MetadataImportFormBridge = {
    ...form,
    hasThumbnail: Boolean(mainSlot?.thumbnailPreview),
    hasDescription: false
    // 金額は setListPrice ではなく onApplied でまとめて流す（下記）
  };

  /**
   * 金額は PurchaseInfoSection のローカル state なので preset（鍵付き）で流す。購入ページだけが持つ。
   * **定価が選ばれていなくても購入価格は流す**ので、確定時に 1 回だけまとめて組む
   * （欄に見えている金額 = 記録される金額、を成立させるのが目的）
   */
  const { setPricePreset, setAllowEmptyMain, contentTypeId, setContentTypeId } = form;
  const candidateValue = candidate.candidate;
  // 束が無く記事本文だけの採録は、作品形式が未定なら「記事」を既定にする（人は後から変えられる）。
  // 共通の patch 生成（一括反映と共有）には入れず、追加ページのこの口だけで行う
  const defaultsToArticle = useCallback(
    (patch: MetadataPatch): boolean =>
      patch.articleBody !== undefined &&
      patch.contentTypeId === undefined &&
      !contentTypeId &&
      !hasMainFiles &&
      !!candidateValue &&
      buildCollectedDialogFileSets(
        candidateValue.collected.id,
        candidateValue.collected.fileSetGroups
      ).length === 0,
    [contentTypeId, hasMainFiles, candidateValue]
  );
  /** この取り込みで作品形式が「記事」になるか。なるなら本文は本体の下書きへ入れる（作品そのものが記事） */
  const articleAsMain = useCallback(
    (patch: MetadataPatch): boolean => {
      if (patch.articleBody === undefined) return false;
      if (patch.contentTypeId !== undefined) return patch.contentTypeId === 'article';
      return contentTypeId === 'article' || defaultsToArticle(patch);
    },
    [contentTypeId, defaultsToArticle]
  );
  const onApplied = useCallback(
    (patch: MetadataPatch) => {
      // 記事本文を選んだ取り込みだけ、作品ファイル無しでも保存できる（外して適用し直せば必須へ戻る）
      setAllowEmptyMain?.(patch.articleBody !== undefined);
      if (defaultsToArticle(patch)) setContentTypeId('article');
      if (!setPricePreset) return;
      const preset = buildPricePreset({
        key: ++presetSeq,
        listPrice: patch.listPrice,
        purchase: patch.purchase
      });
      if (!preset) return;
      setPricePreset(preset);
    },
    [setPricePreset, setAllowEmptyMain, setContentTypeId, defaultsToArticle]
  );

  const { clear } = param;
  const { clearCandidate } = candidate;
  const onCandidateConsumed = useCallback(() => {
    setAllowEmptyMain?.(false);
    clear();
    clearCandidate();
  }, [clear, clearCandidate, setAllowEmptyMain]);

  // 設定の優先順・差分の既定は採録の取り込み中だけ読む。既存の差分の数には、この採録が載せ済みの
  // 差分（当て直しで置き換わる）を含めない
  const candidateCollectedId = candidate.candidate?.collected.id ?? null;
  const existingVariantCount = files.fileSlots.filter(
    (s) =>
      s.type === 'variant' &&
      !(s.files.length === 0 && s.collectedFiles?.collectedId === candidateCollectedId)
  ).length;
  const collectedFilesEnv = useInboxMainKindOrder({
    enabled: candidateCollectedId !== null,
    existingVariantCount
  });

  // プランの候補は setPlanName を持つページ（定期購読）にだけ渡す。受け取れないページに行を出さない
  const hasPlanField = form.setPlanName !== undefined;
  const importCandidate = useMemo(
    () =>
      hasPlanField || !candidateValue?.planSuggestion
        ? candidateValue
        : { ...candidateValue, planSuggestion: null },
    [hasPlanField, candidateValue]
  );

  const wiring = useCollectedImportWiring({
    form: bridge,
    target: 'add',
    candidate: importCandidate,
    hasMainFiles,
    creatorTypes: form.masterData?.creatorTypes ?? EMPTY_CREATOR_TYPES,
    supportedCurrencies: PURCHASE_CURRENCIES,
    canSetListPrice: setPricePreset !== undefined,
    autoTitle: mainFileName ? stripFileExtension(mainFileName) : '',
    releaseDateLabel,
    setThumbnailFromFile,
    onCandidateConsumed,
    onApplied,
    contentTypes: form.masterData?.contentTypes,
    maturityRatings: form.masterData?.maturityRatings,
    // canChangeContentType は省略（既定 true。追加ページは常に変更できる）
    onImportFiles,
    collectedFilesEnv,
    onCollectedDrafts,
    articleAsMain
  });

  // 保存後: attach → 候補を手放す（失敗しても手放す。作品は保存済みで、紐付けは一覧から直せる）
  const { afterSave: runAfterSave, onSaved } = wiring;
  const afterSave = useCallback(
    async (contentId: number) => {
      try {
        return await runAfterSave(contentId);
      } finally {
        onSaved();
      }
    },
    [runAfterSave, onSaved]
  );

  // useAddPageBase は登録された関数を一回きりで取り出す。新しい候補が来たら登録し直す
  const { setAfterCreate } = page;
  const candidateId = candidate.candidate?.collected.id ?? null;
  useEffect(() => {
    if (!setAfterCreate || candidateId === null) return;
    setAfterCreate(afterSave);
    return () => setAfterCreate(null);
  }, [setAfterCreate, afterSave, candidateId]);

  // 候補の取得失敗は再取得の口が無いので、閉じたことを覚えて消す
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
    fileSets: wiring.fileSets,
    error: wiring.error ?? candidateError,
    clearError
  };
}
