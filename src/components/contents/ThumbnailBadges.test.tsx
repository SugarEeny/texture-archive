import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThumbnailBadges } from './ThumbnailBadges';

describe('ThumbnailBadges: 種別バッジの配色', () => {
  it('overlay 未指定(既定)は画像上オーバーレイ用の配色になる', () => {
    render(<ThumbnailBadges contentTypeId='manga' />);
    const badge = screen.getByText('manga');
    expect(badge.className).toContain('bg-on-art-scrim');
    expect(badge.className).toContain('text-on-art-fg');
  });

  it('overlay=false はページのテーマ配色になる（ダークモードで背景と同化しない）', () => {
    render(<ThumbnailBadges contentTypeId='manga' overlay={false} />);
    const badge = screen.getByText('manga');
    expect(badge.className).toContain('bg-secondary');
    expect(badge.className).toContain('text-secondary-foreground');
    expect(badge.className).not.toContain('bg-on-art-scrim');
  });
});

describe('ThumbnailBadges: maturity バッジの配色', () => {
  it('r18 は overlay=true（画像の上）ではテーマに追従しない固定色の塗り（ダークの --destructive だと白文字が 2.88:1）', () => {
    render(<ThumbnailBadges maturityId='r18' maturityName='R18' overlay />);
    const badge = screen.getByText('R18');
    expect(badge.className).toContain('bg-on-art-danger-bg');
    expect(badge.className).toContain('text-on-art-fg');
    expect(badge.className).not.toContain('bg-destructive');
  });

  it('r18 は overlay=false（テーマの面の上）では種別と同じ地 + destructive の文字（ダークで白文字が 2.9:1 になるため）', () => {
    render(<ThumbnailBadges maturityId='r18' maturityName='R18' overlay={false} />);
    const badge = screen.getByText('R18');
    expect(badge.className).toContain('bg-secondary');
    expect(badge.className).toContain('text-destructive');
    expect(badge.className).not.toContain('bg-destructive');
  });

  it('未登録 maturity は overlay=true でも false でも既定の scrim 配色のまま', () => {
    const { unmount } = render(<ThumbnailBadges maturityId='unknown' maturityName='?' overlay />);
    expect(screen.getByText('?').className).toContain('bg-on-art-scrim');
    unmount();

    render(<ThumbnailBadges maturityId='unknown' maturityName='?' overlay={false} />);
    expect(screen.getByText('?').className).toContain('bg-on-art-scrim');
  });
});

describe('ThumbnailBadges: 未指定時の非表示（回帰ガード）', () => {
  it('contentTypeId 未指定なら種別バッジを描画しない', () => {
    render(<ThumbnailBadges maturityId='r18' maturityName='R18' />);
    expect(screen.queryByText('manga')).not.toBeInTheDocument();
  });

  it('maturityName 未指定なら maturity バッジを描画しない', () => {
    render(<ThumbnailBadges contentTypeId='manga' />);
    expect(screen.getByText('manga')).toBeInTheDocument();
    expect(screen.queryByText('R18')).not.toBeInTheDocument();
  });

  it('className を渡すとコンテナに合流する', () => {
    render(<ThumbnailBadges contentTypeId='manga' className='absolute top-1.5 left-1.5' />);
    expect(screen.getByText('manga').parentElement?.className).toContain('absolute');
  });
});

describe('ThumbnailBadges: トラック数', () => {
  it('trackCount を渡すと年齢区分の右に件数が出て、読み上げでは「5 トラック」になる', () => {
    const { container } = render(
      <ThumbnailBadges contentTypeId='audio' maturityId='r18' maturityName='R18' trackCount={5} />
    );
    const chip = screen.getByTestId('track-count');
    expect(chip).toHaveTextContent('5 トラック');
    expect(container.firstElementChild?.lastElementChild).toBe(chip);
    expect(chip.className).toContain('bg-on-art-scrim');
  });

  it('trackCount 未指定なら出さない', () => {
    render(<ThumbnailBadges contentTypeId='audio' />);
    expect(screen.queryByTestId('track-count')).not.toBeInTheDocument();
  });
});
