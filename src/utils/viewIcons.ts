/**
 * 責務: カスタムビューのアイコンプリセット（キー文字列 ⇄ lucide コンポーネント / 日本語ラベル）
 * 利用元: ViewIconPicker（選択 UI） / CustomViewNavItem（サイドバーの行） / useCustomViews（既定値）
 * 依存: lucide-react
 * 注意: 保存されるのはキー文字列だけで、サーバー側は `z.string()` のまま狭めない。
 *       将来プリセットから 1 つ外したとき、その値を持つ settings.json 全体が
 *       invalid にならないようにするため。未知のキーは既定アイコンへ倒す
 *       （contentTypeVisual.ts の「未登録は FileQuestionMark」と同じ方針）。
 */
import {
  ListFilter,
  LayoutDashboard,
  Star,
  Heart,
  Bookmark,
  Flame,
  Sparkles,
  Award,
  Clock,
  CalendarDays,
  TrendingUp,
  CheckCheck,
  CircleDashed,
  EyeOff,
  BookOpen,
  Image,
  Video,
  Headphones,
  Gamepad2,
  Tag,
  Folder,
  ShoppingCart,
  type LucideIcon
} from 'lucide-react';

/** 選択 UI に並べる順序。分類ごとにまとめてある（評価・印 / 時間 / 状態 / 種別 / その他） */
export const VIEW_ICON_KEYS = [
  'list-filter',
  'layout-dashboard',
  'star',
  'heart',
  'bookmark',
  'flame',
  'sparkles',
  'award',
  'clock',
  'calendar-days',
  'trending-up',
  'check-check',
  'circle-dashed',
  'eye-off',
  'book-open',
  'image',
  'video',
  'headphones',
  'gamepad-2',
  'tag',
  'folder',
  'shopping-cart'
] as const;

export type ViewIconKey = (typeof VIEW_ICON_KEYS)[number];

/** 未指定・未知のキーで使うアイコン */
export const DEFAULT_VIEW_ICON: ViewIconKey = 'list-filter';

const VIEW_ICON: Record<ViewIconKey, LucideIcon> = {
  'list-filter': ListFilter,
  'layout-dashboard': LayoutDashboard,
  star: Star,
  heart: Heart,
  bookmark: Bookmark,
  flame: Flame,
  sparkles: Sparkles,
  award: Award,
  clock: Clock,
  'calendar-days': CalendarDays,
  'trending-up': TrendingUp,
  'check-check': CheckCheck,
  'circle-dashed': CircleDashed,
  'eye-off': EyeOff,
  'book-open': BookOpen,
  image: Image,
  video: Video,
  headphones: Headphones,
  'gamepad-2': Gamepad2,
  tag: Tag,
  folder: Folder,
  'shopping-cart': ShoppingCart
};

/** 選択 UI の aria-label / tooltip に使う日本語名 */
export const VIEW_ICON_LABEL: Record<ViewIconKey, string> = {
  'list-filter': 'フィルター',
  'layout-dashboard': 'ダッシュボード',
  star: '星',
  heart: 'ハート',
  bookmark: 'ブックマーク',
  flame: '炎',
  sparkles: 'きらめき',
  award: '賞',
  clock: '時計',
  'calendar-days': 'カレンダー',
  'trending-up': '上昇',
  'check-check': 'チェック',
  'circle-dashed': '破線の丸',
  'eye-off': '非表示',
  'book-open': '本',
  image: '画像',
  video: '動画',
  headphones: '音声',
  'gamepad-2': 'ゲーム',
  tag: 'タグ',
  folder: 'フォルダ',
  'shopping-cart': 'カート'
};

/** 保存されたキー文字列に対応するアイコン。未知なら既定アイコン */
export function getViewIcon(key: string): LucideIcon {
  return VIEW_ICON[key as ViewIconKey] ?? VIEW_ICON[DEFAULT_VIEW_ICON];
}
