import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CardVariantThumbnail } from './CardVariantThumbnail';
import type { VariantGroupMember } from '../../types/ui';

const members: VariantGroupMember[] = [
  {
    id: 1,
    title: '本体',
    label: null,
    contentTypeId: 'manga',
    thumbnailUrl: '/a.jpg',
    isMain: true
  },
  {
    id: 2,
    title: '変種A',
    label: 'A',
    contentTypeId: 'manga',
    thumbnailUrl: '/b.jpg',
    isMain: false
  },
  {
    id: 3,
    title: '変種B',
    label: 'B',
    contentTypeId: 'manga',
    thumbnailUrl: '/c.jpg',
    isMain: false
  }
];

describe('CardVariantThumbnail', () => {
  it('先頭(index=0)では左矢印が非表示、右矢印は表示される', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.queryByLabelText('前のバリアント')).not.toBeInTheDocument();
    expect(screen.getByLabelText('次のバリアント')).toBeInTheDocument();
  });

  it('末尾(index=count-1)では右矢印が非表示、左矢印は表示される', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={2}
        isFirst={false}
        isLast
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.getByLabelText('前のバリアント')).toBeInTheDocument();
    expect(screen.queryByLabelText('次のバリアント')).not.toBeInTheDocument();
  });

  it('中間では両矢印が表示される', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.getByLabelText('前のバリアント')).toBeInTheDocument();
    expect(screen.getByLabelText('次のバリアント')).toBeInTheDocument();
  });

  it('右矢印クリックで onNext が呼ばれ、親要素への click 伝播は止まる', () => {
    const onNext = vi.fn();
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <CardVariantThumbnail
          members={members}
          index={0}
          isFirst
          isLast={false}
          onPrev={vi.fn()}
          onNext={onNext}
        />
      </div>
    );
    fireEvent.click(screen.getByLabelText('次のバリアント'));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('左矢印クリックで onPrev が呼ばれる', () => {
    const onPrev = vi.fn();
    render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={onPrev}
        onNext={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText('前のバリアント'));
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('index に応じてトラックの transform が translateX(calc(-index*100% + 0px)) になる', () => {
    const { container, rerender } = render(
      <CardVariantThumbnail
        members={members}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    const track = container.querySelector('[data-testid="variant-track"]') as HTMLElement;
    expect(track.style.transform).toBe('translateX(calc(0% + 0px))');

    rerender(
      <CardVariantThumbnail
        members={members}
        index={2}
        isFirst={false}
        isLast
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(track.style.transform).toBe('translateX(calc(-200% + 0px))');
  });

  it('ドラッグ中（isDragging）は transform に dragDx が加算され transition が none になる', () => {
    const { container } = render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
        dragDx={-50}
        isDragging
      />
    );
    const track = container.querySelector('[data-testid="variant-track"]') as HTMLElement;
    expect(track.style.transform).toBe('translateX(calc(-100% + -50px))');
    expect(track.style.transition).toBe('none');
  });

  it('各スライドの img も表示設定の CSS 変数に従う（object-cover 固定にしない）', () => {
    const { container } = render(
      <CardVariantThumbnail
        members={members}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    const imgs = container.querySelectorAll('img');
    expect(imgs.length).toBeGreaterThan(0);
    imgs.forEach((img) => {
      expect(img.className).toContain('ta-thumb-fit');
      expect(img.className).not.toContain('object-cover');
    });
  });

  it('各スライドの img は自分の contentTypeId に応じたグラデーションを下地に持つ（種別ごとに異なる）', () => {
    const mixedMembers: VariantGroupMember[] = [
      {
        id: 1,
        title: '本体',
        label: null,
        contentTypeId: 'video',
        thumbnailUrl: '/a.jpg',
        isMain: true
      },
      {
        id: 2,
        title: '変種A',
        label: 'A',
        contentTypeId: 'novel',
        thumbnailUrl: '/b.jpg',
        isMain: false
      }
    ];
    const { container } = render(
      <CardVariantThumbnail
        members={mixedMembers}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    const imgs = container.querySelectorAll('img');
    expect(imgs[0].className).toContain('from-blue-500/15');
    expect(imgs[1].className).toContain('from-amber-500/15');
  });

  it('非ドラッグ時（既定）は従来の 320ms transition が付く（矢印・ホイール切替アニメの回帰防止）', () => {
    const { container } = render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    const track = container.querySelector('[data-testid="variant-track"]') as HTMLElement;
    expect(track.style.transition).toBe('transform 320ms cubic-bezier(0.16, 1, 0.3, 1)');
  });

  it('showArrows=false の場合、中間でも両矢印とも非表示になる', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
        showArrows={false}
      />
    );
    expect(screen.queryByLabelText('前のバリアント')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('次のバリアント')).not.toBeInTheDocument();
  });

  it('hover-overlay（暗転レイヤー）が描画され、矢印より先にDOM配置される（矢印を暗転の影響から除外するため）', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    const overlay = screen.getByTestId('hover-overlay');
    const prevButton = screen.getByLabelText('前のバリアント');
    expect(overlay.className).toContain('pointer-events-none');
    expect(
      overlay.compareDocumentPosition(prevButton) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('hoverOverlayHidden=true の場合、hover-overlay に hidden クラスが付く', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
        hoverOverlayHidden
      />
    );
    expect(screen.getByTestId('hover-overlay')).toHaveClass('hidden');
  });

  it('左右の矢印ボタンはホバー時に拡大するクラスを持つ', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.getByLabelText('前のバリアント').className).toContain('hover:scale-110');
    expect(screen.getByLabelText('次のバリアント').className).toContain('hover:scale-110');
  });

  it('矢印はタッチ端末（hover:none）向けに常時表示クラスを持つ', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={1}
        isFirst={false}
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.getByLabelText('前のバリアント').className).toContain('touch:opacity-100');
    expect(screen.getByLabelText('次のバリアント').className).toContain('touch:opacity-100');
  });

  it('全メンバー数分の画像が描画される', () => {
    render(
      <CardVariantThumbnail
        members={members}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.getByAltText('本体')).toBeInTheDocument();
    expect(screen.getByAltText('変種A')).toBeInTheDocument();
    expect(screen.getByAltText('変種B')).toBeInTheDocument();
  });

  it('thumbnailUrl が null のメンバーは種別プレースホルダーを表示する（壊れた画像アイコンにしない）', () => {
    const withMissingThumb: VariantGroupMember[] = [
      { ...members[0], thumbnailUrl: null },
      members[1]
    ];
    render(
      <CardVariantThumbnail
        members={withMissingThumb}
        index={0}
        isFirst
        isLast={false}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />
    );
    expect(screen.getAllByTestId('content-type-placeholder')).toHaveLength(1);
    expect(screen.queryByAltText('本体')).not.toBeInTheDocument();
    expect(screen.getByAltText('変種A')).toBeInTheDocument();
  });

  describe('サムネ無しスライドのバリアントラベル表示', () => {
    const noThumbMembers: VariantGroupMember[] = [
      { ...members[0], thumbnailUrl: null, label: null }, // 本体・label無し
      { ...members[1], thumbnailUrl: null, label: 'A' }, // バリアント・labelあり
      { ...members[2], thumbnailUrl: null, label: null } // バリアント・label無し
    ];

    it('本体は "main"、label ありはそのラベル、label 無しバリアントは連番でラベル表示される', () => {
      render(
        <CardVariantThumbnail
          members={noThumbMembers}
          index={0}
          isFirst
          isLast={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
        />
      );
      expect(screen.getByText('main')).toBeInTheDocument();
      expect(screen.getByText('A')).toBeInTheDocument();
      expect(screen.getByText('variant2')).toBeInTheDocument();
    });

    it('実サムネイル画像があるスライドにはラベルを表示しない', () => {
      render(
        <CardVariantThumbnail
          members={members}
          index={0}
          isFirst
          isLast={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
        />
      );
      expect(screen.queryByTestId('content-type-placeholder')).not.toBeInTheDocument();
      expect(screen.queryByText('main')).not.toBeInTheDocument();
    });
  });
});
