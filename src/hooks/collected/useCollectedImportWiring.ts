import { useCallback, useMemo, useRef, useState } from 'react';
import { api } from '../../services/api';
import type { CollectedResolved } from '../../services/api/inboxApi';
import type { CollectedFilesEnv } from '../../utils/collected/collectedFilesChoice';
import type { MetadataPatch } from '../../utils/fileMetadata/applyMetadataImport';
import type {
  CollectedFilesImportRequest,
  CollectedImportConfirmation
} from '../../utils/collected/collectedTypes';
import { applyArticleMainToPatch } from '../../utils/collected/applyArticleMainToPatch';
import { buildCollectedArticleDrafts } from '../../utils/collected/buildCollectedArticleDrafts';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import { withCollectedFilesDetail } from '../../utils/collected/withCollectedFilesDetail';
import { useCollectedFilesDetail } from './useCollectedFilesDetail';
import { toExtractedMetadata } from '../../utils/collected/toExtractedMetadata';
import { toRememberItems } from '../../utils/collected/buildRoleAliasChanges';
import { buildPayeeCreatorRemember } from '../../utils/collected/buildPayeeCreatorRemember';
import { buildSitePublisherRemember } from '../../utils/collected/buildSitePublisherRemember';
import { toTermRememberItems } from '../../utils/collected/buildTermAliasChanges';
import { collectedTitleOf } from '../../utils/collected/collectedRoutes';
import {
  runCollectedSideEffects,
  type CollectedSideEffectsInput,
  type CollectedSideEffectsResult
} from '../../services/collected/runCollectedSideEffects';
import { applyCollectedFilesAndThumbnail } from '../../services/collected/applyCollectedFilesAndThumbnail';
import {
  applyMetadataPatchToForm,
  ownerKindAfter,
  type MetadataImportFormBridge
} from '../fileMetadata/metadataImportBridge';
import type { MetadataImportDialogProps } from '../../components/add-content/metadata-import/MetadataImportDialog';
import { buildCollectedDialogProps } from './buildCollectedDialogProps';
import { logger } from '../../utils/logger';

const MOD = 'collected/importWiring';

/** 採録由来の下書きの key（手書きの `draft-N` と重ならない） */
let collectedDraftSeq = 0;
const newCollectedDraftKey = () => `collected-${(collectedDraftSeq += 1)}`;

type PendingSideEffects = Omit<CollectedSideEffectsInput, 'contentId'>;

