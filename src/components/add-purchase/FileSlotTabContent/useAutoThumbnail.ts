import { useEffect, useRef } from 'react';
import {
  FileSlot,
  ZipEntryInfo,
  isEntryContainerFile,
  isImageFile,
  isVideoFile,
  isPreviewableEntry
} from '../../../utils/fileUtils';
import { extractEntryBlob } from '../../../utils/zipEntry';
import { extractCoverImageFile } from '../../../utils/fileMetadata/coverImage';
import { captureFrameFromFile } from '../../../utils/captureFrameFromFile';
import { useVideoThumbnailOffset } from '../../../hooks/viewer/useVideoThumbnailOffset';

type OnSetThumbnail = (file: File, previewUrl: string, entryName?: string) => void;

async function extractAndSetThumbnail(
  archiveFile: File,
  entry: ZipEntryInfo,
  autoSetDoneRef: { current: boolean },
  onSetThumbnailRef: { current: OnSetThumbnail }
) {
  try {
    const blob = await extractEntryBlob(archiveFile, entry);
    if (autoSetDoneRef.current) return;
    const url = URL.createObjectURL(blob);
    // thumbnailFile は常にサムネ画像本体。元アーカイブは入れない。
    const thumbFile = new File([blob], entry.name, { type: blob.type || 'image/jpeg' });
    autoSetDoneRef.current = true;
    onSetThumbnailRef.current(thumbFile, url, entry.name);
  } catch {
    /* ignore */
  }
}

async function captureAndSetVideoThumbnail(
  file: File,
  offsetMs: number,
  autoSetDoneRef: { current: boolean },
  onSetThumbnailRef: { current: OnSetThumbnail }
) {
  const result = await captureFrameFromFile(file, offsetMs);
  if (!result) return;
  if (autoSetDoneRef.current) {
    URL.revokeObjectURL(result.url);
    return;
  }
  autoSetDoneRef.current = true;
  onSetThumbnailRef.current(result.file, result.url);
}

/** 音声のアルバムアート / epub の表紙を拾う（画像・アーカイブ・動画のいずれでもない場合の受け皿） */
async function setThumbnailFromCover(
  file: File,
  autoSetDoneRef: { current: boolean },
  onSetThumbnailRef: { current: OnSetThumbnail }
) {
  const cover = await extractCoverImageFile(file);
  if (!cover || autoSetDoneRef.current) return;
  autoSetDoneRef.current = true;
  onSetThumbnailRef.current(cover, URL.createObjectURL(cover));
}

interface UseAutoThumbnailArgs {
  slot: FileSlot;
  previewUrls: Map<string, string>;
  zipContents: Map<string, ZipEntryInfo[]>;
  onSetThumbnail: OnSetThumbnail;
}

export function useAutoThumbnail({
  slot,
  previewUrls,
  zipContents,
  onSetThumbnail
}: UseAutoThumbnailArgs) {
  const { offsetMs } = useVideoThumbnailOffset();

  // コールバックを ref に保持し effect の依存を最小化（参照変化による多重実行を防ぐ）
  // latest ref 同期は後続の effect より先に宣言する
  const onSetThumbnailRef = useRef(onSetThumbnail);
  useEffect(() => {
    onSetThumbnailRef.current = onSetThumbnail;
  });

  // サムネイル設定済みかを ref で追跡（stale prop 問題を回避）
  // マウント時の初期値に加え、effect 内で thumbnailFile の「出現」だけを取り込む。
  // クリア方向（null 化）には同期しない — 削除・破棄後の auto-selection 再発を防ぐため。
  const autoSetDoneRef = useRef(!!slot.thumbnailFile);

  // ドロップ/選択時に最初の新しい画像ファイルをサムネイルに自動固定する（main/variant 共通）
  const autoPreviewedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    // カードプレビューで直接設定済みの場合は自動変更しない
    if (slot.isThumbnailManual) return;
    // スロットが空になったとき auto-selection をリセット（再ドロップに備える）
    if (slot.files.length === 0) {
      autoSetDoneRef.current = false;
      autoPreviewedRef.current = new Set();
      return;
    }
    // 引き継ぎ（carryover）復元やモーダル選択で外部から thumbnailFile が入った場合も設定済みとみなす。
    // 空スロットでマウントしてから復元される経路では ref の初期値が false のままになり、
    // 手動選択フレームを自動キャプチャが上書きしてしまうため。
    if (slot.thumbnailFile) autoSetDoneRef.current = true;
    for (const file of slot.files) {
      if (!isImageFile(file.name)) continue;
      const key = `${slot.id}_${file.name}_${file.size}`;
      if (autoPreviewedRef.current.has(key)) continue;
      if (previewUrls.has(key)) {
        autoPreviewedRef.current.add(key);
        if (!autoSetDoneRef.current) {
          autoSetDoneRef.current = true;
          // usePreviewUrls 所有の URL はスロット切替時の unmount で revoke されるため、
          // 長寿命なスロット state に保存する thumbnailPreview は独立した URL を生成する
          // （アーカイブ経路の extractAndSetThumbnail と同じ所有権モデル）。
          onSetThumbnailRef.current(file, URL.createObjectURL(file));
        }
        break;
      }
    }
    // アーカイブ/PDF ファイルの最初のプレビュー可能エントリを自動固定
    if (!autoSetDoneRef.current) {
      for (const file of slot.files) {
        if (!isEntryContainerFile(file.name)) continue;
        const archiveKey = `${slot.id}_${file.name}_${file.size}`;
        if (autoPreviewedRef.current.has(archiveKey)) continue;
        const entries = zipContents.get(archiveKey) ?? [];
        const firstPreviewable = entries.find((e) => isPreviewableEntry(e));
        if (!firstPreviewable) continue;
        autoPreviewedRef.current.add(archiveKey);
        extractAndSetThumbnail(file, firstPreviewable, autoSetDoneRef, onSetThumbnailRef);
        break;
      }
    }
    // 動画ファイルの最初の1本からフレームをキャプチャして自動固定
    if (!autoSetDoneRef.current) {
      for (const file of slot.files) {
        if (!isVideoFile(file.name)) continue;
        const key = `${slot.id}_${file.name}_${file.size}`;
        if (autoPreviewedRef.current.has(key)) continue;
        autoPreviewedRef.current.add(key);
        captureAndSetVideoThumbnail(file, offsetMs, autoSetDoneRef, onSetThumbnailRef);
        break;
      }
    }
    // 音声のアルバムアート / epub の表紙を最後の手掛かりにする
    if (!autoSetDoneRef.current) {
      for (const file of slot.files) {
        const key = `${slot.id}_cover_${file.name}_${file.size}`;
        if (autoPreviewedRef.current.has(key)) continue;
        autoPreviewedRef.current.add(key);
        setThumbnailFromCover(file, autoSetDoneRef, onSetThumbnailRef);
        break;
      }
    }
  }, [
    slot.id,
    slot.files,
    previewUrls,
    zipContents,
    slot.isThumbnailManual,
    slot.thumbnailFile,
    offsetMs
  ]);
}
