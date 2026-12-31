import { Tags } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingsSection } from './SettingsSection';
import {
  saveTagOrderSetting,
  useTagOrderSetting,
  useTagOrderSettingLoadFailed
} from '../../utils/tagOrderSettingStore';
import type { TagOrder } from '../../types/tagOrder';

const ORDER_OPTIONS: { value: TagOrder; label: string }[] = [
  { value: 'usage', label: '使用件数の多い順' },
  { value: 'name', label: '名前順' },
  { value: 'newest', label: '新しく登録した順' }
];

/** タグの候補の並び順の節（個人設定）。効く範囲は useOrderedTags を通す所すべて */
export function TagOrderSettingsSection() {
  return (
    <SettingsSection id='tag-order' title='タグ' icon={Tags} scope='account'>
      <TagOrderField />
    </SettingsSection>
  );
}

function TagOrderField() {
  const setting = useTagOrderSetting();
  const failed = useTagOrderSettingLoadFailed();

  if (failed) {
    return <p className='text-sm text-destructive'>タグの並び順の設定を読み込めませんでした</p>;
  }
  if (setting === null) {
    return <p className='text-sm text-muted-foreground'>読み込み中...</p>;
  }
  return (
    <ChoiceCardGroup
      label='タグの並び順'
      value={setting.order}
      onChange={(order) => void saveTagOrderSetting({ order: order as TagOrder })}
      options={ORDER_OPTIONS}
      columns={3}
      description='タグを選ぶ欄と絞り込みに出る順番です。タグの一覧画面の並びは変わりません'
    />
  );
}
