import { ChartColumn, Info, Play, SlidersHorizontal, Upload, UserCog } from 'lucide-react';
import { AboutPanel } from './about/AboutPanel';
import { AccountPanel } from './AccountPanel';
import { AudioSettingsPanel } from './AudioSettingsPanel';
import { BookmarkListPlaybackSettingsSection } from './BookmarkListPlaybackSettingsSection';
import { CompletionListsPanel } from './CompletionListsPanel';
import { DisplaySettingsPanel } from './DisplaySettingsPanel';
import { StatsSettingsPanel } from './StatsSettingsPanel';
import { TextViewerSettingsPanel } from './TextViewerSettingsPanel';
import { UploadSettingsPanel } from './UploadSettingsPanel';
import { VideoSettingsPanel } from './VideoSettingsPanel';
import { ViewerSettingsPanel } from './ViewerSettingsPanel';
import type { SettingsCategory } from './settingsNavigation';

/**
 * 設定画面のカテゴリと項目の宣言。設定を増やすときの拡張点はここ 1 か所。
 *
 * - 「見る・聴く」の項目は 1 つずつ自分の画面を持つ。ほかのカテゴリは 1 枚に節を並べ、
 *   項目を押すとその節へ移動する（項目の id = `SettingsSection` の id）
 * - 個人の設定とサーバー全体の設定が同居するカテゴリは、項目ごとに `adminOnly` を付け、
 *   画面の側も `isAdmin` で節を出し分ける
 * - 作品一覧の表示設定（列数・余白・角丸など）は、/contents の表示設定ドロワーだけが編集入口
 */
export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: 'display',
    label: '表示',
    icon: SlidersHorizontal,
    Panel: DisplaySettingsPanel,
    entries: [
      { id: 'look', label: '見た目' },
      { id: 'home', label: 'ホーム' },
      { id: 'new-badge', label: '新着バッジ' },
      { id: 'tag-order', label: 'タグ' }
    ]
  },
  {
    id: 'watch',
    label: '見る・聴く',
    icon: Play,
    entries: [
      { id: 'image', label: '画像', Panel: ViewerSettingsPanel },
      { id: 'video', label: '動画', Panel: VideoSettingsPanel },
      { id: 'audio', label: '音声', Panel: AudioSettingsPanel },
      { id: 'text', label: '文章', Panel: TextViewerSettingsPanel },
      { id: 'bookmarks', label: 'ブックマーク', Panel: BookmarkListPlaybackSettingsSection },
      { id: 'completion-lists', label: '読了リスト', Panel: CompletionListsPanel, adminOnly: true }
    ]
  },
  {
    id: 'upload',
    label: '追加と取り込み',
    icon: Upload,
    Panel: UploadSettingsPanel,
    entries: [
      { id: 'upload-method', label: '送り方' },
      { id: 'upload-limits', label: '受け付ける上限と履歴', adminOnly: true },
      { id: 'hashes', label: 'ハッシュ計算（重複検出）', adminOnly: true },
      { id: 'extension-files', label: 'ブラウザ拡張の作品ファイル', adminOnly: true },
      { id: 'import-images', label: '取り込む画像', adminOnly: true }
    ]
  },
  {
    id: 'stats',
    label: '記録と統計',
    icon: ChartColumn,
    Panel: StatsSettingsPanel,
    entries: [
      { id: 'my-stats', label: '自分の記録' },
      { id: 'server-stats', label: 'サーバー全体の集計設定', adminOnly: true }
    ]
  },
  {
    id: 'account',
    label: 'アカウント',
    icon: UserCog,
    Panel: AccountPanel,
    entries: [
      { id: 'login', label: 'ログインとパスワード' },
      { id: 'sessions', label: 'ログイン中の端末' },
      { id: 'shared-visibility', label: '他のユーザーの共有' },
      { id: 'api-keys', label: 'API キー' }
    ]
  },
  {
    // 全員に見せる: AGPL のソースの提供とライセンス表示を兼ねる
    id: 'about',
    label: 'このアプリについて',
    icon: Info,
    Panel: AboutPanel,
    entries: [{ id: 'about', label: 'このアプリについて' }]
  }
];
