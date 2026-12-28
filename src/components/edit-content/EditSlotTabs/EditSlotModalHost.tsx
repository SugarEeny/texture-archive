import { useMemo } from 'react';
import type { ZipEntryInfo } from '../../../utils/fileUtils';
import type { ArchiveEntry } from '../../../types/ui';
import type { ExistingEditSlot, NewEditVariantSlot } from '../../../hooks/useEditFileSlots';
import type { ServerArchive, ThumbnailChoice } from '../../FileListModal';
import { FileListModal } from '../../FileListModal';
import {
  imagePageNumber,
  imageFilePageEntries,
  pdfPageEntries
} from '../ExistingEditSlotContent/variantPageThumbnail';
import { isPdfBackedDetail } from '../../../utils/pdfContent';
import { isVideoContentType } from '../../../utils/contentTypeGroups';

const NO_ARCHIVES: ServerArchive[] = [];
const NO_FILES: File[] = [];

function buildServerArchives(
  slot: ExistingEditSlot,
  archiveEntriesPerSlot?: Record<string, Map<number, ArchiveEntry[]>>,
  contentId?: number,
  contentTypeId?: string
): ServerArchive[] {
  if (!contentId) return [];
  const archives: ServerArchive[] = [];

  // PDF: 単一 PDF を N ページの仮想アーカイブとして渡す（archive-entries fetch 不要）
  if (isPdfBackedDetail(slot.files)) {
    const pdfFile = [...slot.files].sort((a, b) => a.fileIndex - b.fileIndex)[0];
    const entries = pdfPageEntries(pdfFile?.length ?? 0);
    if (entries.length > 0)
      archives.push({ contentId, fileName: pdfFile?.fileName ?? 'PDF', entries });
    return archives;
  }

  // image タイプ: 個別画像ファイルを仮想アーカイブ 1 件として渡す（fetch 不要）
  if (contentTypeId === 'image') {
    const entries = imageFilePageEntries(slot.files);
    if (entries.length > 0) archives.push({ contentId, fileName: '画像ファイル', entries });
    return archives;
  }

  // manga / cg: cbz/zip エントリを使用
  const entriesMap = archiveEntriesPerSlot?.[slot.id];
  if (!entriesMap) return archives;
  for (const f of slot.files) {
    const name = f.fileName ?? '';
    if (!/\.(cbz|zip)$/i.test(name)) continue;
    const entries = entriesMap.get(f.fileIndex) ?? [];
    const serverEntries = entries
      .map((e) => {
        const page = imagePageNumber(entries, e.name);
        return page !== null ? { name: e.name, size: e.size, page } : null;
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);
    if (serverEntries.length > 0)
      archives.push({ contentId, fileName: name, entries: serverEntries });
  }
  return archives;
}

/**
 * 選ばれたサムネを種類ごとに振り分ける。
 * - サーバー動画のフレーム → onSetThumbnailFromFrame
 * - サーバーのページ → onSetThumbnailFromPage
 * - 手元のファイル: 新規バリアントは onSetThumbnail（エントリ名付き）、既存スロットは onSetThumbnailFromFile（エントリ名付き）。
 *   既存スロットの手元のエントリ名は本体の thumbnailEntryName（既存ページ用）には混ぜず、呼び出し側が
 *   別に覚えて localThumbnailEntryName で返す（current の entrySource で local / server を分けて照合する）。
 */
function dispatchChoice(
  choice: ThumbnailChoice,
  slotId: string,
  isExisting: boolean,
  props: Pick<
    EditSlotModalHostProps,
    | 'onSetThumbnailFromPage'
    | 'onSetThumbnail'
    | 'onSetThumbnailFromFile'
    | 'onSetThumbnailFromFrame'
  >
) {
  if (choice.kind === 'serverFrame') {
    props.onSetThumbnailFromFrame?.(slotId, choice.fileIndex, choice.ms, choice.previewUrl);
  } else if (choice.kind === 'serverPage') {
    props.onSetThumbnailFromPage?.(slotId, choice.page, choice.previewUrl, choice.entryName);
  } else if (choice.kind === 'file') {
    if (isExisting) {
      props.onSetThumbnailFromFile?.(slotId, choice.file, choice.previewUrl, choice.entryName);
    } else props.onSetThumbnail?.(slotId, choice.file, choice.previewUrl, choice.entryName);
  }
}

interface EditSlotModalHostProps {
  slotId: string;
  existingSlots: ExistingEditSlot[];
  newVariantSlots: NewEditVariantSlot[];
  newFilesPerSlot: Record<string, File[]>;
  newZipContents: Map<string, ZipEntryInfo[]>;
  archiveEntriesPerSlot?: Record<string, Map<number, ArchiveEntry[]>>;
  mainContentId?: number;
  /** メインコンテンツの contentTypeId（'image' のとき仮想アーカイブ生成） */
  mainContentTypeId?: string;
  /** サーバーのページを選んでいる時のエントリ名（既存ページの ✓ 用） */
  thumbnailEntryName?: string;
  /** 既存スロットで、新しく足した zip のエントリを選んでいる時のエントリ名 */
  localThumbnailEntryName?: string;
  onSetThumbnailFromPage?: (
    slotId: string,
    page: number,
    preview: string,
    entryName: string
  ) => void;
  /** 新規バリアントの動画フレームキャプチャ等、ローカル File をサムネに設定する */
  onSetThumbnail?: (slotId: string, file: File, preview: string, entryName?: string) => void;
  /** 既存の動画のフレーム（再生して選んだ位置）をサムネに設定する */
  onSetThumbnailFromFrame?: (
    slotId: string,
    fileIndex: number,
    ms: number,
    preview: string
  ) => void;
  /** 既存スロットに足した新しいファイル（画像・エントリ・動画のフレーム）をサムネに設定する */
  onSetThumbnailFromFile?: (
    slotId: string,
    file: File,
    preview: string,
    entryName?: string
  ) => void;
  onClose: () => void;
}

export function EditSlotModalHost({
  slotId,
  existingSlots,
  newVariantSlots,
  newFilesPerSlot,
  newZipContents,
  archiveEntriesPerSlot,
  mainContentId,
  mainContentTypeId,
  thumbnailEntryName,
  localThumbnailEntryName,
  onSetThumbnailFromPage,
  onSetThumbnail,
  onSetThumbnailFromFile,
  onSetThumbnailFromFrame,
  onClose
}: EditSlotModalHostProps) {
  const existingSlot = existingSlots.find((s) => s.id === slotId);
  const newSlot = newVariantSlots.find((s) => s.id === slotId);
  const newFiles = existingSlot
    ? (newFilesPerSlot[slotId] ?? NO_FILES)
    : (newSlot?.files ?? NO_FILES);

  const contentId =
    existingSlot?.kind === 'existing-main' ? mainContentId : (existingSlot?.contentId ?? undefined);
  const slotContentTypeId =
    existingSlot?.kind === 'existing-main' ? mainContentTypeId : existingSlot?.contentTypeId;
  // 行の組み直しは source の参照に連動するので、描画のたびに作り直さない
  const serverArchives = useMemo(
    () =>
      existingSlot
        ? buildServerArchives(existingSlot, archiveEntriesPerSlot, contentId, slotContentTypeId)
        : NO_ARCHIVES,
    [existingSlot, archiveEntriesPerSlot, contentId, slotContentTypeId]
  );

  // 既存の動画スロットはサーバーの動画を再生して今のフレームを選ぶ
  const serverVideos = useMemo(
    () =>
      existingSlot &&
      contentId != null &&
      isVideoContentType(slotContentTypeId) &&
      existingSlot.files.length > 0
        ? { contentId, files: existingSlot.files }
        : undefined,
    [existingSlot, contentId, slotContentTypeId]
  );

  if (!newFiles.length && !serverArchives.length && !serverVideos) return null;

  // 既存スロットは手元 / サーバーのどちらのエントリかを分けて照合する（新規バリアントは手元だけなので印なし）
  const current = existingSlot
    ? localThumbnailEntryName
      ? { entryName: localThumbnailEntryName, entrySource: 'local' as const }
      : { entryName: thumbnailEntryName, entrySource: 'server' as const }
    : { entryName: thumbnailEntryName };

  const handlePick = (choice: ThumbnailChoice) =>
    dispatchChoice(choice, slotId, !!existingSlot, {
      onSetThumbnailFromPage,
      onSetThumbnail,
      onSetThumbnailFromFile,
      onSetThumbnailFromFrame
    });

  return (
    <FileListModal
      isOpen={true}
      onClose={onClose}
      source={{
        slotId,
        localFiles: newFiles,
        zipContents: newZipContents,
        serverArchives,
        serverVideos,
        markLocalAsNew: !!existingSlot
      }}
      current={current}
      onPick={handlePick}
    />
  );
}
