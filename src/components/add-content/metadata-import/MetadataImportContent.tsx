import type { TagSuggestion } from '../../../services/api';
import type { ExtractedMetadata } from '../../../utils/fileMetadata/types';
import type {
  MetadataPatch,
  MetadataSelectionCreator,
  MetadataSelectionTag
} from '../../../utils/fileMetadata/applyMetadataImport';
import type { CurrentFormValues } from '../../../utils/fileMetadata/buildInitialSelection';
import type {
  CollectedDialogContext,
  CollectedImportConfirmation
} from '../../../utils/collected/collectedTypes';
import { ImportDialogHead } from './ImportDialogHead';
import { ImportDialogBody } from './ImportDialogBody';
import { ImportDialogTabbedBody } from './ImportDialogTabbedBody';
import { ImportArticleSlot } from './ImportArticleSlot';
import { useImportDialogTabs } from './useImportDialogTabs';
import { ImportReviewSection, type ImportReviewHandlers } from './ImportReviewSection';
import { ImportReadySection } from './ImportReadySection';
import { CollectedFooterSection } from './CollectedFooterSection';
import { ImportFooter } from './ImportFooter';
import { useImportDialogState } from './useImportDialogState';
import { useCollectedFilesDialogParts } from './useCollectedFilesDialogParts';
import {
  DEFAULT_COLLECTED_FILES_ENV,
  type CollectedFilesEnv
} from '../../../utils/collected/collectedFilesChoice';
import { sourceLabelOf } from './sourceLabels';

export interface MetadataImportCurrent extends CurrentFormValues {
  creators: MetadataSelectionCreator[];
  tags: MetadataSelectionTag[];
}

export interface MetadataImportContentProps {
  /** 解析できなかったときは null（作品形式だけを聞くダイアログになる） */
  metadata: ExtractedMetadata | null;
  target: 'main' | 'variant';
  current: MetadataImportCurrent;
  /** 拡張子を除いたファイル名。タイトルが自動入力値かどうかの判定に使う */
  autoTitle: string;
  /** 必須欄の呼び名。購入 = サークル か 作者（フォームの種類に従う）、定期購読・SNS = 作者 */
  primaryCreatorLabel: string;
  /** 日付欄の呼び名。購入 = 発売日、定期購読 = 公開日、SNS = 投稿日（releaseDateLabelOf） */
  releaseDateLabel: string;
  /** 出版社フィールドを持つページ（purchase）でのみ true */
  showPublisher: boolean;
  /** 必須欄（代表者）の現在値。欄を持たないページでは undefined */
  primaryEntityName?: string;
  /** いま選ばれている作品形式。クレジットの役割はここから導出する */
  contentTypeId: string;
  /** 作品形式の候補。2件以上あるときだけ選択欄を出す */
  contentTypeChoices?: { id: string; name: string }[];
  creatorTypes: { id: string; name: string }[];
  knownTags: TagSuggestion[];
  onOpenNewTag: (name: string) => void;
  onCancel: () => void;
  /** extras（覚える差分込み）は採録由来（collected あり）のときだけ付く */
  onConfirm: (patch: MetadataPatch, extras?: CollectedImportConfirmation) => void;
  /** 採録由来のときだけ。レーンの行・鍵の案内・対応を覚える・引き取りが出る */
  collected?: CollectedDialogContext;
  /** main スロットにファイルがあるか。採録由来で無ければ作品形式を求めない */
  hasMainFiles?: boolean;
  /** 採録の作品形式・レーティングの行が選べる id 一覧。空なら行を出さない */
  contentTypes?: { id: string; name: string }[];
  maturityRatings?: { id: string; name: string }[];
  /** 作品形式を変更できるページか（編集ページでアップロード済みなら false）。既定 true */
  canChangeContentType?: boolean;
  /** 束の選び方の環境（設定の優先順・差分の既定・既存の差分の数）。省略は出荷時の既定 */
  collectedFilesEnv?: CollectedFilesEnv;
}

