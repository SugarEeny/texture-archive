import { Sparkles } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { IntegerSettingRow } from './IntegerSettingRow';
import { SettingsSection } from './SettingsSection';
import {
  saveNewBadgeSetting,
  useNewBadgeSetting,
  useNewBadgeSettingLoadFailed
} from '../../utils/newBadgeSettingStore';
import type { NewBadgeSetting } from '../../types/newBadgeSetting';

const BASIS_OPTIONS = [
  { value: 'created', label: '登録日', description: 'サーバーに取り込んだ日' },
  { value: 'release', label: '発売日', description: '発売日の無い作品には出しません' }
];

/**
 * 新着バッジの節。個人設定で、変更は 4 キーまとめて送る
 * （サーバーは丸ごと差し替え）。表示 OFF の間は残りの欄を無効表示にする。
 */
export function NewBadgeSettingsSection() {
  return (
    <SettingsSection id='new-badge' title='新着バッジ' icon={Sparkles} scope='account'>
      <NewBadgeFields />
    </SettingsSection>
  );
}

function NewBadgeFields() {
  const setting = useNewBadgeSetting();
  const failed = useNewBadgeSettingLoadFailed();

  if (failed) {
    return <p className='text-sm text-destructive'>新着バッジの設定を読み込めませんでした</p>;
  }
  if (setting === null) {
    return <p className='text-sm text-muted-foreground'>読み込み中...</p>;
  }

  const update = (patch: Partial<NewBadgeSetting>) => {
    void saveNewBadgeSetting({ ...setting, ...patch });
  };
  const off = !setting.enabled;

  return (
    <>
      <SettingSwitchRow
        label='新着バッジを表示'
        description='作品一覧のすべての表示形式で、新しい作品に「新着」を出します'
        checked={setting.enabled}
        onChange={(enabled) => update({ enabled })}
      />
      <IntegerSettingRow
        key={setting.days}
        label='新着とみなす期間'
        description='基準日からこの日数以内の作品に表示します（1〜365）'
        value={setting.days}
        min={1}
        max={365}
        unit='日以内'
        disabled={off}
        onCommit={(days) => update({ days })}
      />
      <ChoiceCardGroup
        label='基準日'
        value={setting.basis}
        onChange={(v) => update({ basis: v as NewBadgeSetting['basis'] })}
        options={BASIS_OPTIONS}
        disabled={off}
      />
      <SettingSwitchRow
        label='ビューアーで一度開いたら非表示'
        description='開いた作品からは「新着」を外します'
        checked={setting.hideOpened}
        onChange={(hideOpened) => update({ hideOpened })}
        disabled={off}
      />
    </>
  );
}
