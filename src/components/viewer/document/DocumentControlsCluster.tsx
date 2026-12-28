import { AlignLeft, AlignStartVertical, Coffee, Maximize, Minimize, Moon, Sun } from 'lucide-react';
import { Button } from '../../ui/button';
import type { NativeFullscreenApi } from '../../../hooks/viewer/useNativeFullscreen';
import type {
  DocumentTheme,
  DocumentViewerSettings
} from '../../../utils/document/viewerSettings';
import { FLOATING_ICON } from '../floatingMenuStyles';
import { DocumentFontSizeControl } from './DocumentFontSizeControl';

/** テーマ巡回順（白 → セピア → 黒 → 白）。読書中に1タップで切り替える用途 */
const THEME_ORDER: DocumentTheme[] = ['light', 'sepia', 'dark'];
const THEME_LABELS: Record<DocumentTheme, string> = {
  light: '白',
  sepia: 'セピア',
  dark: '黒'
};
const THEME_ICONS: Record<DocumentTheme, React.ComponentType<{ className?: string }>> = {
  light: Sun,
  sepia: Coffee,
  dark: Moon
};

interface Props {
  settings: DocumentViewerSettings;
  onChange: (patch: Partial<DocumentViewerSettings>) => void;
  fullscreen: NativeFullscreenApi;
}

/**
 * 下部バー右側の操作群（文字サイズ ± / 縦横書き / テーマ / 全画面）。
 * 画像ビューアーの ViewerZoomCluster と同じ並び・スタイルで compact / 通常の両方に置く。
 */
export function DocumentControlsCluster({ settings, onChange, fullscreen }: Props) {
  const isVertical = settings.writingMode === 'vertical';
  const ThemeIcon = THEME_ICONS[settings.theme];
  const nextTheme =
    THEME_ORDER[(THEME_ORDER.indexOf(settings.theme) + 1) % THEME_ORDER.length];

  return (
    <div className='flex items-center gap-2'>
      <DocumentFontSizeControl
        fontSize={settings.fontSize}
        onChange={(fontSize) => onChange({ fontSize })}
      />
      <Button
        variant='ghost'
        size='icon'
        onClick={() => onChange({ writingMode: isVertical ? 'horizontal' : 'vertical' })}
        title={isVertical ? '横書きにする' : '縦書きにする'}
        className={FLOATING_ICON}
      >
        {isVertical ? <AlignLeft className='size-5' /> : <AlignStartVertical className='size-5' />}
      </Button>
      <Button
        variant='ghost'
        size='icon'
        onClick={() => onChange({ theme: nextTheme })}
        title={`テーマ切替（現在: ${THEME_LABELS[settings.theme]}）`}
        className={FLOATING_ICON}
      >
        <ThemeIcon className='size-5' />
      </Button>
      {fullscreen.supported && (
        <Button
          variant='ghost'
          size='icon'
          onClick={fullscreen.toggle}
          title={fullscreen.isFullscreen ? '全画面解除' : '全画面'}
          className={FLOATING_ICON}
        >
          {fullscreen.isFullscreen ? (
            <Minimize className='size-5' />
          ) : (
            <Maximize className='size-5' />
          )}
        </Button>
      )}
    </div>
  );
}
