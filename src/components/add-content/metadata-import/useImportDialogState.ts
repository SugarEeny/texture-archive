import { useMemo, useState } from 'react';
import type { TagSuggestion } from '../../../services/api';
import type { ExtractedMetadata } from '../../../utils/fileMetadata/types';
import type { MetadataSelection } from '../../../utils/fileMetadata/applyMetadataImport';
import { buildInitialSelection } from '../../../utils/fileMetadata/buildInitialSelection';
import { resolveCreatorRoles } from '../../../utils/fileMetadata/resolveCreatorRoles';
import { buildImportPatch } from '../../../utils/fileMetadata/buildImportPatch';
import {
  missingRequiredFields,
  type RequiredFieldId
} from '../../../utils/fileMetadata/importDialogGate';
import { buildReviewRows } from '../../../utils/fileMetadata/buildReviewRows';
import { articleRefLimitsOf } from '../../../utils/collected/collectedFilesImport';
import { listCollectedRefs } from '../../../utils/collected/articleRefFate';
import { buildReadyCards, type ReadyCard } from '../../../utils/fileMetadata/buildReadyCards';
import type {
  CollectedDialogContext,
  CollectedImportExtras
} from '../../../utils/collected/collectedTypes';
import type { MetadataImportCurrent } from './MetadataImportContent';
import { useCollectedSelectionState } from './useCollectedSelectionState';

interface Params {
  metadata: ExtractedMetadata | null;
  /** フォームの現在値。ラジオの既定選択でもある */
  contentTypeId: string;
  /** 作品形式の候補。2件以上あるときだけ要確認の選択行を出す */
  contentTypeChoices: { id: string; name: string }[];
  creatorTypes: { id: string; name: string }[];
  current: MetadataImportCurrent;
  autoTitle: string;
  knownTags: TagSuggestion[];
  target: 'main' | 'variant';
  /** 必須欄を持たないページでは undefined（＝求めない） */
  primaryEntityName?: string;
  /** 必須欄（代表者）の呼び名。購入 = サークル / 作者、他 = 作者 */
  primaryCreatorLabel: string;
  /** releaseDate カードの呼び名。プラットフォーム種別ごとに決まる（releaseDateLabelOf） */
  releaseDateLabel: string;
  /** 出版社欄を持つページ（購入）でのみ true。primaryCreator / publisher の1行化に使う */
  showPublisher: boolean;
  /** 採録由来のときだけ。対応を覚える差分と extras はこれがあるときだけ意味を持つ */
  collected?: CollectedDialogContext;
  /**
   * main スロットにファイルがあるか（呼び出し側が渡す）。採録由来で無ければ作品形式を求めない
   * （形式はファイル投下時の自動判定に任せ、ダイアログを 2 回出さない）
   */
  hasMainFiles?: boolean;
  /** 採録の作品形式・レーティングの行が選べる id 一覧。空なら行を出さない */
  contentTypes?: { id: string; name: string }[];
  maturityRatings?: { id: string; name: string }[];
  /**
   * 作品形式を変更できるページか（編集ページでアップロード済みなら false）。既定 true。
   * false のときは採録の作品形式行を出さない（変更不可の欄を選ばせない）
   */
  canChangeContentType?: boolean;
}

/**
 * 取り込みダイアログの状態。
 *
 * クレジットの役割は state に持たず、作品形式から毎回導出する。ユーザーが行ごとに
 * 変えた分だけを上書きとして覚えるので、形式を切り替えると触っていない行だけが追従する。
 * 採録由来だけが持つ「選択の算出」（作品形式・レーティングの行 / 覚える差分）は
 * useCollectedSelectionState に切り出してある。「要確認」「そのまま入る」の行そのもの
 * （buildReviewRows / buildReadyCards の呼び出し）もここに寄せ、MetadataImportContent は
 * ハンドラの束ねだけにする（300行の目安に近づいていたら分割検討）。
 */
