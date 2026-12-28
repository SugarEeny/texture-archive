import { ApiKeysPanel } from './ApiKeysPanel';
import { LoginSection } from './LoginSection';
import { SessionsPanel } from './SessionsPanel';
import { SharedVisibilitySettingsSection } from './SharedVisibilitySettingsSection';

/** アカウントグループ。ログイン・端末・他のユーザーの共有・API キー */
export function AccountPanel() {
  return (
    <div className='space-y-8'>
      <LoginSection />
      <SessionsPanel />
      <SharedVisibilitySettingsSection />
      <ApiKeysPanel />
    </div>
  );
}
