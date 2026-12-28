import { SortField, SortOrder } from '../../../types/ui';
import { NEUTRAL_RELEASE_DATE_LABEL } from '../../../utils/releaseDateLabel';

export interface SortFieldConfig {
  field: SortField;
  label: string;
  defaultOrder: SortOrder;
  orderLabels: { asc: string; desc: string };
  /** マイリスト絞り込み中だけ意味を持つ軸。list 未指定のときは候補に出さない */
  requiresList?: boolean;
  /** ゴミ箱でだけ意味を持つ軸。通常一覧では deletedAt が全件 null なので候補に出さない */
  requiresTrash?: boolean;
}

export const SORT_FIELD_CONFIGS: SortFieldConfig[] = [
  {
    field: 'deletedAt',
    label: '削除日',
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' },
    requiresTrash: true
  },
  {
    field: 'listOrder',
    label: 'リスト追加順',
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' },
    requiresList: true
  },
  {
    field: 'date',
    label: '購入日',
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' }
  },
  {
    field: 'releaseDate',
    // 一覧は複数プラットフォームの作品が混ざる → 種別ごとの呼び名ではなく中立語
    label: NEUTRAL_RELEASE_DATE_LABEL,
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' }
  },
  {
    field: 'price',
    label: '価格',
    defaultOrder: 'desc',
    orderLabels: { desc: '高い順', asc: '低い順' }
  },
  {
    field: 'rating',
    label: 'スコア',
    defaultOrder: 'desc',
    orderLabels: { desc: '高い順', asc: '低い順' }
  },
  {
    field: 'accessedAt',
    label: '最終アクセス日',
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' }
  },
  {
    field: 'title',
    label: 'タイトル',
    defaultOrder: 'asc',
    orderLabels: { asc: '昇順', desc: '降順' }
  },
  {
    field: 'createdAt',
    label: '登録日',
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' }
  },
  {
    field: 'updatedAt',
    label: '更新日',
    defaultOrder: 'desc',
    orderLabels: { desc: '新しい順', asc: '古い順' }
  }
];

export function getFieldConfig(field: SortField): SortFieldConfig | undefined {
  return SORT_FIELD_CONFIGS.find((c) => c.field === field);
}
