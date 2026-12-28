import { Database, SlidersHorizontal, type LucideIcon } from 'lucide-react';

export interface ExportItem {
  /** サーバーの `server/helpers/exportKinds.ts` の id と 1:1 で対応させる */
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** 機密を含む種目にだけ出す注意書き */
  caution?: string;
}

/**
 * エクスポート種目の宣言。**将来 DB 以外を足すときはこの配列に1行追加するだけ**で、
 * ページ・行コンポーネント・取得フックはどれも触らずに済む
 * （`components/settings/settingsCategories.tsx` と同じ拡張点の置き方）。
 *
 * サーバー側に対応する `produce()` を足すこと。id が一致しなければ 404 になる。
 */
export const EXPORT_ITEMS: ExportItem[] = [
  {
    id: 'db',
    label: 'データベース',
    description: '作品・マスタ・進捗・マイリストなど、データベースの全内容',
    icon: Database,
    caution: '全ユーザーの認証情報を含みます。保管場所の取り扱いに注意してください'
  },
  {
    id: 'settings',
    label: 'サーバー設定',
    description: 'ビューアー・動画・読了リストなど、サーバー全体の設定（settings.json）',
    icon: SlidersHorizontal
  }
];
