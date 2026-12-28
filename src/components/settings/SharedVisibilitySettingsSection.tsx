import { Users } from 'lucide-react';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { SettingsSection } from './SettingsSection';
import {
  saveSharedVisibilitySetting,
  useSharedVisibilitySetting
} from '../../utils/sharedVisibilitySettingStore';
import type { SharedVisibilitySetting } from '../../types/sharedVisibilitySetting';

const SHARED_ROWS: readonly {
  key: keyof SharedVisibilitySetting;
  label: string;
}[] = [
  { key: 'bookmarkLists', label: '他のユーザーが共有したブックマークリストを表示する' },
  { key: 'contentLists', label: '他のユーザーが共有したマイリストを表示する' },
  { key: 'playlists', label: '他のユーザーが共有したプレイリストを表示する' },
  { key: 'dashboards', label: '他のユーザーが公開したダッシュボードを表示する' }
] as const;

/**
 * 他のユーザーの共有の節。個人設定。
 * 取得に失敗しても既定（表示する）で描く。保存に失敗したらストアが表示を戻す。
 */
export function SharedVisibilitySettingsSection() {
  const setting = useSharedVisibilitySetting();
  return (
    <SettingsSection
      id='shared-visibility'
      title='他のユーザーの共有'
      icon={Users}
      scope='account'
      description='オフにするとサイドバーに出しません。リンクからは開けます。'
    >
      {setting === null ? (
        <p className='text-sm text-muted-foreground'>読み込み中...</p>
      ) : (
        SHARED_ROWS.map((row) => (
          <SettingSwitchRow
            key={row.key}
            label={row.label}
            checked={setting[row.key]}
            onChange={(checked) =>
              void saveSharedVisibilitySetting({ ...setting, [row.key]: checked })
            }
          />
        ))
      )}
    </SettingsSection>
  );
}
