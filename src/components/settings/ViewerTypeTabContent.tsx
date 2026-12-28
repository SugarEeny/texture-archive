import { Checkbox } from '../ui/checkbox';
import { Label } from '../ui/label';
import { ViewerTypeSettingsFields } from '../viewer/ViewerTypeSettingsFields';
import { ScopeTag } from './ScopeTag';
import type { ViewerSurfaceSettings } from '../../types/viewer';

interface Props {
  settings: ViewerSurfaceSettings;
  linked: boolean;
  onUpdateSettings: (s: ViewerSurfaceSettings) => void;
  onImageGapChange: (gap: number) => void;
  onToggleLinked: (next: boolean) => void;
}

/** タイプタブ内のビューア設定フィールド群 + 余白連動チェック */
export function ViewerTypeTabContent({
  settings,
  linked,
  onUpdateSettings,
  onImageGapChange,
  onToggleLinked
}: Props) {
  return (
    <>
      <ViewerTypeSettingsFields
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onImageGapChange={onImageGapChange}
      />
      <div data-setting='全タイプで同じ余白を使う' className='flex items-center gap-2'>
        <Checkbox
          id='gap-linked'
          checked={linked}
          onCheckedChange={(c) => onToggleLinked(c === true)}
        />
        <Label htmlFor='gap-linked' className='font-normal'>
          全タイプで同じ余白を使う
        </Label>
        <ScopeTag scope='device' />
      </div>
    </>
  );
}
