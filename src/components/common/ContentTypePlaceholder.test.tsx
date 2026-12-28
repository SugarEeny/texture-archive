import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContentTypePlaceholder } from './ContentTypePlaceholder';
import { getContentTypeGradientClass } from '../../utils/contentTypeVisual';

describe('ContentTypePlaceholder', () => {
  it('コンテナに role=img と種別ラベルの aria-label が付く', () => {
    render(<ContentTypePlaceholder contentTypeId='video' />);
    expect(screen.getByRole('img', { name: '動画' })).toBeInTheDocument();
  });

  it('種別ごとに異なるアイコン(svg)が描画される', () => {
    const { container: videoContainer } = render(<ContentTypePlaceholder contentTypeId='video' />);
    const { container: audioContainer } = render(<ContentTypePlaceholder contentTypeId='audio' />);
    expect(videoContainer.querySelector('svg')?.outerHTML).not.toBe(
      audioContainer.querySelector('svg')?.outerHTML
    );
  });

  it('アイコンは装飾のため aria-hidden が付く', () => {
    const { container } = render(<ContentTypePlaceholder contentTypeId='video' />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('未登録の種別 id は不明種別として汎用ラベルになる', () => {
    render(<ContentTypePlaceholder contentTypeId='unknown-type' />);
    expect(screen.getByRole('img', { name: '作品' })).toBeInTheDocument();
  });

  it('contentTypeId 未指定でも汎用ラベルで描画される', () => {
    render(<ContentTypePlaceholder contentTypeId={undefined} />);
    expect(screen.getByRole('img', { name: '作品' })).toBeInTheDocument();
  });

  it('iconSize を指定するとアイコンの size 属性に反映される', () => {
    const { container } = render(<ContentTypePlaceholder contentTypeId='video' iconSize={72} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '72');
  });

  it('iconSize 未指定時は既定サイズ(48)になる', () => {
    const { container } = render(<ContentTypePlaceholder contentTypeId='video' />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '48');
  });

  it('className を渡すとコンテナに追加される', () => {
    render(<ContentTypePlaceholder contentTypeId='video' className='custom-class' />);
    expect(screen.getByTestId('content-type-placeholder')).toHaveClass('custom-class');
  });

  it('コンテナは getContentTypeGradientClass と同じグラデーションクラスを持つ（サムネ contain 時の余白と一致させる契約）', () => {
    render(<ContentTypePlaceholder contentTypeId='video' />);
    const container = screen.getByTestId('content-type-placeholder');
    for (const part of getContentTypeGradientClass('video').split(' ')) {
      expect(container).toHaveClass(part);
    }
  });

  it('tone=dark を渡すと themed とは異なる配色クラスになる（Viewer 常時ダーク chrome 向け）', () => {
    const { container: themed } = render(<ContentTypePlaceholder contentTypeId='video' />);
    const { container: dark } = render(
      <ContentTypePlaceholder contentTypeId='video' tone='dark' />
    );
    expect(themed.querySelector('svg')?.getAttribute('class')).not.toBe(
      dark.querySelector('svg')?.getAttribute('class')
    );
  });

  describe('caption（バリアントラベル等の補助テキスト）', () => {
    it('caption を渡すとアイコン下にテキストが表示される', () => {
      render(<ContentTypePlaceholder contentTypeId='video' caption='本体' />);
      expect(screen.getByText('本体')).toBeInTheDocument();
    });

    it('caption 未指定なら補助テキストは表示されない（従来通りアイコンのみ）', () => {
      render(<ContentTypePlaceholder contentTypeId='video' />);
      const container = screen.getByTestId('content-type-placeholder');
      expect(container.querySelector('span')).not.toBeInTheDocument();
    });

    it('caption 指定時は aria-label が「種別ラベル・caption」になる', () => {
      render(<ContentTypePlaceholder contentTypeId='video' caption='バリアント1' />);
      expect(screen.getByRole('img', { name: '動画・バリアント1' })).toBeInTheDocument();
    });

    it('caption 未指定時の aria-label は種別ラベルのみ（変更なし）', () => {
      render(<ContentTypePlaceholder contentTypeId='video' />);
      expect(screen.getByRole('img', { name: '動画' })).toBeInTheDocument();
    });
  });
});
