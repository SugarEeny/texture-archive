/**
 * 責務: 動画設定（サーバ保存の優先コーデック）とサーバ能力(/server-info)の取得・更新。
 * 利用元: VideoTranscodeSection（管理者だけが開く）
 * 依存: api.getServerInfo / api.getVideoSettings / api.putVideoSettings
 * 注意: コーデック選択肢はサーバ能力で駆動（未対応は非表示）。更新は楽観的。
 */
import { useEffect, useState } from 'react';
import { api } from '../services/api';
import type { ServerInfo, VideoSettings, VideoOutputCodec } from '../types/video';

export function useVideoSettingsForm() {
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [settings, setSettings] = useState<VideoSettings | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.getServerInfo(), api.getVideoSettings()])
      .then(([info, s]) => {
        if (!active) return;
        setServerInfo(info);
        setSettings(s);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const setCodec = (preferredCodec: VideoOutputCodec) => {
    setSettings({ preferredCodec });
    api.putVideoSettings({ preferredCodec }).catch(() => {});
  };

  return { serverInfo, settings, failed, setCodec };
}
