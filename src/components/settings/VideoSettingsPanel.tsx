import { useMemo } from 'react';
import { Play } from 'lucide-react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { AdminSettingsDivider } from './AdminSettingsDivider';
import { SettingsSection } from './SettingsSection';
import { VideoTranscodeSection } from './VideoTranscodeSection';
import { useAuth } from '../../contexts/AuthContext';
import { useVideoDefaultQuality } from '../../hooks/viewer/useVideoDefaultQuality';
import { useVideoVolumeScope } from '../../hooks/viewer/useVideoVolumeScope';
import {
  useVideoThumbnailOffset,
  THUMB_OFFSET_OPTIONS,
  type VideoThumbnailOffset
} from '../../hooks/viewer/useVideoThumbnailOffset';
import {
  useVideoDefaultRate,
  RATE_OPTIONS,
  type VideoRate
} from '../../hooks/viewer/useVideoDefaultRate';
import { useVideoPauseOnModal } from '../../hooks/viewer/useVideoPauseOnModal';
import { useVideoLeaveBehavior } from '../../hooks/viewer/useVideoLeaveBehavior';
import { canUsePiP } from '../../utils/pip';
import type { VideoQuality, VideoVolumeScope, VideoViewerLeaveBehavior } from '../../types/video';

const QUALITY_OPTIONS: { value: VideoQuality; label: string }[] = [
  { value: 'original', label: '原画質' },
  { value: '1080p', label: '1080p' },
  { value: '720p', label: '720p' },
  { value: '480p', label: '480p' },
  { value: '360p', label: '360p' }
];

const VOLUME_SCOPE_OPTIONS: { value: VideoVolumeScope; label: string; description: string }[] = [
  { value: 'session', label: 'タブを閉じるまで', description: 'ページ再読込でも維持（既定）' },
  { value: 'memory', label: 'アプリ起動中のみ', description: 'ページ再読込で初期化' },
  { value: 'local', label: '常に保存', description: 'ブラウザを閉じても維持' }
];

const OFFSET_LABEL: Record<number, string> = {
  0: '先頭',
  1000: '1秒',
  3000: '3秒',
  5000: '5秒',
  10000: '10秒'
};
const THUMB_OFFSET_RADIO = THUMB_OFFSET_OPTIONS.map((v) => ({
  value: String(v),
  label: OFFSET_LABEL[v]
}));
const RATE_RADIO = RATE_OPTIONS.map((r) => ({ value: String(r), label: `${r}x` }));

const LEAVE_BEHAVIOR_OPTIONS: {
  value: VideoViewerLeaveBehavior;
  label: string;
  description: string;
}[] = [
  {
    value: 'stop',
    label: '停止して閉じる',
    description: '既定'
  },
  { value: 'pip', label: '自動でPiP', description: '離脱時に自動で PiP に入り再生を継続' },
  {
    value: 'audio',
    label: '音声のみで続ける',
    description: '映像を出さずに音だけ再生を続ける。操作はミニプレイヤーから'
  }
];

/** PiP が使えない端末では「自動でPiP」を出さない（保存済みでも動作は止まるので「停止」に見せる） */
const LEAVE_BEHAVIOR_OPTIONS_NO_PIP = LEAVE_BEHAVIOR_OPTIONS.filter((o) => o.value !== 'pip');

/** 動画グループ。再生の設定は端末に保存するので全員に、変換の設定はサーバー全体なので管理者にだけ出す */
export function VideoSettingsPanel() {
  const { isAdmin } = useAuth();
  const { quality, setQuality } = useVideoDefaultQuality();
  const { scope, setScope } = useVideoVolumeScope();
  const { offsetMs, setOffsetMs } = useVideoThumbnailOffset();
  const { defaultRate, setDefaultRate } = useVideoDefaultRate();
  const { pauseOnModal, setPauseOnModal } = useVideoPauseOnModal();
  const { leaveBehavior, setLeaveBehavior } = useVideoLeaveBehavior();
  const pipSupported = useMemo(() => canUsePiP(), []);

  return (
    <div className='space-y-8'>
      <SettingsSection id='video-playback' title='再生' icon={Play} scope='device'>
        <SettingSwitchRow
          label='モーダルを開いたら一時停止'
          description='ファイル一覧・ブックマーク・設定などを開くと再生を停止。閉じると再生中だった場合は自動再開。'
          checked={pauseOnModal}
          onChange={setPauseOnModal}
        />
        <ChoiceCardGroup
          label='既定の画質'
          description='新しく開く動画の初期画質。'
          value={quality}
          onChange={(v) => setQuality(v as VideoQuality)}
          options={QUALITY_OPTIONS}
        />
        <ChoiceCardGroup
          label='音量の維持範囲'
          description='動画を開き直したときに音量・ミュートを引き継ぐ範囲。'
          value={scope}
          onChange={(v) => setScope(v as VideoVolumeScope)}
          options={VOLUME_SCOPE_OPTIONS}
        />
        <ChoiceCardGroup
          label='ファイル一覧のサムネイル位置'
          description='ファイル一覧の各動画でどの位置のフレームをサムネにするか。'
          value={String(offsetMs)}
          onChange={(v) => setOffsetMs(Number(v) as VideoThumbnailOffset)}
          options={THUMB_OFFSET_RADIO}
        />
        <ChoiceCardGroup
          label='デフォルト再生速度'
          description='新しく開く動画の初期再生速度。'
          value={String(defaultRate)}
          onChange={(v) => setDefaultRate(Number(v) as VideoRate)}
          options={RATE_RADIO}
        />
        <ChoiceCardGroup
          label='viewer離脱時（PiP未使用時）'
          description='PiP を使わずに viewer を閉じた（close/back/Esc）ときの挙動。PiP 使用中は常に再生を継続。'
          value={!pipSupported && leaveBehavior === 'pip' ? 'stop' : leaveBehavior}
          onChange={(v) => setLeaveBehavior(v as VideoViewerLeaveBehavior)}
          options={pipSupported ? LEAVE_BEHAVIOR_OPTIONS : LEAVE_BEHAVIOR_OPTIONS_NO_PIP}
        />
      </SettingsSection>
      {isAdmin && (
        <>
          <AdminSettingsDivider />
          <VideoTranscodeSection />
        </>
      )}
    </div>
  );
}
