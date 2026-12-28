import { Server } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingsSection } from './SettingsSection';
import { useVideoSettingsForm } from '../../hooks/useVideoSettingsForm';
import type { VideoOutputCodec } from '../../types/video';

const CODEC_OPTIONS: { value: VideoOutputCodec; label: string; description?: string }[] = [
  { value: 'h264', label: 'H.264', description: '互換性最優先（全ブラウザ対応）' },
  { value: 'hevc', label: 'HEVC', description: '高効率（対応ハードウェア時のみ）' },
  { value: 'av1', label: 'AV1', description: '次世代（対応ハードウェア時のみ）' }
];

/** 動画の変換の節。サーバー全体の設定で、選択肢はサーバーが対応するコーデックだけ */
export function VideoTranscodeSection() {
  const { serverInfo, settings, failed, setCodec } = useVideoSettingsForm();
  return (
    <SettingsSection id='video-transcode' title='変換' icon={Server} scope='server'>
      {!serverInfo || !settings ? (
        <p className='text-sm text-muted-foreground'>
          {failed ? '変換の設定を読み込めませんでした' : '読み込み中...'}
        </p>
      ) : (
        <ChoiceCardGroup
          label='トランスコード優先コーデック'
          description='HLS トランスコードが必要な場合（コンテナ非対応・画質変換時など）に使われる出力コーデック。MP4/H.264 原画質など直接再生できる場合は変換されません。サーバー対応コーデックのみ表示されます。'
          value={settings.preferredCodec}
          onChange={(v) => setCodec(v as VideoOutputCodec)}
          options={CODEC_OPTIONS.filter((o) => serverInfo.videoCodecs[o.value])}
        />
      )}
    </SettingsSection>
  );
}
