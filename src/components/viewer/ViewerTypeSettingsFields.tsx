import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { ImageGapField } from './ImageGapField';
import {
  DIRECTION_OPTIONS,
  LAYOUT_OPTIONS,
  PAGE_MODE_OPTIONS,
  applyDirectionChange
} from './viewerSettingsOptions';
import type { ViewerSurfaceSettings, ViewerDirectionSource } from '../../types/viewer';

// このコンポーネントだけで使う選択肢なので viewerSettingsOptions.ts には置かない
const DIRECTION_SOURCE_OPTIONS = [
  { value: 'user', label: 'ユーザー設定', description: '作品の綴じ方向は帯で提案するだけ' },
  {
    value: 'content',
    label: '作品の設定',
    description: '作品に設定した綴じ方向（無ければ cbz の ComicInfo）を開いた時に自動で適用'
  }
];

interface Props {
  settings: ViewerSurfaceSettings;
  onUpdateSettings: (s: ViewerSurfaceSettings) => void;
  // 渡された場合は余白変更をここに委譲する（連動＝全タイプ書き込み用）。無ければ単一タイプ更新。
  onImageGapChange?: (gap: number) => void;
}

/** コンテンツタイプ1種分のビューア設定（ページ送り / レイアウト / 余白）。ダイアログと設定画面で共用。 */
export function ViewerTypeSettingsFields({ settings, onUpdateSettings, onImageGapChange }: Props) {
  const setGap = (v: number) =>
    onImageGapChange ? onImageGapChange(v) : onUpdateSettings({ ...settings, imageGap: v });
  const isTtb = settings.direction === 'ttb';
  return (
    <div className='space-y-5 text-sm'>
      <ChoiceCardGroup
        label='読み進む方向'
        value={settings.direction}
        onChange={(v) => onUpdateSettings(applyDirectionChange(settings, v))}
        options={DIRECTION_OPTIONS}
      />
      <ChoiceCardGroup
        label='綴じ方向の優先'
        value={settings.directionSource ?? 'user'}
        onChange={(v) =>
          onUpdateSettings({ ...settings, directionSource: v as ViewerDirectionSource })
        }
        options={DIRECTION_SOURCE_OPTIONS}
      />
      {isTtb && (
        <ChoiceCardGroup
          label='ページ送り方式'
          value={settings.pageMode}
          onChange={(v) =>
            onUpdateSettings({ ...settings, pageMode: v as ViewerSurfaceSettings['pageMode'] })
          }
          options={PAGE_MODE_OPTIONS}
        />
      )}
      <ChoiceCardGroup
        label='画像レイアウト'
        value={settings.layout}
        onChange={(v) =>
          onUpdateSettings({ ...settings, layout: v as ViewerSurfaceSettings['layout'] })
        }
        options={LAYOUT_OPTIONS}
        disabled={isTtb}
        disabledNote='縦読み時は利用できません'
      />
      <ImageGapField value={settings.imageGap} onChange={setGap} />
    </div>
  );
}
