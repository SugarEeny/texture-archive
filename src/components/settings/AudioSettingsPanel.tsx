import { Play } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { SettingsSection } from './SettingsSection';
import { useAudioQueue } from '../../contexts/PersistentAudioContext';
import { useAudioResumeEnabled } from '../../hooks/viewer/useAudioResumeEnabled';
import { useOverlayPauseLinkSetting } from '../../contexts/overlayPauseLinkStore';
import { useAudioVolumeScope } from '../../hooks/viewer/useAudioVolumeScope';
import type { RepeatMode } from '../../contexts/PersistentAudioContext';
import type { AudioVolumeScope } from '../../hooks/viewer/audioVolumeStore';

const REPEAT_OPTIONS: { value: RepeatMode; label: string }[] = [
  { value: 'none', label: 'リピートしない' },
  { value: 'one', label: '1曲リピート' },
  { value: 'all', label: 'キュー全体リピート' }
];

const VOLUME_SCOPE_OPTIONS: { value: AudioVolumeScope; label: string; description: string }[] = [
  { value: 'session', label: 'タブを閉じるまで', description: 'ページ再読込でも維持' },
  { value: 'memory', label: 'アプリ起動中のみ', description: 'ページ再読込で初期化' },
  { value: 'local', label: '常に保存', description: 'ブラウザを閉じても維持（既定）' }
];

/** オーディオ（音楽/ボイス）グループ。全項目端末ローカル（localStorage）保存。 */
export function AudioSettingsPanel() {
  const { repeatMode, setRepeatMode } = useAudioQueue();
  const { resumeEnabled, setResumeEnabled } = useAudioResumeEnabled();
  const { scope, setScope } = useAudioVolumeScope();
  const { pauseLinkEnabled, setPauseLinkEnabled } = useOverlayPauseLinkSetting();

  return (
    <SettingsSection id='audio-playback' title='再生' icon={Play} scope='device'>
      <ChoiceCardGroup
        label='既定のリピートモード'
        description='新しく再生を始める時のリピートモード。再生中に変更すると即座に反映されます。'
        value={repeatMode}
        onChange={(v) => setRepeatMode(v as RepeatMode)}
        options={REPEAT_OPTIONS}
      />
      <SettingSwitchRow
        label='再生位置の自動再開'
        description='一覧・詳細から曲を開いた時、前回の再生位置から再開する。キュー内での次へ/前へ切替は常に先頭から再生します。'
        checked={resumeEnabled}
        onChange={setResumeEnabled}
      />
      <ChoiceCardGroup
        label='音量の維持範囲'
        description='曲を開き直したときに音量・ミュートを引き継ぐ範囲。'
        value={scope}
        onChange={(v) => setScope(v as AudioVolumeScope)}
        options={VOLUME_SCOPE_OPTIONS}
      />
      <SettingSwitchRow
        label='メインの一時停止に合わせて重ねた再生も止める'
        description='メインの再生を一時停止すると、重ねて鳴らしている再生も一緒に止め、再開すると一緒に止めたものだけ再開します。'
        checked={pauseLinkEnabled}
        onChange={setPauseLinkEnabled}
      />
    </SettingsSection>
  );
}
