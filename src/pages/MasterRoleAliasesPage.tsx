import { useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { MasterRoleAliasesTab } from './MasterRoleAliasesTab';
import { MasterTermAliasesTab } from './MasterTermAliasesTab';

type ActiveTab = 'role' | 'workFormat' | 'ageRating';

/**
 * 対応表（/master/role-aliases）。役割 / 作品形式 / レーティングの3タブ。
 * どれも採録の取り込みダイアログの「選んだ対応を覚える」で溜まる管理画面で、直す・消すためにある。
 * プラットフォーム絞り込みは3タブ共通で保持する（タブを切り替えても選び直さなくてよい）
 */
export function MasterRoleAliasesPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('role');
  const [platformId, setPlatformId] = useState<number | null>(null);

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-5xl flex-col gap-4'>
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ActiveTab)}>
          <TabsList>
            <TabsTrigger value='role'>役割</TabsTrigger>
            <TabsTrigger value='workFormat'>作品形式</TabsTrigger>
            <TabsTrigger value='ageRating'>レーティング</TabsTrigger>
          </TabsList>
        </Tabs>

        {activeTab === 'role' && (
          <MasterRoleAliasesTab platformId={platformId} onPlatformIdChange={setPlatformId} />
        )}
        {activeTab === 'workFormat' && (
          <MasterTermAliasesTab
            kind='workFormat'
            label='作品形式'
            sourceTermPlaceholder='例: コミック'
            platformId={platformId}
            onPlatformIdChange={setPlatformId}
          />
        )}
        {activeTab === 'ageRating' && (
          <MasterTermAliasesTab
            kind='ageRating'
            label='レーティング'
            sourceTermPlaceholder='例: 全年齢'
            platformId={platformId}
            onPlatformIdChange={setPlatformId}
          />
        )}
      </div>
    </div>
  );
}
