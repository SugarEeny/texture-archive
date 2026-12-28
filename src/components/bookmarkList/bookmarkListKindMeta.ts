import { BookOpen, BookText, Bookmark, Film, Image, MapPin, Music, Repeat } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BookmarkListKind, BookmarkListMarker } from './bookmarkListEntry';

/** 種類（動画 / 音声 / 画像 / 小説）のアイコン。サムネ左下の小さな印とチップ・メニューで共用 */
export const KIND_ICON: Record<BookmarkListKind, LucideIcon> = {
  video: Film,
  audio: Music,
  image: Image,
  document: BookText
};

/** 行の印（点 / 区間 / 曲 / ページ）のアイコン */
export const MARKER_ICON: Record<BookmarkListMarker, LucideIcon> = {
  point: MapPin,
  range: Repeat,
  track: Bookmark,
  page: BookOpen
};

/** 印の呼び名（詳細のバッジ・読み上げ用） */
export const MARKER_LABEL: Record<BookmarkListMarker, string> = {
  point: '点',
  range: '区間',
  track: '曲',
  page: 'ページ'
};