export interface CollectedImportWiringParams {
  form: MetadataImportFormBridge;
  target: 'add' | 'edit';
  candidate: CollectedResolved | null;
  /** 編集ページ: 作品の現在の鍵（両方揃っているときだけ）。採録と違えばダイアログが警告する */
  existingKey?: { platformId: number; externalId: string } | null;
  /** main スロットにファイルがあるか。無ければダイアログは作品形式を聞かない */
  hasMainFiles: boolean;
  creatorTypes: { id: string; name: string }[];
  /** フォームの通貨 Select が持つ値。無い通貨の定価は載せない */
  supportedCurrencies: readonly string[];
  /** 定価欄を持つページか（購入の追加ページだけ） */
  canSetListPrice: boolean;
  /** ファイル名由来の自動タイトル（追加ページ）。無ければ '' */
  autoTitle?: string;
  /** 日付欄の呼び名。呼び出し側（プラットフォーム種別を持つ Shell）が releaseDateLabelOf で 1 回だけ求める */
  releaseDateLabel: string;
  /** サムネイル欄へ入れる口。持たないページでは省略（サムネ行は取り込んでも何も起きない） */
  setThumbnailFromFile?: (file: File, preview: string) => void;
  /** 候補を手放したとき（保存後 / 解除）。呼び出し側が candidate を null にする */
  onCandidateConsumed?: () => void;
  /**
   * ダイアログ確定でフォームへ当て終わった直後。**定価が選ばれていなくても必ず呼ぶ**ので、
   * 採録の購入価格のように「選択とは無関係に流し込むもの」はここで入れる
   */
  onApplied?: (patch: MetadataPatch) => void;
  /** 採録の作品形式・レーティングの行が選べる id 一覧。空なら行を出さない */
  contentTypes?: { id: string; name: string }[];
  maturityRatings?: { id: string; name: string }[];
  /** 作品形式を変更できるページか（編集ページでアップロード済みなら false）。既定 true */
  canChangeContentType?: boolean;
  /**
   * extras.importPlan があるときに呼ぶ。作品ファイル（束）をスロットへ載せる実処理は
   * 呼び出し側（useAddCollectedWiring）の責務。**サムネイルの取り込み（下記）より前に呼ぶ**
   * （作品ファイルを先に載せてからサムネイルを入れる）。戻り値は失敗時の日本語メッセージ
   * （成功なら null）。編集ページは渡さない — context.fileSets は追加ページのときだけ入るので
   * extras.importPlan も編集ページでは立たない
   */
  onImportFiles?: (request: CollectedFilesImportRequest) => Promise<string | null>;
  /** 束の選び方の環境（設定の優先順・差分の既定・既存の差分の数）。省略は出荷時の既定 */
  collectedFilesEnv?: CollectedFilesEnv;
  /**
   * 取り込み確定 / 採録の解除で、採録由来の記事の下書き（記事本文）を渡す。**空でも呼ぶ**
   * （再確定で外した下書きや解除で、人が触っていないものを消すため）。記事は保存前の下書きとして
   * 画面で編集でき、保存で一緒に作られる（保存後の副作用では作らない）
   */
  onCollectedDrafts?: (drafts: ArticleDraft[]) => void;
  /** 記事本文を本体の下書きにするか（作品形式が「記事」になる採録）。省略は子の記事の下書き */
  articleAsMain?: (patch: MetadataPatch) => boolean;
}

/**
 * 採録の候補（resolved）→ 取り込みダイアログ → フォーム反映 → 保存後の副作用、をつなぐ。
 * 追加 / 編集の両 Shell から 1 行で呼ぶ。
 *
 * - 自動オープンは candidate ごとに一度だけ（閉じたら開き直さない。バナーの「取り込む」で開く）。
 *   open は「候補があり、その id をまだ閉じていない」から導き、effect で setState しない
 * - 確定で bridge に流す。サムネは配信口 → File、対応表は**即時**に覚える（保存を待たない）
 * - 保存後の attach は afterSave(contentId) に持ち、**一回きり**（取り出して null にする）。
 *   記事（記事本文）は下書きとして onCollectedDrafts へ渡す
 */
