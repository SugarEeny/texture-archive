import type { ApplyFieldSwitches } from '../../services/api/inboxApplyApi';

export interface ApplySettingsLabelInput {
  /** Platform の名前。空ならすべてのプラットフォームが対象 */
  platform: string;
  fields: ApplyFieldSwitches;
  overwrite: boolean;
  backup: boolean;
}

/**
 * 開始時の設定から「設定: すべてのプラットフォーム · 全項目 · 空欄の補完のみ ·
 * バックアップ済み」のような1行を組む純関数。実行中・完了パネルの両方が使う
 * （開始した設定を後からも読めるようにするため）。
 */
export function applySettingsLabel({
  platform,
  fields,
  overwrite,
  backup
}: ApplySettingsLabelInput): string {
  const values = Object.values(fields);
  const on = values.filter(Boolean).length;
  const total = values.length;

  const parts = [
    platform || 'すべてのプラットフォーム',
    on === total ? '全項目' : `項目 ${on} / ${total}`,
    overwrite ? '既にある値も置き換える' : '空欄の補完のみ',
    backup ? 'バックアップ済み' : 'バックアップなし'
  ];
  return `設定: ${parts.join(' · ')}`;
}
