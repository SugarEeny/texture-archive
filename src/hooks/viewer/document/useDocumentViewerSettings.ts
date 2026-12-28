/**
 * 責務: 文章ビューアーの表示設定（サーバー viewerSettings.text の pc/sp サーフェス）の
 *       読み取りと部分更新。画像系の useViewerSettings と別サーフェス型のため独立実装。
 * 利用元: useDocumentViewerOrchestrator（DocumentViewerBody）
 * 依存: utils/viewerSettingsCache (fetchViewerSettings / saveViewerSettings) / useViewerSurface
 * 注意: ロード完了までは出荷時デフォルトを返す（描画をブロックしない）。
 *       update は該当サーフェスへ patch をマージして全体を PUT し、結果で state を更新する。
 *       **サーバー応答は必ず出荷時デフォルトとマージする**。古いプロセスや旧バージョンで
 *       保存された settings.json には新キーが無く、そのまま使うと設定 UI のラジオが
 *       未選択になる（サーバーは .default() で補完して返すが、応答が古ければ欠ける）。
 */
import { useEffect, useState } from 'react';
import { fetchViewerSettings, saveViewerSettings } from '../../../utils/viewerSettingsCache';
import type { ViewerSettings } from '../../../types/viewer';
import {
  DEFAULT_DOCUMENT_VIEWER_SETTINGS,
  type DocumentViewerSettings
} from '../../../utils/document/viewerSettings';
import { useViewerSurface } from '../useViewerSurface';

export interface DocumentViewerSettingsApi {
  settings: DocumentViewerSettings;
  update: (patch: Partial<DocumentViewerSettings>) => Promise<void>;
}

export function useDocumentViewerSettings(): DocumentViewerSettingsApi {
  const [allSettings, setAllSettings] = useState<ViewerSettings | null>(null);
  const surface = useViewerSurface();

  useEffect(() => {
    fetchViewerSettings()
      .then(setAllSettings)
      .catch(() => {});
  }, []);

  // 応答に欠けたキーを出荷時デフォルトで埋める（旧バージョンで保存された settings.json 対策）
  const settings: DocumentViewerSettings = {
    ...DEFAULT_DOCUMENT_VIEWER_SETTINGS,
    ...allSettings?.text?.[surface]
  };

  const update = async (patch: Partial<DocumentViewerSettings>) => {
    if (!allSettings) return;
    // 補完済み settings を土台にするので PUT の body に全キーが揃い、欠けが自然に解消する
    const nextSurface = { ...settings, ...patch };
    const next: ViewerSettings = {
      ...allSettings,
      text: { ...allSettings.text, [surface]: nextSurface }
    };
    setAllSettings(next);
    const saved = await saveViewerSettings(next).catch(() => null);
    if (saved) setAllSettings(saved);
  };

  return { settings, update };
}
