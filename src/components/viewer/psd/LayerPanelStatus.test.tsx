import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LayerPanelStatus } from './LayerPanelStatus';

describe('LayerPanelStatus', () => {
  it('idle は「レイヤーを読み込んでいます」を出す', () => {
    render(<LayerPanelStatus status='idle' error={null} retry={vi.fn()} layers={null} />);
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
  });

  it('loading は「レイヤーを読み込んでいます」を出す', () => {
    render(<LayerPanelStatus status='loading' error={null} retry={vi.fn()} layers={null} />);
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
  });

  it('ready でも layers が null なら「レイヤーを読み込んでいます」を出す', () => {
    render(<LayerPanelStatus status='ready' error={null} retry={vi.fn()} layers={null} />);
    expect(screen.getByText('レイヤーを読み込んでいます')).toBeInTheDocument();
  });

  it('error は見出し・理由・再試行を出し、クリックで retry が呼ばれる', () => {
    const retry = vi.fn();
    render(
      <LayerPanelStatus status='error' error='対応していない形式です' retry={retry} layers={null} />
    );
    expect(screen.getByText('このファイルのレイヤーを読み込めませんでした')).toBeInTheDocument();
    expect(screen.getByText('対応していない形式です')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('error で error=null のときは既定の理由文を出す', () => {
    render(<LayerPanelStatus status='error' error={null} retry={vi.fn()} layers={null} />);
    expect(screen.getByText('ファイルが壊れているか、対応していない形式です')).toBeInTheDocument();
  });

  it('ready かつ layers=[] は「レイヤーがありません」を出す', () => {
    render(<LayerPanelStatus status='ready' error={null} retry={vi.fn()} layers={[]} />);
    expect(screen.getByText('レイヤーがありません')).toBeInTheDocument();
  });

  it('ready かつ layers に1件以上あれば null を返す（呼び出し側が行を描く）', () => {
    const { container } = render(
      <LayerPanelStatus
        status='ready'
        error={null}
        retry={vi.fn()}
        layers={[
          {
            id: 1,
            name: 'L',
            kind: 'layer',
            visible: true,
            renderable: true,
            clipped: false,
            thumb: 0
          }
        ]}
      />
    );
    expect(container.firstChild).toBeNull();
  });
});
