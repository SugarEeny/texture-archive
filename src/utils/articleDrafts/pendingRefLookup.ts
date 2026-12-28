import {
  normalizePendingName,
  type PendingRef
} from '../../../server/helpers/contentArticle/pendingRefs';
import type {
  PendingRefPreviewValue,
  PendingRefSource
} from '../../components/content-article/pendingRefPreviewContext';
import { isAudioFile, isImageFile, isVideoFile } from '../fileUtils';
import type { InsertSection } from './insertSources';

/** プレビューでの見せ方。psd / clip などブラウザで描けない画像は other（チップ） */
export function previewKindOf(name: string): PendingRefSource['kind'] {
  if (isImageFile(name)) return 'image';
  if (isVideoFile(name)) return 'video';
  if (isAudioFile(name)) return 'audio';
  return 'other';
}

const baseName = (path: string): string => path.split('/').pop() ?? path;

/**
 * 挿入元（手元のファイルの区画）から、プレビュー用の lookup を作る。
 * **同じ File の参照をそのまま返す**（新しい File を作ると useLocalMediaUrl が毎回やり直す）。
 * 名前は NFC に揃えて比べる（macOS の NFD のファイル名・zip の entry 名でも参照と一致させる）。
 * 束・保存済みの区画は pending の対象外なので null
 */
export function buildPendingLookup(
  sections: readonly InsertSection[]
): PendingRefPreviewValue['lookup'] {
  return (ref: PendingRef): PendingRefSource | null => {
    const section = sections.find((s) => s.kind === 'local' && s.slotKey === ref.slotKey);
    if (!section || section.kind !== 'local') return null;
    const file = section.files.find((f) => normalizePendingName(f.name) === ref.fileName);
    if (!file) return null;
    const { target } = ref;
    if (target.kind === 'file') {
      return { kind: previewKindOf(file.name), file, displayName: file.name };
    }
    if (target.kind === 'page') {
      return {
        kind: 'image',
        file,
        page: target.page,
        displayName: `${file.name} p.${target.page}`
      };
    }
    const entryName = target.entryName;
    return { kind: previewKindOf(entryName), file, entryName, displayName: baseName(entryName) };
  };
}
