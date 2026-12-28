import { useState } from 'react';
import { BookImage, Gauge, ZoomIn } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { QUALITY_OPTIONS } from '../viewer/viewerSettingsOptions';
import { SettingsSection } from './SettingsSection';
import { ViewerSurfaceToggle } from './ViewerSurfaceToggle';
import { ViewerTypeTabContent } from './ViewerTypeTabContent';
import { ViewerInterpolationSection } from './ViewerInterpolationSection';
import { useAllViewerSettings } from '../../hooks/viewer/useAllViewerSettings';
import { usePageQualityMode } from '../../hooks/viewer/usePageQualityMode';
import { useImageGapLinked } from '../../hooks/viewer/useImageGapLinked';
import { usePsdAlwaysShow } from '../../hooks/viewer/usePsdAlwaysShow';
import type { ViewerSurface, ImageViewerKey } from '../../types/viewer';
import type { PageQualityMode } from '../../types/pageQuality';

const TYPE_TABS: { key: ImageViewerKey; label: string }[] = [
  { key: 'manga', label: 'マンガ' },
  { key: 'cg', label: 'CG' },
  { key: 'image', label: '画像' }
];

const LOADING = <p className='text-sm text-muted-foreground'>読み込み中...</p>;

/**
 * 画像ビューアグループ。タイプ別(manga/cg/image)の PC/SP 設定と拡大表示はアカウント、
 * 画質/連動フラグ/PSD 常に表示は端末に保存する。
 */
export function ViewerSettingsPanel() {
  const { allSettings, imageCommon, update, updateAllGap, updateImageCommon, isLoading } =
    useAllViewerSettings();
  const { mode, setMode } = usePageQualityMode();
  const { linked, setLinked } = useImageGapLinked();
  const { alwaysShow, setAlwaysShow } = usePsdAlwaysShow();
  const [surface, setSurface] = useState<ViewerSurface>('pc');

  const ready = !isLoading && allSettings !== null;

  const handleGapChange = (key: ImageViewerKey, gap: number) => {
    if (!allSettings) return;
    if (linked) updateAllGap(surface, gap);
    else update(key, surface, { ...allSettings[key][surface], imageGap: gap });
  };

  const handleToggleLinked = (next: boolean) => {
    setLinked(next);
    if (next && allSettings) updateAllGap(surface, allSettings.manga[surface].imageGap);
  };

  return (
    <div className='space-y-8'>
      <SettingsSection
        id='image-pages'
        title='ページの表示（タイプごと）'
        icon={BookImage}
        scope='account'
      >
        {!ready ? (
          LOADING
        ) : (
          <>
            <ViewerSurfaceToggle value={surface} onChange={setSurface} />
            <Tabs defaultValue='manga'>
              <TabsList className='w-full'>
                {TYPE_TABS.map((t) => (
                  <TabsTrigger key={t.key} value={t.key}>
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>
              {TYPE_TABS.map((t) => (
                <TabsContent key={t.key} value={t.key} className='mt-3 space-y-4'>
                  <ViewerTypeTabContent
                    settings={allSettings[t.key][surface]}
                    linked={linked}
                    onUpdateSettings={(s) => update(t.key, surface, s)}
                    onImageGapChange={(gap) => handleGapChange(t.key, gap)}
                    onToggleLinked={handleToggleLinked}
                  />
                </TabsContent>
              ))}
            </Tabs>
          </>
        )}
      </SettingsSection>
      <SettingsSection id='image-zoom' title='拡大表示' icon={ZoomIn} scope='account'>
        {!ready ? (
          LOADING
        ) : (
          <>
            <SettingSwitchRow
              label='全体表示で引き伸ばす'
              checked={imageCommon.fitUpscale}
              onChange={(v) => updateImageCommon({ ...imageCommon, fitUpscale: v })}
              description='画面より小さい画像を全体表示で画面いっぱいまで拡大します。オフのときは原寸が上限です。'
            />
            <ViewerInterpolationSection value={imageCommon} onChange={updateImageCommon} />
          </>
        )}
      </SettingsSection>
      <SettingsSection id='image-loading' title='読み込み' icon={Gauge} scope='device'>
        <ChoiceCardGroup
          label='画質'
          value={mode}
          onChange={(v) => setMode(v as PageQualityMode)}
          options={QUALITY_OPTIONS}
          description='ビューア共通'
        />
        <SettingSwitchRow
          label='PSD ファイルを常に表示する'
          checked={alwaysShow}
          onChange={setAlwaysShow}
          description='オフのときは PSD のページを「表示する」を押すまで読み込みません（通信量を抑えるため）。'
        />
      </SettingsSection>
    </div>
  );
}
