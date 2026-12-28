// 採録由来の取り込みダイアログへ渡す props の組み立て。純関数。
// 状態（open / 確定の処理）は useCollectedImportWiring が持ち、ここは形を揃えるだけ。
// onCancel / onConfirm は受け取らない（ref を閉じ込めた閉包をレンダー中の関数呼び出しへ渡すと
// react-hooks/refs が「レンダー中の ref アクセス」と見なす）。呼び出し側がスプレッドで足す。

import type { MetadataImportDialogProps } from '../../components/add-content/metadata-import/MetadataImportDialog';
import type { CollectedFilesEnv } from '../../utils/collected/collectedFilesChoice';
import type { CollectedExtraction } from '../../utils/collected/toExtractedMetadata';
import {
  currentValuesOf,
  primaryEntityFieldOf,
  type MetadataImportFormBridge
} from '../fileMetadata/metadataImportBridge';

interface Params {
  form: MetadataImportFormBridge;
  extraction: CollectedExtraction | null;
  open: boolean;
  hasMainFiles: boolean;
  creatorTypes: { id: string; name: string }[];
  autoTitle: string;
  /** 日付欄の呼び名。呼び出し側（プラットフォーム種別を持つ Shell）が releaseDateLabelOf で 1 回だけ求める */
  releaseDateLabel: string;
  /** 採録の作品形式・レーティングの行が選べる id 一覧。空なら行を出さない */
  contentTypes?: { id: string; name: string }[];
  maturityRatings?: { id: string; name: string }[];
  /** 作品形式を変更できるページか（編集ページでアップロード済みなら false）。既定 true */
  canChangeContentType?: boolean;
  /** 束の選び方の環境。省略はダイアログ側の既定 */
  collectedFilesEnv?: CollectedFilesEnv;
}

export type CollectedDialogPropsBase = Omit<MetadataImportDialogProps, 'onCancel' | 'onConfirm'>;

export function buildCollectedDialogProps({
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
}: Params): CollectedDialogPropsBase {
  const primary = primaryEntityFieldOf(form);
  return {
    open,
    metadata: extraction?.metadata ?? null,
    collected: extraction?.context,
    hasMainFiles,
    // 採録は作品全体の欄へ入るので main 固定
    target: 'main',
    current: { ...currentValuesOf(form), creators: form.creators, tags: form.tags },
    autoTitle,
    primaryCreatorLabel: primary.label,
    releaseDateLabel,
    primaryEntityName: primary.current,
    showPublisher: form.setPublisherName !== undefined,
    contentTypeId: form.contentTypeId,
    // 採録由来では作品形式を聞かない（ファイル投下時の自動判定に任せる）
    contentTypeChoices: [],
    creatorTypes,
    knownTags: form.allTags,
    onOpenNewTag: form.openNewTagDialog,
    contentTypes,
    maturityRatings,
    canChangeContentType,
    collectedFilesEnv
  };
}
