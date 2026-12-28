import { useCallback, useMemo } from 'react';
import type { FileSlot } from '../../utils/fileUtils';
import { stripFileExtension } from '../../utils/fileUtils';
import type { MasterData } from '../../services/api';
import type { ExtractedMetadata } from '../../utils/fileMetadata/types';
import { buildInitialSelection } from '../../utils/fileMetadata/buildInitialSelection';
import {
  importDialogReasons,
  missingRequiredFields
} from '../../utils/fileMetadata/importDialogGate';
import { computeCompatibleContentTypes } from '../../utils/contentTypeCompat';
import {
  applyMetadataPatchToForm,
  currentValuesOf,
  primaryEntityFieldOf,
  type MetadataImportFormBridge
} from './metadataImportBridge';
import {
  useFileMetadataImport,
  type MetadataExtractor,
  type MetadataSlotInput
} from './useFileMetadataImport';

export type { MetadataImportFormBridge };

interface Params {
  form: MetadataImportFormBridge;
  fileSlots: FileSlot[];
  /** main スロットの作品形式候補。ページが useContentTypeAutoSelect から受け取っている配列 */
  compatibleContentTypes: { id: string; name: string }[];
  creatorTypes: { id: string; name: string }[];
  masterData: MasterData | null;
  updateSlot: (slotId: string, changes: Partial<FileSlot>) => void;
  /** 日付欄の呼び名。呼び出し側（プラットフォーム種別を持つ Shell）が releaseDateLabelOf で 1 回だけ求める */
  releaseDateLabel: string;
  extract?: MetadataExtractor;
}

/**
 * ファイル埋め込みメタデータの解析と、取り込みダイアログのフォームへの反映をまとめる。
 * AddContentShell から1行で呼べるように、必要な状態と props をひとまとめで返す。
 */
export function useMetadataImportWiring({
  form,
  fileSlots,
  compatibleContentTypes,
  creatorTypes,
  masterData,
  updateSlot,
  releaseDateLabel,
  extract
}: Params) {
  const slots = useMemo(
    () =>
      fileSlots.map((slot) => ({
        id: slot.id,
        files: slot.files,
        contentTypeId: slot.contentTypeId || form.contentTypeId
      })),
    [fileSlots, form.contentTypeId]
  );

  const mainFileName = fileSlots[0]?.files[0]?.name ?? fileSlots[0]?.fileMetas?.[0]?.name;
  const autoTitle = mainFileName ? stripFileExtension(mainFileName) : '';

  const targetOf = useCallback(
    (slotId: string): 'main' | 'variant' =>
      fileSlots.find((s) => s.id === slotId)?.type === 'variant' ? 'variant' : 'main',
    [fileSlots]
  );

  // main は useContentTypeAutoSelect が絞った配列、variant はそのスロットのファイルから算出する
  const contentTypeChoicesFor = useCallback(
    (slotId: string): { id: string; name: string }[] => {
      if (targetOf(slotId) === 'main') return compatibleContentTypes;
      if (!masterData) return [];
      const slot = fileSlots.find((s) => s.id === slotId);
      return computeCompatibleContentTypes(
        (slot?.files ?? []).map((f) => f.name),
        masterData
      );
    },
    [compatibleContentTypes, fileSlots, masterData, targetOf]
  );

  const reasonsFor = useCallback(
    (metadata: ExtractedMetadata | null, slot: MetadataSlotInput) => {
      const target = targetOf(slot.id);
      return importDialogReasons({
        selection: metadata
          ? buildInitialSelection(metadata, currentValuesOf(form), {
              autoTitle,
              knownTags: form.allTags,
              creatorTypeIds: creatorTypes.map((ct) => ct.id),
              contentTypeId: slot.contentTypeId,
              showPublisher: form.setPublisherName !== undefined
            })
          : null,
        contentTypeChoices: contentTypeChoicesFor(slot.id),
        missingRequired: missingRequiredFields({
          target,
          contentTypeId: slot.contentTypeId,
          title: form.title,
          primaryEntityName: target === 'main' ? primaryEntityFieldOf(form).current : undefined
        })
      });
    },
    [form, autoTitle, creatorTypes, contentTypeChoicesFor, targetOf]
  );

  const shouldAutoOpen = useCallback(
    (metadata: ExtractedMetadata | null, slot: MetadataSlotInput) =>
      reasonsFor(metadata, slot).length > 0,
    [reasonsFor]
  );

  const importer = useFileMetadataImport({ slots, extract, shouldAutoOpen });

  const openSlot = fileSlots.find((s) => s.id === importer.openSlotId) ?? null;
  const target = openSlot?.type === 'variant' ? 'variant' : 'main';
  const primary = primaryEntityFieldOf(form);

  const applyPatch = useCallback(
    (patch: Parameters<typeof applyMetadataPatchToForm>[0]['patch']) => {
      if (openSlot) {
        applyMetadataPatchToForm({
          form,
          patch,
          target: openSlot.type === 'variant' ? 'variant' : 'main',
          slotId: openSlot.id,
          updateSlot
        });
        // 自分で変えた形式で開き直さないよう、確認済みとして伝える
        importer.acknowledge(
          openSlot.id,
          patch.contentTypeId ?? openSlot.contentTypeId ?? form.contentTypeId
        );
      }
      importer.close();
    },
    [openSlot, updateSlot, form, importer]
  );

  return {
    dialogProps: {
      open: importer.openSlotId !== null,
      metadata: importer.metadata,
      target: target as 'main' | 'variant',
      current: {
        ...currentValuesOf(form),
        creators: openSlot?.type === 'variant' ? (openSlot.creators ?? []) : form.creators,
        tags: openSlot?.type === 'variant' ? (openSlot.tags ?? []) : form.tags
      },
      autoTitle,
      primaryCreatorLabel: primary.label,
      releaseDateLabel,
      primaryEntityName: target === 'main' ? primary.current : undefined,
      showPublisher: form.setPublisherName !== undefined,
      contentTypeId: openSlot?.contentTypeId || form.contentTypeId,
      contentTypeChoices: openSlot ? contentTypeChoicesFor(openSlot.id) : [],
      creatorTypes,
      knownTags: form.allTags,
      onOpenNewTag: form.openNewTagDialog,
      onCancel: importer.close,
      onConfirm: applyPatch
    },
    isAnalyzing: importer.isAnalyzing,
    /**
     * 手動で開き直す価値があるか。メタデータが無くても形式や必須項目のために開ける。
     *
     * レンダー中に呼ばれるので、取り込める値の有無は `buildInitialSelection`（タグマスタ
     * 全件の NFC 正規化を伴う）ではなく「解析結果があるか」で代える。中身が空でも
     * ダイアログは出せるので、ここで厳密に判定する利得は無い
     */
    canOpenImportDialog: (slotId: string) => {
      const slot = fileSlots.find((s) => s.id === slotId);
      if (!slot || slot.files.length === 0) return false;
      if (importer.resultFor(slotId) !== null) return true;
      const target = targetOf(slotId);
      return (
        contentTypeChoicesFor(slotId).length > 1 ||
        missingRequiredFields({
          target,
          contentTypeId: slot.contentTypeId || form.contentTypeId,
          title: form.title,
          primaryEntityName: target === 'main' ? primary.current : undefined
        }).length > 0
      );
    },
    openFor: importer.openFor
  };
}
