import type { ComponentType } from 'react';
import { FileCode, Layers, type LucideIcon } from 'lucide-react';
import { ComicInfoBulkTaskPanel } from './ComicInfoBulkTaskPanel';
import { DiffGroupBulkTaskPanel } from './DiffGroupBulkTaskPanel';

/** 一括処理カードの見出し部（アイコン・題名・説明）。パネルの props でもある */
export interface BulkTaskMeta {
  label: string;
  icon: LucideIcon;
  description: string;
}

export interface BulkTaskDef extends BulkTaskMeta {
  id: string;
  Panel: ComponentType<BulkTaskMeta>;
}

/**
 * 一括処理ページ（管理 > 一括処理）に並ぶカードの登録表。
 *
 * 題名・アイコン・説明は**ここ1箇所**で持つ（各パネルには写さない）。
 * `settingsCategories.tsx` の登録パターンと同じ拡張点。
 */
export const BULK_TASKS: BulkTaskDef[] = [
  {
    id: 'comic-info',
    label: 'ComicInfo.xml の一括書き込み',
    icon: FileCode,
    description:
      'DB の内容から ComicInfo.xml を組み立てて cbz に書き込みます。作品単位の書き込みは作品詳細の ⋮ メニューからできます。',
    Panel: ComicInfoBulkTaskPanel
  },
  {
    id: 'diff-groups',
    label: '差分グループのスキャン',
    icon: Layers,
    description:
      '本体とバリアントの家族ごとに、同じ絵の差分ページを見つけてグループにします。作品単位の再計算はビューアーのギャラリー「差分」タブからできます。',
    Panel: DiffGroupBulkTaskPanel
  }
];