export function MetadataImportContent({
  metadata,
  target,
  current,
  autoTitle,
  primaryCreatorLabel,
  releaseDateLabel,
  showPublisher,
  primaryEntityName,
  contentTypeId,
  contentTypeChoices = [],
  creatorTypes,
  knownTags,
  onOpenNewTag,
  onCancel,
  onConfirm,
  collected,
  hasMainFiles,
  contentTypes,
  maturityRatings,
  canChangeContentType,
  collectedFilesEnv
}: MetadataImportContentProps) {
  const state = useImportDialogState({
    metadata,
    contentTypeId,
    contentTypeChoices,
    creatorTypes,
    current,
    autoTitle,
    knownTags,
    target,
    primaryEntityName,
    primaryCreatorLabel,
    releaseDateLabel,
    showPublisher,
    collected,
    hasMainFiles,
    contentTypes,
    maturityRatings,
    canChangeContentType
  });

  const tabs = useImportDialogTabs();
  // 採録の作品ファイル（追加ページで添えられているときだけ。無ければどれも従来どおり）
  const filesParts = useCollectedFilesDialogParts({
    collected,
    extensionThumbnailUrl: metadata?.thumbnailUrl,
    hasMainFiles: hasMainFiles ?? false,
    // 作品形式の行で選んだ値（patch）を優先する。触っていない間は workFormat から解決した値が入る
    effectiveContentTypeId: state.patch.contentTypeId ?? state.contentTypeId,
    env: collectedFilesEnv ?? DEFAULT_COLLECTED_FILES_ENV,
    toggleAllCards: state.toggleAllCards,
    articleRefs: state.articleRefs,
    articleBodyChecked: state.readyCards.some((c) => c.key === 'articleBody' && c.checked),
    articleBody: collected ? metadata?.articleBody : undefined,
    onJumpToSet: tabs.jumpToSet
  });

  const reviewHandlers: ImportReviewHandlers = {
    onContentTypeChange: state.setContentTypeId,
    onRoleChange: state.setCreatorRole,
    onCreateTag: onOpenNewTag,
    onDismissTag: state.dismissTag,
    onTermChange: (termKind, id) =>
      termKind === 'workFormat' ? state.setContentTypeId(id) : state.setMaturityRatingId(id),
    onRequiredChange: (field, value, entityId) =>
      field === 'title'
        ? state.setRequiredTitle(value)
        : state.setRequiredPrimaryEntity({ id: entityId, name: value })
  };

  // ファイル由来は従来どおり 1 引数。extras は採録由来のときだけ意味を持つ
  const confirmExtras: CollectedImportConfirmation | undefined = collected
    ? {
        ...state.extras,
        ...filesParts.extras,
        aliasChanges: state.aliasChanges,
        termAliasChanges: state.termAliasChanges
      }
    : undefined;

  const sections = {
    review: (
      <ImportReviewSection
        rows={state.reviewRows}
        creatorTypes={creatorTypes}
        primaryEntityKind={
          showPublisher && current.primaryOwnerKind !== 'author' ? 'publisher' : 'creator'
        }
        contentTypeId={state.contentTypeId}
        handlers={reviewHandlers}
      />
    ),
    ready: (
      <ImportReadySection
        cards={state.readyCards}
        onToggle={state.toggleCard}
        onToggleAll={filesParts.onToggleAll}
        filesRow={filesParts.filesRow}
        thumbnailPick={filesParts.thumbnailPick}
        articleWarning={filesParts.articleWarning}
      />
    ),
    collected: collected ? (
      <CollectedFooterSection
        context={collected}
        aliasChanges={state.aliasChanges}
        creatorTypes={creatorTypes}
        termAliasChanges={state.termAliasChanges}
        contentTypes={contentTypes ?? []}
        maturityRatings={maturityRatings ?? []}
        extras={state.extras}
        onExtrasChange={state.setExtras}
      />
    ) : null
  };
  // 採録の記事本文があるときだけタブ版の本文にする（無ければ従来どおり）
  const articleBody = collected ? metadata?.articleBody : undefined;
  const articlePanel = articleBody ? (
    <ImportArticleSlot body={articleBody} sets={collected?.fileSets} article={filesParts.article} />
  ) : null;

  return (
    // 外枠は max-h ではなく h で固定する（81889ba2）。要確認が少ないと本文が中身ぶんに
    // 縮み、作者欄の候補リスト（absolute）が本文のスクロール領域に隠れて見切れるため
    <div className='@container flex h-[85vh] w-[min(56rem,90vw)] flex-col'>
      <ImportDialogHead
        title={state.headTitle}
        sourceLabel={sourceLabelOf(metadata, collected)}
        thumbnailUrl={filesParts.headThumbnailUrl}
        thumbnailChecked={state.selection?.thumbnail ?? false}
        contentTypeId={state.contentTypeId}
        onClose={onCancel}
      />

      {articlePanel === null ? (
        <ImportDialogBody {...sections} />
      ) : (
        <ImportDialogTabbedBody
          {...sections}
          article={articlePanel}
          tab={tabs.tab}
          articleSeen={tabs.articleSeen}
          articleWarn={(filesParts.article?.items.length ?? 0) > 0}
          onSelect={tabs.select}
        />
      )}

      <ImportFooter
        readyCount={state.readyCards.filter((c) => c.checked).length + filesParts.extraReadyCount}
        reviewCount={state.reviewRows.length}
        onCancel={onCancel}
        onConfirm={() =>
          collected ? onConfirm(state.patch, confirmExtras) : onConfirm(state.patch)
        }
      />
    </div>
  );
}
