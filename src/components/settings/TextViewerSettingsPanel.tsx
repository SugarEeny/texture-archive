import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useDocumentViewerSettings } from '../../hooks/viewer/document/useDocumentViewerSettings';
import { canUseSpread } from '../../hooks/viewer/document/spreadGeometry';
import { DocumentSettingsFields } from '../viewer/document/DocumentSettingsFields';
import { SettingsSection } from './SettingsSection';

/** 文章ビューア設定グループ。サーバー保存（viewerSettings.text、pc/sp は端末幅で自動判定）。 */
export function TextViewerSettingsPanel() {
  const { settings, update } = useDocumentViewerSettings();
  // 見開きの可否は端末画面で判定する（ここは本文の viewport を持たないため近似）。
  // mount 時に一度だけ確定させるのは useViewerSurface と同じ方針: 編集対象のサーフェス
  // （text.pc / text.sp）自体が mount 時の端末幅で決まるため、ここだけ追従させても整合しない。
  // 実際の描画は viewport 実測で再判定されるので、これは「この端末で選ばせるか」の入口ガード
  const [canSpread] = useState(() =>
    canUseSpread({ width: window.innerWidth, height: window.innerHeight })
  );
  return (
    <SettingsSection
      id='text-display'
      title='文章の表示'
      icon={BookOpen}
      scope='account'
      description='青空文庫 txt / epub ビューアーの表示設定です。ビューアー内の設定と同じ内容を保存します。'
    >
      <DocumentSettingsFields settings={settings} onChange={update} canSpread={canSpread} />
    </SettingsSection>
  );
}