export function useCollectedImportWiring({
  form,
  target,
  candidate,
  existingKey = null,
  hasMainFiles,
  creatorTypes,
  supportedCurrencies,
  canSetListPrice,
  autoTitle = '',
  releaseDateLabel,
  setThumbnailFromFile,
  onCandidateConsumed,
  onApplied,
  contentTypes,
  maturityRatings,
  canChangeContentType,
  onImportFiles,
  collectedFilesEnv,
  onCollectedDrafts,
  articleAsMain
}: CollectedImportWiringParams) {
  const [dismissedId, setDismissedId] = useState<number | null>(null);
  const [appliedId, setAppliedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef<PendingSideEffects | null>(null);

  const baseExtraction = useMemo(
    () =>
      candidate
        ? toExtractedMetadata(candidate, {
            target,
            supportedCurrencies,
            canSetListPrice,
            existingKey
          })
        : null,
    [candidate, target, supportedCurrencies, canSetListPrice, existingKey]
  );

  // 要約にはファイル名が無い（1 枚目が psd / clip か分からない）ので、追加ページは詳細で束を作り直す。
  // 取得中・失敗は要約ベースのまま
  const { detail: filesDetail } = useCollectedFilesDetail(
    target === 'add' ? (candidate?.collected.id ?? null) : null
  );
  const extraction = useMemo(
    () =>
      baseExtraction && filesDetail
        ? withCollectedFilesDetail(baseExtraction, filesDetail)
        : baseExtraction,
    [baseExtraction, filesDetail]
  );

  const collectedId = candidate?.collected.id ?? null;
  const open = collectedId !== null && dismissedId !== collectedId;
  const close = useCallback(() => setDismissedId(collectedId), [collectedId]);
  const openDialog = useCallback(() => setDismissedId(null), []);

  const applyPatch = useCallback(
    async (rawPatch: MetadataPatch, extras?: CollectedImportConfirmation) => {
      const context = extraction?.context;
      if (!context) return;
      // 記事本文を本体にして取り込むなら、確定時のパッチだけ作品形式を「記事」にそろえる
      // （ダイアログの state は触らない。触ると対応表に「→ 記事」を覚えてしまう）
      const articleMain = extras?.articleAsMain === true;
      const patch = articleMain ? applyArticleMainToPatch(rawPatch, form.contentTypeId) : rawPatch;
      // 採録は作品全体の欄へ入るので main 固定。variant は無く updateSlot は呼ばれない
      applyMetadataPatchToForm({
        form,
        patch,
        target: 'main',
        slotId: 'main',
        updateSlot: () => {}
      });
      onApplied?.(patch);
      pendingRef.current = {
        collected: { platform: context.platformName, externalId: context.externalId },
        // 人が購入の行を選んだときだけ。外していれば購入価格はどこにも記録されない
        recordPurchase: patch.purchase !== undefined,
        // 追加ページは onApplied がフォームの価格欄へ入れるので、副作用には渡さない
        // （二重に作らないため）。編集ページには価格欄が無いので、ここで保存後に作る
        listPrice: target === 'edit' ? patch.listPrice : undefined,
        hasListPrice: context.hasListPrice,
        // 購入価格も同じ理由。編集ページには価格欄が無いので、ここが書き手になる
        purchasePrice: target === 'edit' ? patch.purchase : undefined,
        hasPaidPrice: context.hasPaidPrice
      };
      // 記事本文は保存前の下書きにする。出所（URL・題名・公開日）は採録から引く
      onCollectedDrafts?.(
        candidate
          ? buildCollectedArticleDrafts({
              collected: candidate.collected,
              articleBody: patch.articleBody,
              newKey: newCollectedDraftKey,
              // 束を扱う確定（importPlan あり）は、ダイアログで選んだ本体が正。無ければ従来の判定
              asMain: extras?.importPlan ? articleMain : (articleAsMain?.(patch) ?? false)
            })
          : []
      );
      setDismissedId(context.collectedId);
      setAppliedId(context.collectedId);

      const problems = await applyCollectedFilesAndThumbnail({
        patch,
        context,
        extras,
        onImportFiles,
        setThumbnailFromFile
      });
      // 対応表は付随機能。覚えられなくても取り込み自体は止めない
      if (extras?.rememberAliases && extras.aliasChanges.length > 0) {
        try {
          await api.rememberRoleAliases(toRememberItems(extras.aliasChanges, context.platformId));
        } catch (err) {
          logger.warn(MOD, '役割の対応を覚えられませんでした', { err });
          problems.push('役割の対応を覚えられませんでした（取り込みは続けます）');
        }
      }
      if (extras?.rememberAliases && extras.termAliasChanges.length > 0) {
        try {
          await api.rememberTermAliases(
            toTermRememberItems(extras.termAliasChanges, context.platformId)
          );
        } catch (err) {
          logger.warn(MOD, '作品形式・レーティングの対応を覚えられませんでした', { err });
          problems.push('作品形式・レーティングの対応を覚えられませんでした（取り込みは続けます）');
        }
      }
      // 人が確定した作者を、サイト上の ID の対応表へ。これも付随機能（失敗しても取り込みは続ける）
      const payeeRemember = buildPayeeCreatorRemember({
        platformId: context.platformId,
        externalId: candidate?.collected.payload.primaryCreatorExternalId,
        rememberAliases: extras?.rememberAliases ?? false,
        entityKind: ownerKindAfter(form, patch),
        patch,
        currentAuthorId: form.purchaseAuthorId ?? form.authorId ?? null,
        resolvedPrimary: candidate?.resolved.primaryCreator ?? null
      });
      if (payeeRemember) {
        try {
          await api.rememberPayeeCreator(payeeRemember);
        } catch (err) {
          logger.warn(MOD, '作者の対応を覚えられませんでした', { err });
          problems.push('作者の対応を覚えられませんでした（取り込みは続けます）');
        }
      }
      // 購入ページで確定したサークルも同じ（§21）。こちらは出版社の欄で、作者の対応とは排他
      const publisherRemember = buildSitePublisherRemember({
        platformId: context.platformId,
        externalId: candidate?.collected.payload.publisherExternalId,
        rememberAliases: extras?.rememberAliases ?? false,
        entityKind: ownerKindAfter(form, patch),
        patch,
        currentPublisherId: form.publisherId ?? null,
        resolvedPublisher: candidate?.resolved.publisher ?? null
      });
      if (publisherRemember) {
        try {
          await api.rememberSitePublisher(publisherRemember);
        } catch (err) {
          logger.warn(MOD, 'サークルの対応を覚えられませんでした', { err });
          problems.push('パブリッシャーの対応を覚えられませんでした（取り込みは続けます）');
        }
      }
      setError(problems.length > 0 ? problems.join(' / ') : null);
    },
    [
      extraction,
      candidate,
      form,
      setThumbnailFromFile,
      onApplied,
      target,
      onImportFiles,
      onCollectedDrafts,
      articleAsMain
    ]
  );

  /** 保存後に一回だけ。失敗しても再実行しない（作品は保存済みで、紐付けは一覧の「既存作品へ」から直せる） */
  const afterSave = useCallback(
    async (contentId: number): Promise<CollectedSideEffectsResult | null> => {
      const pending = pendingRef.current;
      if (!pending) return null;
      pendingRef.current = null;
      return runCollectedSideEffects({ contentId, ...pending });
    },
    []
  );

  const discard = useCallback(() => {
    pendingRef.current = null;
    setAppliedId(null);
    onCandidateConsumed?.();
  }, [onCandidateConsumed]);

  /** 保存が成功したら候補を手放す（続けて別作品を登録したとき同じ鍵で attach しない） */
  const onSaved = discard;
  const dismiss = useCallback(() => {
    discard();
    setDismissedId(collectedId);
    // 採録を外す: 人が触っていない採録由来の下書きは消す（編集済みは残る）
    onCollectedDrafts?.([]);
  }, [discard, collectedId, onCollectedDrafts]);

  const clearError = useCallback(() => setError(null), []);

  // 閉包（applyPatch は pendingRef を持つ）は関数呼び出しへ渡さず、ここで足す（react-hooks/refs）
  const dialogProps: MetadataImportDialogProps = {
    ...buildCollectedDialogProps({
      form,
      extraction,
      open,
      hasMainFiles,
      creatorTypes,
      autoTitle,
      releaseDateLabel,
      contentTypes,
      maturityRatings,
      canChangeContentType,
      collectedFilesEnv
    }),
    onCancel: close,
    onConfirm: (patch, extras) => {
      void applyPatch(patch, extras);
    }
  };

  return {
    dialogProps,
    open,
    openDialog,
    close,
    applyPatch,
    afterSave,
    onSaved,
    /** 採録の束（追加ページのみ）。エディタのプレビューが採録の参照を描くのに使う */
    fileSets: extraction?.context.fileSets,
    banner: candidate
      ? {
          title: collectedTitleOf(candidate.collected),
          applied: appliedId === collectedId,
          onImport: openDialog,
          onDismiss: dismiss
        }
      : null,
    error,
    clearError
  };
}
