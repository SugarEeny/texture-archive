import { entityIconUrl } from '@/utils/entityIconUrl';
import type { FieldDef } from './EntityFormDialog/fields';

/** クリエイターの追加・編集ダイアログの欄定義 */
export const FIELDS: FieldDef[] = [
  { kind: 'text', key: 'name', label: '名前', placeholder: 'クリエイター名', required: true },
  {
    kind: 'text',
    key: 'distinguishingText',
    label: '識別テキスト',
    placeholder: '漫画家, 声優 など（任意）'
  },
  {
    kind: 'iconPicker',
    key: 'icon',
    label: 'アイコン',
    resolveCurrentIconUrl: (iv) =>
      typeof iv.id === 'number' && typeof iv.iconPath === 'string'
        ? entityIconUrl('creators', iv.id, iv.iconPath)
        : null
  }
];
