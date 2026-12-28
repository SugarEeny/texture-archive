import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ViewerDirectionIndicator } from './ViewerDirectionIndicator';

describe('ViewerDirectionIndicator', () => {
  it('visible=true のとき opacity-100 クラスが付く', () => {
    const { container } = render(<ViewerDirectionIndicator direction='ltr' visible={true} />);
    const inner = container.querySelector('[class*="opacity-100"]');
    expect(inner).toBeTruthy();
  });

  it('visible=false のとき opacity-0 クラスが付く（DOM は残る）', () => {
    const { container } = render(<ViewerDirectionIndicator direction='ltr' visible={false} />);
    const inner = container.querySelector('[class*="opacity-0"]');
    expect(inner).toBeTruthy();
  });

  it('direction=rtl で「右綴じ」を表示し ArrowLeft アイコンを含む', () => {
    const { container } = render(<ViewerDirectionIndicator direction='rtl' visible={true} />);
    expect(screen.getByText('右綴じ')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-left')).toBeTruthy();
  });

  it('direction=ltr で「左綴じ」を表示し ArrowRight アイコンを含む', () => {
    const { container } = render(<ViewerDirectionIndicator direction='ltr' visible={true} />);
    expect(screen.getByText('左綴じ')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-right')).toBeTruthy();
  });

  it('direction=ttb, pageMode=paged で「縦めくり」を表示し ArrowDown アイコンを含む', () => {
    const { container } = render(
      <ViewerDirectionIndicator direction='ttb' pageMode='paged' visible={true} />
    );
    expect(screen.getByText('縦めくり')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-down')).toBeTruthy();
  });

  it('direction=ttb, pageMode=scroll で「縦スクロール」を表示し ArrowUpDown アイコンを含む', () => {
    const { container } = render(
      <ViewerDirectionIndicator direction='ttb' pageMode='scroll' visible={true} />
    );
    expect(screen.getByText('縦スクロール')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-up-down')).toBeTruthy();
  });

  it('direction=ttb, pageMode 未指定は「縦めくり」にフォールバック', () => {
    render(<ViewerDirectionIndicator direction='ttb' visible={true} />);
    expect(screen.getByText('縦めくり')).toBeInTheDocument();
  });
});
