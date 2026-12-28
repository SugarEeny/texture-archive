import {
  Video,
  Headphones,
  Image,
  BookOpenText,
  Files,
  Newspaper,
  FileQuestionMark,
  type LucideIcon
} from 'lucide-react';
import { CONTENT_TYPE_GROUPS } from './contentTypeGroups';

type ContentTypeGroup = 'video' | 'audio' | 'image' | 'text' | 'files' | 'article';

/** サムネイル無し時のプレースホルダー配色。tone は表示先の背景トーンに合わせる:
 * themed = アプリのライト/ダークテーマに追従する通常ページ、
 * dark   = ビューアーの常時ダークな chrome（アプリテーマに関わらず暗い前提） */
type PlaceholderClasses = { gradient: string; icon: string };

const GROUP_ICON: Record<ContentTypeGroup, LucideIcon> = {
  video: Video,
  audio: Headphones,
  image: Image,
  text: BookOpenText,
  files: Files,
  article: Newspaper
};

const GROUP_THEMED_CLASSES: Record<ContentTypeGroup, PlaceholderClasses> = {
  video: { gradient: 'from-blue-500/15 to-blue-500/5', icon: 'text-blue-600 dark:text-blue-400' },
  audio: {
    gradient: 'from-violet-500/15 to-violet-500/5',
    icon: 'text-violet-600 dark:text-violet-400'
  },
  image: {
    gradient: 'from-emerald-500/15 to-emerald-500/5',
    icon: 'text-emerald-600 dark:text-emerald-400'
  },
  text: {
    gradient: 'from-amber-500/15 to-amber-500/5',
    icon: 'text-amber-600 dark:text-amber-400'
  },
  files: {
    gradient: 'from-slate-500/15 to-slate-500/5',
    icon: 'text-slate-600 dark:text-slate-400'
  },
  article: {
    gradient: 'from-orange-500/15 to-orange-500/5',
    icon: 'text-orange-600 dark:text-orange-400'
  }
};
const UNKNOWN_THEMED: PlaceholderClasses = {
  gradient: 'from-muted-foreground/10 to-transparent',
  icon: 'text-muted-foreground'
};

const GROUP_DARK_CLASSES: Record<ContentTypeGroup, PlaceholderClasses> = {
  video: { gradient: 'from-blue-400/25 to-transparent', icon: 'text-blue-300' },
  audio: { gradient: 'from-violet-400/25 to-transparent', icon: 'text-violet-300' },
  image: { gradient: 'from-emerald-400/25 to-transparent', icon: 'text-emerald-300' },
  text: { gradient: 'from-amber-400/25 to-transparent', icon: 'text-amber-300' },
  files: { gradient: 'from-slate-400/25 to-transparent', icon: 'text-slate-300' },
  article: { gradient: 'from-orange-400/25 to-transparent', icon: 'text-orange-300' }
};
const UNKNOWN_DARK: PlaceholderClasses = {
  gradient: 'from-white/10 to-transparent',
  icon: 'text-white/40'
};

const GROUP_LABEL: Record<ContentTypeGroup, string> = {
  video: '動画',
  audio: '音声',
  image: '画像',
  text: '文章',
  files: 'ファイル',
  article: '記事'
};
const UNKNOWN_LABEL = '作品';

function getContentTypeGroup(typeId: string | undefined): ContentTypeGroup | undefined {
  if (typeId === undefined) return undefined;
  return CONTENT_TYPE_GROUPS[typeId] as ContentTypeGroup | undefined;
}

/** サムネイル無し時に表示する種別アイコン。未登録/undefined は不明種別として FileQuestionMark */
export function getContentTypeIcon(typeId: string | undefined): LucideIcon {
  const group = getContentTypeGroup(typeId);
  return group ? GROUP_ICON[group] : FileQuestionMark;
}

/** サムネイル無し時の背景グラデーション/アイコン配色。tone 未指定は themed */
export function getContentTypePlaceholderClasses(
  typeId: string | undefined,
  tone: 'themed' | 'dark' = 'themed'
): PlaceholderClasses {
  const group = getContentTypeGroup(typeId);
  if (tone === 'dark') {
    return group ? GROUP_DARK_CLASSES[group] : UNKNOWN_DARK;
  }
  return group ? GROUP_THEMED_CLASSES[group] : UNKNOWN_THEMED;
}

/** サムネイル画像の下地に敷く種別グラデーション。object-fit:contain の余白がプレースホルダーと同じ見た目になる */
export function getContentTypeGradientClass(
  typeId: string | undefined,
  tone: 'themed' | 'dark' = 'themed'
): string {
  return `bg-gradient-to-br ${getContentTypePlaceholderClasses(typeId, tone).gradient}`;
}

/** プレースホルダーの aria-label / バッジ等に使う種別の日本語ラベル */
export function getContentTypeLabel(typeId: string | undefined): string {
  const group = getContentTypeGroup(typeId);
  return group ? GROUP_LABEL[group] : UNKNOWN_LABEL;
}
