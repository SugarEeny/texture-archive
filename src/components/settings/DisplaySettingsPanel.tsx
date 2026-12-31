import { House } from 'lucide-react';
import { SettingsSection } from './SettingsSection';
import { AppearanceSection } from './AppearanceSection';
import { HomeTargetField } from './HomeTargetField';
import { NewBadgeSettingsSection } from './NewBadgeSettingsSection';
import { TagOrderSettingsSection } from './TagOrderSettingsSection';

/** 表示グループ。見た目・ホーム・新着バッジ・タグ */
export function DisplaySettingsPanel() {
  return (
    <div className='space-y-8'>
      <AppearanceSection />
      <SettingsSection id='home' title='ホーム' icon={House} scope='account'>
        <HomeTargetField />
      </SettingsSection>
      <NewBadgeSettingsSection />
      <TagOrderSettingsSection />
    </div>
  );
}
