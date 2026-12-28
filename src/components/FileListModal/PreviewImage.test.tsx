import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PreviewImage } from './PreviewImage';

describe('PreviewImage', () => {
  it('previewUrl があれば ViewerThumbImage が描画されスピナーが初期表示される', () => {
    render(<PreviewImage previewUrl='/api/img?q=light' isImage imgTestId='preview-image' />);
    expect(screen.getByTestId('thumb-spinner')).toBeInTheDocument();
    // imgTestId が <img> に転送されている
    expect(screen.getByTestId('preview-image')).toBeInTheDocument();
  });

  it('previewUrl なし & isExtracting=true のとき preview-loading スピナーが表示される', () => {
    render(<PreviewImage isImage isExtracting />);
    expect(screen.getByTestId('preview-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('thumb-spinner')).not.toBeInTheDocument();
  });

  it('previewUrl なし & isImage=true & isExtracting=false のとき ImageIcon が表示される', () => {
    const { container } = render(<PreviewImage isImage />);
    // 読み込み中の表示やエラーアイコンではなく ImageIcon（lucide-react SVG）が表示される
    expect(screen.queryByTestId('preview-loading')).not.toBeInTheDocument();
    expect(screen.queryByTestId('thumb-spinner')).not.toBeInTheDocument();
    // SVG が描画されていること（lucide-react は svg を使う）
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('previewUrl なし & isImage=false のとき FileText アイコンが表示される', () => {
    const { container } = render(<PreviewImage isImage={false} />);
    expect(screen.queryByTestId('preview-loading')).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
