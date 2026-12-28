import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { UnifiedModal } from '../UnifiedModal';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from './SettingSwitchRow';
import { ViewerTypeSettingsFields } from './ViewerTypeSettingsFields';
import { ContentDirectionField } from './ContentDirectionField';
import {
  QUALITY_OPTIONS,
  INTERPOLATION_OPTIONS,
  buildInterpolationNote,
  FIT_UPSCALE_NOTE
} from './viewerSettingsOptions';
import type { ImageInterpolation, ViewerSurfaceSettings } from '../../types/viewer';
import type { PageQualityMode } from '../../types/pageQuality';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: ViewerSurfaceSettings;
  onUpdateSettings: (s: ViewerSurfaceSettings) => void;
  pageQualityMode: PageQualityMode;
  onChangePageQualityMode: (m: PageQualityMode) => void;
  pageQualityLocked?: boolean;
  /**
   * 拡大時の補間。1オブジェクトにまとめているのは props 10 超を避けるため。
   * ここでの変更は**保存されない**（この作品を開いている間だけ）。他のビューア設定と
   * 挙動が違うので、注記（buildInterpolationNote）を必ず出す。
   */
  interpolation: {
    mode: ImageInterpolation;
    /** タグルールが効いているときだけ、その出どころのタグ名 */
    ruleTagLabel: string | null;
    onChange: (mode: ImageInterpolation) => void;
  };
  /**
   * 全体表示で原寸より大きく引き伸ばすか。interpolation と同じく
   * ここでの変更は**保存されない**（この作品を開いている間だけ）。
   */
  fitUpscale: {
    enabled: boolean;
    onChange: (enabled: boolean) => void;
  };
  /** 作品そのものの綴じ方向（Content.readingDirection）。interpolation/fitUpscale と同じ1オブジェクト方式 */
  contentDirection: {
    value: 'rtl' | 'ltr' | null;
    onChange: (v: 'rtl' | 'ltr' | null) => void;
  };
}

export function ViewerSettingsDialog({
  open,
  onOpenChange,
  settings,
  onUpdateSettings,
  pageQualityMode,
  onChangePageQualityMode,
  pageQualityLocked,
  interpolation,
  fitUpscale,
  contentDirection
}: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          ビューア設定
        </DialogPrimitive.Title>
        <button
          type='button'
          onClick={() => onOpenChange(false)}
          title='閉じる'
          className='p-1 rounded-sm hover:bg-accent'
        >
          <X className='size-4' />
        </button>
      </div>
      <div className='flex-1 min-h-0 overflow-y-auto p-5 space-y-5 text-sm'>
        <ViewerTypeSettingsFields settings={settings} onUpdateSettings={onUpdateSettings} />
        <ContentDirectionField
          value={contentDirection.value}
          onChange={contentDirection.onChange}
        />
        <ChoiceCardGroup
          label='画質'
          value={pageQualityMode}
          onChange={(v) => onChangePageQualityMode(v as PageQualityMode)}
          options={QUALITY_OPTIONS}
          disabled={pageQualityLocked}
          disabledNote='PDF は軽量画質（長辺2048px）固定です'
        />
        <SettingSwitchRow
          label='全体表示で引き伸ばす'
          checked={fitUpscale.enabled}
          onChange={fitUpscale.onChange}
          description={FIT_UPSCALE_NOTE}
        />
        <ChoiceCardGroup
          label='拡大時の補間'
          value={interpolation.mode}
          onChange={(v) => interpolation.onChange(v as ImageInterpolation)}
          options={INTERPOLATION_OPTIONS}
          description={buildInterpolationNote(interpolation.ruleTagLabel)}
        />
      </div>
    </UnifiedModal>
  );
}
