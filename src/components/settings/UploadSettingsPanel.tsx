import { useAuth } from '../../contexts/AuthContext';
import { useUploadSettings } from '../../hooks/useUploadSettings';
import { AdminSettingsDivider } from './AdminSettingsDivider';
import { ExtensionFilesSection } from './ExtensionFilesSection';
import { HashSettingsSection } from './HashSettingsSection';
import { ImageImportSettingsSection } from './ImageImportSettingsSection';
import { UploadLimitsSection } from './UploadLimitsSection';
import { UploadMethodSection } from './UploadMethodSection';

/** 追加と取り込みグループ。送り方は端末ごとなので全員に、ほかはサーバー全体なので管理者にだけ出す */
export function UploadSettingsPanel() {
  const { isAdmin } = useAuth();
  return (
    <div className='space-y-8'>
      <UploadMethodSection />
      {isAdmin && <AdminUploadSections />}
    </div>
  );
}

/** 変更はサーバー側でも requireAdmin で拒否される */
function AdminUploadSections() {
  const form = useUploadSettings();
  return (
    <>
      <AdminSettingsDivider />
      <UploadLimitsSection form={form} />
      <HashSettingsSection />
      <ExtensionFilesSection form={form} />
      <ImageImportSettingsSection />
    </>
  );
}
