import { ShieldCheck } from 'lucide-react';
import type { useUploadSettings } from '../../hooks/useUploadSettings';
import { ByteSizeRow } from './ByteSizeRow';
import { IntegerSettingRow } from './IntegerSettingRow';
import { SettingsSection } from './SettingsSection';
import { UploadSettingsStatus } from './UploadSettingsStatus';
// 値域はサーバーのスキーマと同じものを読む（写すと片方だけ変わる）
import {
  MIN_TASK_HISTORY_RETENTION_DAYS as MIN_DAYS,
  MAX_TASK_HISTORY_RETENTION_DAYS as MAX_DAYS
} from '../../../server/helpers/appSettings/schema';

interface Props {
  /** 保存は設定の丸ごと差し替えなので、ほかの節と同じ 1 つの状態を親から受け取る */
  form: ReturnType<typeof useUploadSettings>;
}

/** 受け付ける上限と履歴の節。1 ファイルの上限・ディスクの予備・履歴の保持日数 */
export function UploadLimitsSection({ form }: Props) {
  const { settings, loading, patchSettings } = form;
  return (
    <SettingsSection
      id='upload-limits'
      title='受け付ける上限と履歴'
      icon={ShieldCheck}
      scope='server'
    >
      {!settings ? (
        <UploadSettingsStatus loading={loading} />
      ) : (
        <>
          <ByteSizeRow
            key={`max-${settings.maxFileBytes}`}
            label='1ファイルの上限'
            description='これより大きいファイルはアップロードの開始時に断ります（作品のアップロードとブラウザ拡張の作品ファイルの両方が対象）。'
            valueBytes={settings.maxFileBytes}
            onCommit={(bytes) => patchSettings({ maxFileBytes: bytes })}
          />
          <ByteSizeRow
            key={`reserve-${settings.diskReserveBytes}`}
            label='ディスクの予備'
            description='ディスクの空きがこれを下回るアップロードは断ります。漫画・CG を cbz にまとめる際に一時的に同程度の領域を使うため、余裕を持たせてください。'
            valueBytes={settings.diskReserveBytes}
            onCommit={(bytes) => patchSettings({ diskReserveBytes: bytes })}
          />
          <IntegerSettingRow
            key={`days-${settings.taskHistoryRetentionDays}`}
            label='アップロード履歴の保持日数'
            description='終わってからこの日数を過ぎた履歴は消します。'
            value={settings.taskHistoryRetentionDays}
            min={MIN_DAYS}
            max={MAX_DAYS}
            unit='日'
            onCommit={(days) => patchSettings({ taskHistoryRetentionDays: days })}
          />
        </>
      )}
    </SettingsSection>
  );
}
