import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  DocumentPageMode,
  DocumentWritingModeSetting
} from '../../../utils/document/viewerSettings';

interface Props {
  writingMode: DocumentWritingModeSetting;
  pageMode: DocumentPageMode;
  visible: boolean;
}

/**
 * 文章ビューアーを開いた直後に「読み進む方向」を短時間オーバーレイ表示する（画像ビューアーの
 * ViewerDirectionIndicator と同意匠）。書字方向 × ページ送り方式の4通りでアイコンとラベルを切り替える。
 * 縦書きスクロール（=横スクロール）は画像側の語彙に無いため専用に持つ。
 */
export function DocumentDirectionIndicator({ writingMode, pageMode, visible }: Props) {
  const { Icon, label } = resolveIndicator(writingMode, pageMode);
  return (
    <div className='absolute inset-0 flex items-center justify-center pointer-events-none z-40'>
      <div
        className={`rounded-xl bg-on-art-scrim px-6 py-4 text-on-art-fg flex flex-col items-center gap-2 transition-opacity duration-500 ${visible ? 'opacity-100' : 'opacity-0'}`}
      >
        <Icon className='size-8' />
        <span className='text-sm'>{label}</span>
      </div>
    </div>
  );
}

function resolveIndicator(
  writingMode: DocumentWritingModeSetting,
  pageMode: DocumentPageMode
): { Icon: LucideIcon; label: string } {
  if (pageMode === 'scroll') {
    // 横書き=縦スクロール（下方向）/ 縦書き=横スクロール（右→左）
    return writingMode === 'vertical'
      ? { Icon: ArrowLeft, label: '横スクロール' }
      : { Icon: ArrowDown, label: '縦スクロール' };
  }
  // ページめくり: 縦書きは右→左送り、横書きは左→右送り
  return writingMode === 'vertical'
    ? { Icon: ArrowLeft, label: '縦書き' }
    : { Icon: ArrowRight, label: '横書き' };
}
