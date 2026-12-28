/**
 * 責務: 表示済みの psd ページが読み込み中（合成画像を待っている間）に出す表示。
 *       150ms 待ってから出す（すぐ終わる読み込みでは点滅させない）
 * 利用元: ViewerPageImage（`view.kind === 'image' && view.psdName !== null` かつ読み込み中）
 * 依存: なし
 * 注意: 色は on-art 固定（作品画像の上に乗るため、テーマに追従させない）。
 *       スピナーは SVG に直接 CSS transform を当てず、ラッパ div を回す（GPU 合成のため）
 */
import { useEffect, useState } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';

const LOADING_DELAY_MS = 150;

interface Props {
  /** psd ファイル名。未確定なら「PSD」に落とす */
  name: string | null;
}

export function ViewerPsdLoading({ name }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), LOADING_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div className='flex flex-col items-center gap-3.5 px-4 text-center text-on-art-fg'>
      <span className='text-[15px] font-bold'>{name ?? 'PSD'} を読み込み中…</span>
      <BrandSpinner size={56} onArt />
      <span className='max-w-[22.5rem] text-xs text-on-art-fg/60'>
        初回はサーバーで描画するため、数秒かかることがあります
      </span>
    </div>
  );
}
