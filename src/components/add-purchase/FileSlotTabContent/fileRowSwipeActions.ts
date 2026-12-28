/**
 * 責務: ファイル行の左スワイプで出す操作ボタン（サムネ → 再生 → 削除）を、渡されたハンドラの分だけ組む。
 * 利用元: FileRow / ArchiveFileGroup / ArchiveEntryRow（追加画面）、編集画面のファイル行
 * 依存: SwipeActionRow の SwipeAction 型
 * 注意: aria-label は「操作 + ファイル名」（同じ画面に行が並ぶため区別できるようにする）。
 */
import { Image, Play, Trash2 } from 'lucide-react';
import type { SwipeAction } from '../../common/SwipeActionRow';

interface FileRowSwipeActionsInput {
  name: string;
  onThumbnail?: () => void;
  onPlay?: () => void;
  onDelete?: () => void;
}

export function buildFileRowSwipeActions({
  name,
  onThumbnail,
  onPlay,
  onDelete
}: FileRowSwipeActionsInput): SwipeAction[] {
  const actions: SwipeAction[] = [];
  if (onThumbnail) {
    actions.push({
      key: 'thumbnail',
      icon: Image,
      label: `サムネイルに設定 ${name}`,
      onSelect: onThumbnail
    });
  }
  if (onPlay) {
    actions.push({ key: 'play', icon: Play, label: `再生 ${name}`, onSelect: onPlay });
  }
  if (onDelete) {
    actions.push({
      key: 'delete',
      icon: Trash2,
      label: `削除 ${name}`,
      tone: 'destructive',
      onSelect: onDelete
    });
  }
  return actions;
}