export function useImportDialogState({
  metadata,
  contentTypeId: currentContentTypeId,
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
  contentTypes = [],
  maturityRatings = [],
  canChangeContentType = true
}: Params) {
  const creatorTypeIds = creatorTypes.map((ct) => ct.id);

  const [contentTypeId, setContentTypeId] = useState(currentContentTypeId);
  // 初回計算だけ別に保持する。「取り込む」を全部外したあとで戻すときの復元元にする
  // （tags は外すと配列ごと空にするので、単純な再チェックでは戻せない）
  const [initialSelection] = useState<MetadataSelection | null>(() =>
    metadata
      ? buildInitialSelection(metadata, current, {
          autoTitle,
          knownTags,
          creatorTypeIds,
          contentTypeId: currentContentTypeId,
          showPublisher
        })
      : null
  );
  const [selection, setSelection] = useState<MetadataSelection | null>(initialSelection);
  const [roleOverrides, setRoleOverrides] = useState<(string | null)[]>(() =>
    (metadata?.creators ?? []).map(() => null)
  );
  const [dismissedTagNames, setDismissedTagNames] = useState<string[]>([]);
  const [extras, setExtras] = useState<CollectedImportExtras>({
    rememberAliases: true
  });
  const [requiredTitle, setRequiredTitle] = useState<string | undefined>(undefined);
  const [requiredPrimaryEntity, setRequiredPrimaryEntity] = useState<
    { id: number | null; name: string } | undefined
  >(undefined);

  const derivedRoles = metadata ? resolveCreatorRoles(metadata, contentTypeId, creatorTypeIds) : [];
  const creatorRoles = derivedRoles.map((role, i) => roleOverrides[i] ?? role);

  const update = <K extends keyof MetadataSelection>(key: K, value: MetadataSelection[K]) =>
    setSelection((prev) => (prev ? { ...prev, [key]: value } : prev));

  /** 役割を選んだ行は、その場で取り込み対象に入れる（未割当のままではチェックする意味が無い） */
  const setCreatorRole = (index: number, role: string) => {
    setRoleOverrides((prev) => prev.map((v, i) => (i === index ? role : v)));
    setSelection((prev) =>
      prev ? { ...prev, creators: prev.creators.map((c, i) => (i === index ? true : c)) } : prev
    );
  };

  const dismissTag = (name: string) =>
    setDismissedTagNames((prev) => (prev.includes(name) ? prev : [...prev, name]));

  const {
    aliasChanges,
    termAliasChanges,
    workFormatRow,
    maturityRatingRow,
    maturityRatingOverride,
    setMaturityRatingOverride
  } = useCollectedSelectionState({
    metadata,
    collected,
    selection,
    creatorRoles,
    contentTypeId,
    currentContentTypeId,
    contentTypes,
    maturityRatings,
    canChangeContentType
  });

  /** レーティングには作品形式のような共有ラジオが無いので、値と取り込みチェックを一緒に立てる */
  const setMaturityRatingId = (id: string) => {
    setMaturityRatingOverride(id);
    update('maturityRating', true);
  };

  const patch = buildImportPatch({
    metadata,
    state: {
      contentTypeId,
      selection: selection ? { ...selection, creatorRoles } : null,
      required: { title: requiredTitle, primaryEntity: requiredPrimaryEntity }
    },
    current: { ...current, contentTypeId: currentContentTypeId },
    target,
    primaryEntityKind: showPublisher ? 'purchaseOwner' : 'creator'
  });
  // レーティングには作品形式のような共有ラジオ state が無いので、未割当行で選んだ id を
  // ここで上乗せする（buildImportPatch / applyMetadataImport は resolved 側の id しか見ない）
  if (maturityRatingOverride) patch.maturityRatingId = maturityRatingOverride;

  // パッチを当てたあとの姿で見る。取り込みチェックを外すと必須欄の行が要確認に現れ、
  // 入れ直すと消える
  const missing: RequiredFieldId[] = missingRequiredFields({
    target,
    skipContentType: collected !== undefined && hasMainFiles === false,
    contentTypeId: patch.contentTypeId ?? currentContentTypeId,
    title: patch.title ?? current.title,
    // 購入ページでは publisher も primaryCreator も同じ「サークル / 作者」欄へ入る
    // （bridge の primaryEntityFieldOf）。どちらを取り込んでも「埋まる」側に数えないと、
    // 取り込む値があるのに必須欄が出て内容が重複する。順序は bridge の適用順（最後が勝つ）に合わせる
    primaryEntityName:
      primaryEntityName === undefined
        ? undefined
        : (patch.primaryEntity?.name ??
          patch.primaryCreatorName ??
          patch.publisherName ??
          patch.purchaseAuthor?.name ??
          primaryEntityName)
  });

  // 一度触った欄は埋まっても要確認から消さない。入力した直後に行ごと消えると値の行き先が
  // 分からなくなる
  const visibleRequired: RequiredFieldId[] = [...missing];
  if (requiredTitle !== undefined && !visibleRequired.includes('title')) {
    visibleRequired.push('title');
  }
  if (requiredPrimaryEntity !== undefined && !visibleRequired.includes('primaryEntity')) {
    visibleRequired.push('primaryEntity');
  }

  // 既にフォームへ入っている語は「未登録」として聞き直さない（同じ語を二重に作らせない）
  const knownTagNames = [...knownTags.map((t) => t.name), ...current.tags.map((t) => t.name)];

  const reviewRows = buildReviewRows({
    metadata,
    target,
    selection,
    creatorRoles,
    knownTagNames,
    dismissedTagNames,
    contentTypeChoices,
    contentTypeId,
    workFormatRow,
    maturityRatingRow,
    visibleRequired,
    requiredTitle: requiredTitle ?? current.title,
    requiredPrimaryEntityName: requiredPrimaryEntity?.name ?? primaryEntityName ?? '',
    primaryCreatorLabel
  });

  // 選択を変えるたびに 20 万文字を解析し直さないよう、記事本文の参照は 1 回だけ列挙して共有する
  const articleBody = metadata?.articleBody;
  const articleRefs = useMemo(
    () => (articleBody ? listCollectedRefs(articleBody) : []),
    [articleBody]
  );

  const readyCards = buildReadyCards({
    metadata,
    target,
    selection,
    current,
    primaryCreatorLabel,
    releaseDateLabel,
    showPublisher,
    creatorRoles,
    creatorTypes,
    workFormatRow,
    maturityRatingRow,
    // 追加ページ（fileSets あり）だけ、記事本文の参照を束の範囲内で数える。編集ページは束を
    // 扱わず範囲が分からないので絞らない
    articleRefLimits: collected?.fileSets ? articleRefLimitsOf(collected.fileSets) : undefined,
    articleRefs
  });

  /** タグ・クレジットのような配列キーは「全部 on/off」、それ以外は素直に値を反転する */
  const toggleCard = (card: ReadyCard, next: boolean) => {
    const key = card.selectionKey;
    if (key === null) return;
    if (key === 'creators') {
      update(
        'creators',
        (selection?.creators ?? []).map(() => next)
      );
      return;
    }
    if (key === 'tags') {
      update('tags', next ? (initialSelection?.tags ?? []) : []);
      return;
    }
    update(key, next);
  };

  const toggleAllCards = (next: boolean) => readyCards.forEach((card) => toggleCard(card, next));

  // 見出しは「これから入るタイトル」が分かればそれを、無ければ検出値、それも無ければ汎用文言。
  // requiredTitle は current.title へのフォールバックを既に含む
  const metadataTitle = metadata
    ? selection?.titleSource === 'alt'
      ? metadata.altTitle
      : metadata.title
    : undefined;
  const headTitle = requiredTitle || metadataTitle || current.title || '作品情報の確認';

  return {
    contentTypeId,
    setContentTypeId,
    selection,
    headTitle,
    setCreatorRole,
    dismissTag,
    setMaturityRatingId,
    requiredTitle: requiredTitle ?? current.title,
    setRequiredTitle,
    requiredPrimaryEntityName: requiredPrimaryEntity?.name ?? primaryEntityName ?? '',
    setRequiredPrimaryEntity,
    reviewRows,
    readyCards,
    articleRefs,
    toggleCard,
    toggleAllCards,
    patch,
    aliasChanges,
    termAliasChanges,
    extras,
    setExtras
  };
}
