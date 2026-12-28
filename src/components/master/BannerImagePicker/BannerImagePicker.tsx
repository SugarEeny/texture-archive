import { useId, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { BANNER_ACCEPT_ATTR } from '@/utils/bannerImage';
import { MODIFIED_BORDER } from '@/components/common/modifiedStyles';
import type { BannerImagePickApi } from '@/hooks/useBannerImagePick';
import { BannerEmptyBand, type BannerDropHandlers } from './BannerEmptyBand';
import { BannerImagePreview } from './BannerImagePreview';
import { BANNER_PICKER_PRESETS, type BannerPickerPreset } from './bannerPickerPresets';

interface Props {
  /** `useBannerImagePick` の返り値のうち、この欄が使う部分だけ */
  pick: Pick<
    BannerImagePickApi,
    'displayUrl' | 'fileName' | 'isDirty' | 'error' | 'select' | 'clear' | 'reset'
  >;
  /** 文言・比率・帯の高さの組。既定はプランのバナー */
  preset?: BannerPickerPreset;
}

/**
 * プラン編集ダイアログの「バナー画像」欄。状態は `useBannerImagePick` が持ち、ここは表示と入力の受け口だけ。
 * ラベル・変更ありの枠（警告色）・リセットは EntityFormDialog の FieldRenderer と同じ作法に揃える。
 * 枠色の優先順位は エラー > ドラッグ中 > 変更あり。
 */
export function BannerImagePicker({ pick, preset = 'planBanner' }: Props) {
  const { label } = BANNER_PICKER_PRESETS[preset];
  const { displayUrl, fileName, isDirty, error, select, clear, reset } = pick;
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const labelId = useId();

  const tone = error
    ? 'border-destructive'
    : isDragOver
      ? 'border-primary'
      : isDirty
        ? MODIFIED_BORDER
        : undefined;

  const openFileDialog = () => inputRef.current?.click();

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // 同じファイルを選び直しても change が届くよう、選んだ後で空に戻す
    e.target.value = '';
    if (file) select(file);
  }

  const drop: BannerDropHandlers = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setIsDragOver(true);
    },
    onDragLeave: () => setIsDragOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) select(file);
    }
  };

  return (
    <div role='group' aria-labelledby={labelId}>
      <div className='mb-1 flex items-center gap-1.5'>
        <Label id={labelId}>{label}</Label>
        {isDirty && (
          <button
            type='button'
            onClick={reset}
            className='text-muted-foreground hover:text-foreground'
            aria-label='リセット'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      {displayUrl ? (
        <BannerImagePreview
          url={displayUrl}
          fileName={fileName}
          tone={tone}
          drop={drop}
          onOpen={openFileDialog}
          onClear={clear}
          preset={preset}
        />
      ) : (
        <BannerEmptyBand tone={tone} drop={drop} onOpen={openFileDialog} preset={preset} />
      )}
      {error && (
        <p role='alert' className='mt-1.5 text-xs text-destructive'>
          {error}
        </p>
      )}
      <input
        ref={inputRef}
        data-testid='banner-file-input'
        type='file'
        accept={BANNER_ACCEPT_ATTR}
        className='hidden'
        onChange={handleChange}
      />
    </div>
  );
}
