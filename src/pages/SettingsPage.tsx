import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { SETTINGS_CATEGORIES } from '../components/settings/settingsCategories';
import {
  resolveSettingsView,
  visibleSettingsCategories
} from '../components/settings/settingsNavigation';
import { SettingsPanelView } from '../components/settings/SettingsPanelView';
import { SettingsSidebar } from '../components/settings/SettingsSidebar';
import type { SettingsSearchResult } from '../components/settings/settingsSearch';
import { useAuth } from '../contexts/AuthContext';
import { useSettingsSection } from '../hooks/settings/useSettingsSection';
import { FLUSH_PX_5 } from '../utils/safeArea';

/** 開いた場所を含むカテゴリ（場所が無ければ先頭）だけを、最初から開いておく */
function initialOpenIds(sectionId: string | null): ReadonlySet<string> {
  const { entryId } = resolveSettingsView(SETTINGS_CATEGORIES, sectionId);
  const category = SETTINGS_CATEGORIES.find((c) => c.entries.some((e) => e.id === entryId));
  return new Set(category ? [category.id] : []);
}

/**
 * 統合設定画面。PC はナビと中身を左右に並べ、スマホは「一覧 → 項目の画面」の 2 段にする。
 * 開いている項目は URL が持ち、スマホで一覧と項目のどちらを出すかもそれで決まる。
 */
export default function SettingsPage() {
  const { isAdmin } = useAuth();
  const { sectionId, visitKey, openSection, backToList } = useSettingsSection();
  const categories = useMemo(
    () => visibleSettingsCategories(SETTINGS_CATEGORIES, isAdmin),
    [isAdmin]
  );
  const view = resolveSettingsView(categories, sectionId);
  const [openIds] = useState(() => initialOpenIds(sectionId));
  const [found, setFound] = useState<SettingsSearchResult | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const wantsSearchRef = useRef(false);

  const open = (entryId: string, result: SettingsSearchResult | null) => {
    setFound(result);
    openSection(entryId);
  };
  const goToSearch = () => {
    wantsSearchRef.current = true;
    backToList();
  };

  // スマホの検索ボタン: 検索欄は一覧の側にあるので、一覧が出てからフォーカスする
  useEffect(() => {
    if (sectionId !== null || !wantsSearchRef.current) return;
    wantsSearchRef.current = false;
    searchRef.current?.focus();
  }, [sectionId]);

  return (
    // スマホ幅（md 未満）は外の余白とカードを外して全幅にする（追加ページと同じ考え方）
    <div className={`h-full py-4 md:py-5 ${FLUSH_PX_5} max-md:p-0`}>
      <div className='mx-auto flex h-full max-w-4xl flex-col'>
        <h1 className='mb-4 shrink-0 text-lg font-semibold max-lg:sr-only'>設定</h1>
        <div className='flex min-h-0 flex-1 overflow-hidden md:rounded-xl md:border md:border-border md:bg-card md:shadow-raised'>
          <SettingsSidebar
            categories={categories}
            isAdmin={isAdmin}
            initialOpenIds={openIds}
            currentEntryId={view.entryId}
            searchRef={searchRef}
            onSelectEntry={(entryId) => open(entryId, null)}
            onSelectResult={(result) => open(result.entryId, result)}
            className={cn(
              'w-full shrink-0 md:w-64 md:border-r md:border-border',
              sectionId !== null && 'max-md:hidden'
            )}
          />
          <SettingsPanelView
            view={view}
            // 戻る・進むで別の場所へ移ったら、前の検索の目印は使わない
            setting={found?.entryId === view.entryId ? found : null}
            jump={visitKey}
            onBack={backToList}
            onSearch={goToSearch}
            className={cn(sectionId === null && 'max-md:hidden')}
          />
        </div>
      </div>
    </div>
  );
}
