import { Puzzle } from 'lucide-react';
import type { useUploadSettings } from '../../hooks/useUploadSettings';
import { ByteSizeRow } from './ByteSizeRow';
import { MainKindOrderField } from './MainKindOrderField';
import { SettingsSection } from './SettingsSection';
import { UploadSettingsStatus } from './UploadSettingsStatus';
import { VariantContentTypeField } from './VariantContentTypeField';

interface Props {
  /** 保存は設定の丸ごと差し替えなので、ほかの節と同じ 1 つの状態を親から受け取る */
  form: ReturnType<typeof useUploadSettings>;
}

/** ブラウザ拡張の作品ファイルの節。本体の優先順・差分の作品形式・全体の上限 */
export function ExtensionFilesSection({ form }: Props) {
  const { settings, loading, patchSettings } = form;
  return (
    <SettingsSection
      id='extension-files'
      title='ブラウザ拡張の作品ファイル'
      icon={Puzzle}
      scope='server'
    >
      {!settings ? (
        <UploadSettingsStatus loading={loading} />
      ) : (
        <>
          <MainKindOrderField
            order={settings.inboxMainKindOrder}
            onChange={(order) => patchSettings({ inboxMainKindOrder: order })}
          />
          <VariantContentTypeField
            value={settings.inboxVariantContentTypes}
            onChange={(next) => patchSettings({ inboxVariantContentTypes: next })}
          />
          <ByteSizeRow
            key={settings.inboxFilesTotalBytes}
            label='作品ファイル全体の上限'
            description='ブラウザ拡張から届いた、まだ取り込んでいない作品ファイルの合計。これを超える宣言は断ります。'
            valueBytes={settings.inboxFilesTotalBytes}
            onCommit={(bytes) => patchSettings({ inboxFilesTotalBytes: bytes })}
          />
        </>
      )}
    </SettingsSection>
  );
}
