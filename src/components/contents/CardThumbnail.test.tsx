import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

// useProcessingStatus をモック
let mockProcessingInfo: ProcessingInfo | null = null;
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockProcessingInfo
}));

// NewContentBadge が useLocation でゴミ箱を判定する（Router を張らずに済ませる）
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/contents', search: '' })
}));

import { CardThumbnail } from './CardThumbnail';
import { resetNewBadgeSettingForTest } from '../../utils/newBadgeSettingStore';
import { seedNewBadgeSetting } from '../../test-utils/seedNewBadgeSetting';
import { Content, CardVariantMember } from '../../types/ui';
import {
  getCardVariantMemberId,
  setCardVariantMemberId,
  resetCardVariantStoreForTest
} from '../../utils/cardVariantStore';

const baseProduct: Content = {
  id: 1,
  title: 'テストコンテンツ',
  publisherName: '',
  creatorList: [],
  tags: [],
  price: null,
  platformName: '',
  platformType: 'purchase',
  purchaseDate: null,
  rating: null,
  progressPercent: null,
  isCompleted: false,
  hasOwnProgress: false,
  lastReadPosition: null,
  lastReadFileIndex: null,
  currentFileLength: null,
  fileCount: 1,
  positionPercent: null,
  maturity: 'all',
  type: 'manga',
  thumbnailUrl: undefined,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z'
};

describe('CardThumbnail', () => {
  beforeEach(() => {
    mockProcessingInfo = null;
    resetCardVariantStoreForTest();
    resetNewBadgeSettingForTest();
  });

  describe('新着バッジ', () => {
    const freshProduct: Content = {
      ...baseProduct,
      type: 'manga',
      progressPercent: 50,
      createdAt: new Date().toISOString()
    };

    it('新着の作品では「新着」が左下に出る', async () => {
      await seedNewBadgeSetting();
      render(<CardThumbnail product={freshProduct} imgError={false} onImgError={vi.fn()} />);
      expect(screen.getByText('新着')).toHaveClass('absolute', 'bottom-2.25', 'left-1.5');
    });

    it('チップは進捗バーより DOM で前にある（シーク領域・吹き出しを覆わない）', async () => {
      await seedNewBadgeSetting();
      render(<CardThumbnail product={freshProduct} imgError={false} onImgError={vi.fn()} />);
      const chip = screen.getByText('新着');
      const bar = screen.getByTestId('progress-bar-container');
      expect(chip.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('チップがあっても seek-zone のクリックで onSeek が呼ばれる', async () => {
      await seedNewBadgeSetting();
      const onSeek = vi.fn();
      render(
        <CardThumbnail
          product={freshProduct}
          imgError={false}
          onImgError={vi.fn()}
          onSeek={onSeek}
          formatSeekLabel={vi.fn()}
        />
      );
      const zone = screen.getByTestId('seek-zone');
      fireEvent.mouseMove(zone, { clientX: 0 });
      fireEvent.click(zone);
      expect(onSeek).toHaveBeenCalled();
    });
  });

  it('サムネイルなし時のコンテナに地（bg-muted）が敷かれる', () => {
    const { container } = render(
      <CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveClass('bg-muted');
  });

  it('サムネイルなし時は種別(type)に応じたプレースホルダーを表示する', () => {
    render(
      <CardThumbnail
        product={{ ...baseProduct, type: 'video' }}
        imgError={false}
        onImgError={vi.fn()}
      />
    );
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '動画' })).toBeInTheDocument();
  });

  it('サムネイルあり時もコンテナに地（bg-muted）が敷かれる', () => {
    const { container } = render(
      <CardThumbnail
        product={{ ...baseProduct, thumbnailUrl: '/api/media/1/thumbnail' }}
        imgError={false}
        onImgError={vi.fn()}
      />
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveClass('bg-muted');
  });

  it('単体サムネの img は object-cover 固定ではなく表示設定の CSS 変数に従う', () => {
    render(
      <CardThumbnail
        product={{ ...baseProduct, thumbnailUrl: '/api/media/1/thumbnail' }}
        imgError={false}
        onImgError={vi.fn()}
      />
    );
    const img = screen.getByTestId('card-thumbnail').querySelector('img');
    expect(img?.className).toContain('ta-thumb-fit');
    expect(img?.className).not.toContain('object-cover');
  });

  it('単体サムネの img は種別に応じたグラデーションを下地に持つ（contain 時の余白がプレースホルダーと一致する）', () => {
    render(
      <CardThumbnail
        product={{ ...baseProduct, type: 'video', thumbnailUrl: '/api/media/1/thumbnail' }}
        imgError={false}
        onImgError={vi.fn()}
      />
    );
    const img = screen.getByTestId('card-thumbnail').querySelector('img');
    expect(img?.className).toContain('bg-gradient-to-br');
    expect(img?.className).toContain('from-blue-500/15');
  });

  it('処理中情報なしの場合は ProcessingOverlay が表示されない', () => {
    render(<CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />);
    expect(screen.queryByTestId('processing-overlay')).not.toBeInTheDocument();
  });

  it('uploading 中は ProcessingOverlay が表示される', () => {
    mockProcessingInfo = { status: 'uploading', progress: 50, label: 'アップロード中 50%' };
    render(<CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />);
    expect(screen.getByTestId('processing-overlay')).toBeInTheDocument();
    expect(screen.getByText('アップロード中 50%')).toBeInTheDocument();
  });

  it('処理中はホバーオーバーレイが非表示になる', () => {
    mockProcessingInfo = { status: 'uploading', progress: 20, label: 'アップロード中 20%' };
    render(<CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />);
    expect(screen.getByTestId('hover-overlay')).toHaveClass('hidden');
  });

  it('非処理中はホバーオーバーレイが表示される', () => {
    render(<CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />);
    expect(screen.getByTestId('hover-overlay')).not.toHaveClass('hidden');
  });

  it('サムネクリックで onClick がアクティブアイテム(本体)付きで呼ばれる', () => {
    const onClick = vi.fn();
    render(
      <CardThumbnail
        product={baseProduct}
        imgError={false}
        onImgError={vi.fn()}
        onClick={onClick}
      />
    );
    fireEvent.click(screen.getByTestId('card-thumbnail'));
    expect(onClick).toHaveBeenCalledTimes(1);
    const [, item] = onClick.mock.calls[0];
    expect(item).toMatchObject({ id: baseProduct.id, contentTypeId: baseProduct.type });
  });

  describe('ホバーオーバーレイ（一律暗転・拡大/ぼかし/ボタンは廃止）', () => {
    it('hover-overlay は一律暗転クラスと pointer-events-none を持つ（ボタンは含まない）', () => {
      render(<CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />);
      const overlay = screen.getByTestId('hover-overlay');
      expect(overlay.className).toContain('group-hover/thumb:bg-black/20');
      expect(overlay.className).toContain('pointer-events-none');
      expect(screen.queryByText('続きから')).not.toBeInTheDocument();
      expect(screen.queryByText('最初から')).not.toBeInTheDocument();
      expect(screen.queryByText('再生')).not.toBeInTheDocument();
    });

    it('サムネ画像に拡大/ぼかし系クラスは付与されない', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, thumbnailUrl: '/api/media/1/thumbnail' }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      const img = screen.getByAltText('テストコンテンツ');
      expect(img.className).not.toMatch(/scale-105|blur/);
    });
  });

  describe('複数ファイル動画 (TrackList)', () => {
    const multiVideoProduct: Content = {
      ...baseProduct,
      type: 'video',
      fileCount: 2,
      files: [
        { fileIndex: 0, fileName: 'ep1.mp4', length: 60000 },
        { fileIndex: 1, fileName: 'ep2.mp4', length: 90000 }
      ]
    };

    it('複数ファイル動画は TrackList と hover-overlay の両方を持つ（閉じている間は他のカードと同じ暗転）', () => {
      render(
        <CardThumbnail
          product={multiVideoProduct}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.getByTestId('track-list')).not.toHaveClass('opacity-100');
      expect(screen.getByTestId('hover-overlay')).toBeInTheDocument();
    });

    it('複数ファイル動画: TrackList に各ファイルの行が描画される', () => {
      render(
        <CardThumbnail
          product={multiVideoProduct}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.getAllByTestId('track-row')).toHaveLength(2);
    });

    it('単一ファイル動画は hover-overlay を表示する（TrackList なし）', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, type: 'video', fileCount: 1 }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      expect(screen.queryByTestId('track-list')).not.toBeInTheDocument();
      expect(screen.getByTestId('hover-overlay')).toBeInTheDocument();
    });

    it('サムネクリックで TrackList が開き onClick は呼ばれない（端末を問わない）', () => {
      const onClick = vi.fn();
      render(
        <CardThumbnail
          product={multiVideoProduct}
          imgError={false}
          onImgError={vi.fn()}
          onClick={onClick}
          onSeekFile={vi.fn()}
        />
      );
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');
      expect(onClick).not.toHaveBeenCalled();
    });

    const renderMulti = (props: Partial<React.ComponentProps<typeof CardThumbnail>> = {}) =>
      render(
        <CardThumbnail
          product={multiVideoProduct}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
          {...props}
        />
      );

    it('開いたままマウスがサムネから離れると閉じる', () => {
      renderMulti();
      const thumb = screen.getByTestId('card-thumbnail');
      fireEvent.click(thumb);
      fireEvent.pointerLeave(thumb, { pointerType: 'mouse' });
      expect(screen.getByTestId('track-list')).not.toHaveClass('opacity-100');
    });

    it('タッチの pointerleave（指を離しただけ）では閉じず、外側タップで閉じる', () => {
      renderMulti();
      const thumb = screen.getByTestId('card-thumbnail');
      fireEvent.click(thumb);
      fireEvent.pointerLeave(thumb, { pointerType: 'touch' });
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');
      fireEvent.pointerDown(document.body);
      expect(screen.getByTestId('track-list')).not.toHaveClass('opacity-100');
    });

    it('選択モード中のクリックでは開かない', () => {
      renderMulti({ onSelectIntent: () => true });
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.getByTestId('track-list')).not.toHaveClass('opacity-100');
    });

    it('開いたまま別作品が流れ込んだら（仮想リストの再利用）閉じる', () => {
      const { rerender } = renderMulti();
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      rerender(
        <CardThumbnail
          product={{ ...multiVideoProduct, id: 2 }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.getByTestId('track-list')).not.toHaveClass('opacity-100');
    });

    it('複数トラックの動画・音声だけトラック数を出す', () => {
      const { unmount } = renderMulti();
      expect(screen.getByTestId('track-count')).toHaveTextContent('2 トラック');
      unmount();
      const single = renderMulti({ product: { ...baseProduct, type: 'video', fileCount: 1 } });
      expect(screen.queryByTestId('track-count')).not.toBeInTheDocument();
      single.unmount();
      renderMulti({ product: { ...baseProduct, type: 'manga', fileCount: 3 } });
      expect(screen.queryByTestId('track-count')).not.toBeInTheDocument();
    });
  });

  describe('音声コンテンツ (TrackList / シーク)', () => {
    const multiAudioProduct: Content = {
      ...baseProduct,
      type: 'audio',
      fileCount: 2,
      files: [
        { fileIndex: 0, fileName: '01.mp3', length: 180000 },
        { fileIndex: 1, fileName: '02.mp3', length: 200000 }
      ]
    };

    it('複数トラック音声は TrackList と hover-overlay の両方を持つ', () => {
      render(
        <CardThumbnail
          product={multiAudioProduct}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.getByTestId('track-list')).toBeInTheDocument();
      expect(screen.getAllByTestId('track-row')).toHaveLength(2);
      expect(screen.getByTestId('hover-overlay')).toBeInTheDocument();
    });

    it('voice タイプも複数トラックで TrackList を表示する', () => {
      render(
        <CardThumbnail
          product={{ ...multiAudioProduct, type: 'voice' }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.getByTestId('track-list')).toBeInTheDocument();
    });

    it('単一トラック音声は hover-overlay を表示し seek-zone が有効', () => {
      render(
        <CardThumbnail
          product={{
            ...baseProduct,
            type: 'audio',
            fileCount: 1,
            progressPercent: 50,
            files: [{ fileIndex: 0, fileName: '01.mp3', length: 180000 }]
          }}
          imgError={false}
          onImgError={vi.fn()}
          onSeek={vi.fn()}
          formatSeekLabel={vi.fn()}
        />
      );
      expect(screen.queryByTestId('track-list')).not.toBeInTheDocument();
      expect(screen.getByTestId('hover-overlay')).toBeInTheDocument();
      expect(screen.getByTestId('seek-zone')).toBeInTheDocument();
    });
  });

  describe('進捗バー吹き出し', () => {
    it('progressPercent と positionPercent と label があれば吹き出しが表示される', () => {
      render(
        <CardThumbnail
          product={{
            ...baseProduct,
            progressPercent: 50,
            positionPercent: 41,
            lastReadPosition: 50,
            lastReadFileIndex: 0,
            currentFileLength: 120,
            fileCount: 1
          }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      expect(screen.getByTestId('progress-tooltip')).toBeInTheDocument();
      expect(screen.getByText('50 / 120')).toBeInTheDocument();
    });

    it('progressPercent が null なら吹き出しは表示されない', () => {
      render(
        <CardThumbnail
          product={{
            ...baseProduct,
            progressPercent: null,
            positionPercent: 41,
            lastReadPosition: 50,
            lastReadFileIndex: 0,
            currentFileLength: 120
          }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      expect(screen.queryByTestId('progress-tooltip')).not.toBeInTheDocument();
    });
  });

  describe('シークゾーン（任意位置開始）: image/単一ファイル動画のみ対象', () => {
    it('image系(manga)は seek-zone が表示される', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, type: 'manga', progressPercent: 50 }}
          imgError={false}
          onImgError={vi.fn()}
          onSeek={vi.fn()}
          formatSeekLabel={vi.fn()}
        />
      );
      expect(screen.getByTestId('seek-zone')).toBeInTheDocument();
    });

    it('画像/動画以外(novel)は seek-zone が表示されない', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, type: 'novel', progressPercent: 50 }}
          imgError={false}
          onImgError={vi.fn()}
          onSeek={vi.fn()}
          formatSeekLabel={vi.fn()}
        />
      );
      expect(screen.queryByTestId('seek-zone')).not.toBeInTheDocument();
    });

    it('複数ファイル動画は seek-zone を表示しない（単一ファイルのみ対象）', () => {
      render(
        <CardThumbnail
          product={{
            ...baseProduct,
            type: 'video',
            fileCount: 2,
            progressPercent: 50,
            files: [
              { fileIndex: 0, fileName: 'ep1.mp4', length: 60000 },
              { fileIndex: 1, fileName: 'ep2.mp4', length: 90000 }
            ]
          }}
          imgError={false}
          onImgError={vi.fn()}
          onSeek={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.queryByTestId('seek-zone')).not.toBeInTheDocument();
    });
  });

  describe('バリアントカルーセル', () => {
    const variantMembers: CardVariantMember[] = [
      {
        id: 1,
        title: 'テストコンテンツ',
        label: null,
        contentTypeId: 'manga',
        thumbnailUrl: '/api/media/1/thumbnail',
        isMain: true,
        progressPercent: null,
        positionPercent: null,
        isCompleted: false,
        lastReadPosition: null,
        lastReadFileIndex: null,
        currentFileLength: null,
        fileCount: 1,
        files: []
      },
      {
        id: 2,
        title: 'バリアントA',
        label: 'A',
        contentTypeId: 'video',
        thumbnailUrl: '/api/media/2/thumbnail',
        isMain: false,
        progressPercent: 40,
        positionPercent: 40,
        isCompleted: false,
        lastReadPosition: 4000,
        lastReadFileIndex: 0,
        currentFileLength: 10000,
        fileCount: 1,
        files: []
      }
    ];

    const multiFileVariantMembers: CardVariantMember[] = [
      {
        id: 1,
        title: '本体',
        label: null,
        contentTypeId: 'manga',
        thumbnailUrl: null,
        isMain: true,
        progressPercent: null,
        positionPercent: null,
        isCompleted: false,
        lastReadPosition: null,
        lastReadFileIndex: null,
        currentFileLength: null,
        fileCount: 1,
        files: []
      },
      {
        id: 2,
        title: 'バリアント動画',
        label: null,
        contentTypeId: 'video',
        thumbnailUrl: null,
        isMain: false,
        progressPercent: null,
        positionPercent: null,
        isCompleted: false,
        lastReadPosition: null,
        lastReadFileIndex: null,
        currentFileLength: null,
        fileCount: 2,
        files: [
          { fileIndex: 0, fileName: 'ep1.mp4', length: 60000, position: null, isFinished: false },
          { fileIndex: 1, fileName: 'ep2.mp4', length: 90000, position: null, isFinished: false }
        ]
      }
    ];

    it('variantGroup が1件以下（バリアント無し）ではカルーセルを表示しない', () => {
      render(<CardThumbnail product={baseProduct} imgError={false} onImgError={vi.fn()} />);
      expect(screen.queryByTestId('variant-track')).not.toBeInTheDocument();
    });

    it('variantGroup が2件以上ならカルーセルを表示する', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      expect(screen.getByTestId('variant-track')).toBeInTheDocument();
    });

    it('本体(index=0)表示中は hover-overlay と種別バッジ(本体の type)を表示する', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      expect(screen.getByTestId('hover-overlay')).toBeInTheDocument();
      const badge = screen.getByText('manga');
      expect(badge).toBeInTheDocument();
      expect(badge.className).toContain('bg-on-art-scrim');
    });

    it('次のバリアント(単一ファイル動画)に切替えても hover-overlay は表示されたまま、種別バッジがバリアントの type になる', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      fireEvent.click(screen.getByLabelText('次のバリアント'));
      expect(screen.getByTestId('hover-overlay')).toBeInTheDocument();
      expect(screen.getByText('video')).toBeInTheDocument();
    });

    it('バリアント選択中にサムネをクリックすると onClick がそのバリアントの item で呼ばれる', () => {
      const onClick = vi.fn();
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onClick={onClick}
        />
      );
      fireEvent.click(screen.getByLabelText('次のバリアント'));
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(onClick).toHaveBeenCalledTimes(1);
      const [, item] = onClick.mock.calls[0];
      expect(item).toMatchObject({ id: variantMembers[1].id, contentTypeId: 'video' });
    });

    it('variantGroup があっても本体(index=0)表示中のサムネクリックは onClick が本体の item で呼ばれる', () => {
      const onClick = vi.fn();
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onClick={onClick}
        />
      );
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(onClick).toHaveBeenCalledTimes(1);
      const [, item] = onClick.mock.calls[0];
      expect(item).toMatchObject({ id: baseProduct.id });
    });

    it('本体が複数ファイル動画の場合、variantGroup があってもカルーセルを表示し、矢印は TrackList が開いている間だけ隠す', () => {
      const multiVideoProduct: Content = {
        ...baseProduct,
        type: 'video',
        fileCount: 2,
        files: [
          { fileIndex: 0, fileName: 'ep1.mp4', length: 60000 },
          { fileIndex: 1, fileName: 'ep2.mp4', length: 90000 }
        ],
        variantGroup: variantMembers
      };
      render(
        <CardThumbnail
          product={multiVideoProduct}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.getByTestId('variant-track')).toBeInTheDocument();
      expect(screen.getByTestId('track-list')).toBeInTheDocument();
      expect(screen.getByLabelText('次のバリアント')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.queryByLabelText('次のバリアント')).not.toBeInTheDocument();
    });

    it('複数ファイル動画バリアントへ切替えるとそのバリアントの TrackList とトラック数になり、矢印は開いている間だけ隠れる', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: multiFileVariantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      expect(screen.queryByTestId('track-count')).not.toBeInTheDocument();
      fireEvent.click(screen.getByLabelText('次のバリアント'));
      expect(screen.getByTestId('track-list')).toBeInTheDocument();
      expect(screen.getAllByTestId('track-row')).toHaveLength(2);
      // 本体（漫画）では出ず、2 トラックの動画バリアントに切り替えたときに出る
      expect(screen.getByTestId('track-count')).toHaveTextContent('2 トラック');
      expect(screen.getByLabelText('前のバリアント')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.queryByLabelText('前のバリアント')).not.toBeInTheDocument();
    });

    it('横スワイプでバリアント切替後、直後のクリックは onClick を呼ばない（誤操作防止）', () => {
      const onClick = vi.fn();
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onClick={onClick}
        />
      );
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      // スワイプで次のバリアントに切替わっている
      expect(screen.getByText('video')).toBeInTheDocument();
      fireEvent.click(thumb);
      expect(onClick).not.toHaveBeenCalled();
    });

    it('バリアントを切替えると TrackList は閉じた状態にリセットされる（前のバリアントで開いていても）', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: multiFileVariantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      // 複数ファイル動画バリアント(index=1)へ切替え、タップして TrackList を開く
      fireEvent.click(screen.getByLabelText('次のバリアント'));
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');

      // TrackList が開いている間は矢印が隠れる → スワイプで本体(index=0)へ戻り、
      // 再度同じバリアント(index=1)へスワイプで切替える
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      const swipe = (fromX: number, toX: number) => {
        act(() => {
          thumb.dispatchEvent(
            new PointerEvent('pointerdown', {
              bubbles: true,
              pointerId: 1,
              pointerType: 'touch',
              clientX: fromX,
              clientY: 50
            })
          );
        });
        act(() => {
          thumb.dispatchEvent(
            new PointerEvent('pointermove', {
              bubbles: true,
              pointerId: 1,
              pointerType: 'touch',
              clientX: toX,
              clientY: 50
            })
          );
        });
        act(() => {
          thumb.dispatchEvent(
            new PointerEvent('pointerup', {
              bubbles: true,
              pointerId: 1,
              pointerType: 'touch',
              clientX: toX,
              clientY: 50
            })
          );
        });
      };
      swipe(50, 110); // dx=+60 → 前へ（index=0）
      swipe(150, 90); // dx=-60 → 次へ（index=1）

      // 前回開いていた状態を引き継がず、閉じた状態から始まる
      expect(screen.getByTestId('track-list')).not.toHaveClass('opacity-100');
    });

    it('素早い横スワイプ中に暗黙キャプチャ由来の gotpointercapture が来てもバリアント切替が阻害されない【回帰】', () => {
      // 実ブラウザは touch の pointerdown ごとに対象要素へ暗黙のポインタキャプチャを行い、
      // 移動前でも bubble する gotpointercapture を発火する。TrackRow が無い単体作品でも
      // これが起きるため、gotpointercapture を「子孫スクラブ確立」信号として扱うと
      // このケースでスワイプ自体が機能しなくなる回帰が起きる。
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 50
          })
        );
      });
      act(() => {
        // 暗黙キャプチャを模す（移動前・同一 pointerId）
        thumb.dispatchEvent(new PointerEvent('gotpointercapture', { bubbles: true, pointerId: 1 }));
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      expect(screen.getByText('video')).toBeInTheDocument();
    });

    it('スワイプ中はトラックが指に追従（transition none）し、離すと確定位置へ transition 付きでスナップする', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
        />
      );
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      const track = screen.getByTestId('variant-track');
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      // ドラッグ中: index はまだ 0 のまま、dragDx=-60 が transform に反映され transition は切れる
      expect(track.style.transform).toBe('translateX(calc(0% + -60px))');
      expect(track.style.transition).toBe('none');
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      // リリース後: コミットされた index=1 の位置へ transition 付きで戻る
      expect(track.style.transform).toBe('translateX(calc(-100% + 0px))');
      expect(track.style.transition).toBe('transform 320ms cubic-bezier(0.16, 1, 0.3, 1)');
    });

    it('トラック行の上から横スワイプでバリアントを切替えても、その行の onSeekFile は呼ばれない', () => {
      const onSeekFile = vi.fn();
      const onClick = vi.fn();
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: multiFileVariantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={onSeekFile}
          onClick={onClick}
        />
      );
      // 複数ファイル動画バリアント(index=1)へ切替え、タップして TrackList を開く
      fireEvent.click(screen.getByLabelText('次のバリアント'));
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');

      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      const row = screen.getAllByTestId('track-row')[0];

      // 行の上から横スワイプを開始（右スワイプ=前のバリアントへ）
      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 50,
            clientY: 50
          })
        );
      });
      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 110,
            clientY: 50
          })
        );
      });

      // 横方向確定によるハンドオフ（合成 pointercancel）で、行自身のクリックは
      // まだバリアントが切り替わる（=行がアンマウントされる）前の時点で既に抑止されている
      fireEvent.click(row);
      expect(onSeekFile).not.toHaveBeenCalled();

      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 110,
            clientY: 50
          })
        );
      });

      // 本体(index=0, manga)へ切替わっている = TrackList はもう存在しない
      expect(screen.queryByTestId('track-list')).not.toBeInTheDocument();
      expect(screen.getByText('manga')).toBeInTheDocument();
      expect(onSeekFile).not.toHaveBeenCalled();

      fireEvent.click(thumb);
      expect(onClick).not.toHaveBeenCalled();
    });

    it('横スワイプでバリアント切替後、直後のクリックは親要素へ伝播しない（詳細ページ誤遷移防止）', () => {
      const onClick = vi.fn();
      const parentClick = vi.fn();
      render(
        <div onClick={parentClick}>
          <CardThumbnail
            product={{ ...baseProduct, variantGroup: variantMembers }}
            imgError={false}
            onImgError={vi.fn()}
            onClick={onClick}
          />
        </div>
      );
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      fireEvent.click(thumb);
      expect(onClick).not.toHaveBeenCalled();
      expect(parentClick).not.toHaveBeenCalled();
    });

    it('スワイプ後にクリックが合成されないまま新しいタップをすると onClick が呼ばれる（抑止フラグの取り残し防止）', () => {
      const onClick = vi.fn();
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: variantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onClick={onClick}
        />
      );
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      // 横スワイプでバリアント切替（video, index=1）。この端末では click が合成されない想定。
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      expect(screen.getByText('video')).toBeInTheDocument();

      // 改めての意図的なタップ（新しい pointerdown を伴う）
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 100,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 100,
            clientY: 50
          })
        );
      });
      fireEvent.click(thumb);
      expect(onClick).toHaveBeenCalledTimes(1);
      const [, item] = onClick.mock.calls[0];
      expect(item.id).toBe(2);
    });

    it('複数ファイル動画バリアントへスワイプ後、クリックが合成されないまま新しいタップをすると TrackList が開く', () => {
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: multiFileVariantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={vi.fn()}
        />
      );
      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 90,
            clientY: 50
          })
        );
      });
      expect(screen.queryByTestId('track-list')).not.toHaveClass('opacity-100');

      // 改めての意図的なタップ
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 100,
            clientY: 50
          })
        );
      });
      act(() => {
        thumb.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 100,
            clientY: 50
          })
        );
      });
      fireEvent.click(thumb);
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');
    });

    describe('表示位置の保存・復元（cardVariantStore）', () => {
      it('保存済みバリアントがあればマウント時にその位置から表示する', () => {
        setCardVariantMemberId(baseProduct.id, variantMembers[1].id);
        render(
          <CardThumbnail
            product={{ ...baseProduct, variantGroup: variantMembers }}
            imgError={false}
            onImgError={vi.fn()}
          />
        );
        // バリアント(index=1)の種別バッジが出ている＝復元されている
        expect(screen.getByText('video')).toBeInTheDocument();
      });

      it('矢印でバリアントを切替えるとストアへ保存される', () => {
        render(
          <CardThumbnail
            product={{ ...baseProduct, variantGroup: variantMembers }}
            imgError={false}
            onImgError={vi.fn()}
          />
        );
        fireEvent.click(screen.getByLabelText('次のバリアント'));
        expect(getCardVariantMemberId(baseProduct.id)).toBe(variantMembers[1].id);
      });

      it('本体(index=0)へ戻すとストアのエントリは消える', () => {
        setCardVariantMemberId(baseProduct.id, variantMembers[1].id);
        render(
          <CardThumbnail
            product={{ ...baseProduct, variantGroup: variantMembers }}
            imgError={false}
            onImgError={vi.fn()}
          />
        );
        fireEvent.click(screen.getByLabelText('前のバリアント'));
        expect(getCardVariantMemberId(baseProduct.id)).toBeUndefined();
      });

      it('保存済みメンバーが variantGroup から消えていれば本体を表示する', () => {
        setCardVariantMemberId(baseProduct.id, 999);
        render(
          <CardThumbnail
            product={{ ...baseProduct, variantGroup: variantMembers }}
            imgError={false}
            onImgError={vi.fn()}
          />
        );
        expect(screen.getByText('manga')).toBeInTheDocument();
      });

      it('同じカードに別作品が来たら（仮想リストの再利用）その作品の保存値を引き直す', () => {
        const otherProduct: Content = {
          ...baseProduct,
          id: 2,
          variantGroup: [
            { ...variantMembers[0], id: 11 },
            { ...variantMembers[1], id: 12 }
          ]
        };
        const { rerender } = render(
          <CardThumbnail
            product={{ ...baseProduct, variantGroup: variantMembers }}
            imgError={false}
            onImgError={vi.fn()}
          />
        );
        fireEvent.click(screen.getByLabelText('次のバリアント'));
        expect(screen.getByText('video')).toBeInTheDocument();

        // 別作品（保存値なし）へ差し替え → 前の作品の index を引き継がず本体表示に戻る
        rerender(<CardThumbnail product={otherProduct} imgError={false} onImgError={vi.fn()} />);
        expect(screen.getByText('manga')).toBeInTheDocument();
        // 差し替えで元の作品の保存値が壊れていないこと
        expect(getCardVariantMemberId(baseProduct.id)).toBe(variantMembers[1].id);
      });
    });

    it('行を長押しでスクラブ確立後の横移動はバリアント切替に奪われず、スクラブが最後まで継続する', () => {
      const onSeekFile = vi.fn();
      render(
        <CardThumbnail
          product={{ ...baseProduct, variantGroup: multiFileVariantMembers }}
          imgError={false}
          onImgError={vi.fn()}
          onSeekFile={onSeekFile}
        />
      );
      fireEvent.click(screen.getByLabelText('次のバリアント'));
      fireEvent.click(screen.getByTestId('card-thumbnail'));
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');

      const thumb = screen.getByTestId('card-thumbnail');
      Object.defineProperty(thumb, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 100, height: 100 }),
        configurable: true
      });
      const row = screen.getAllByTestId('track-row')[0];
      Object.defineProperty(row, 'getBoundingClientRect', {
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 40, height: 40 }),
        configurable: true
      });
      Object.defineProperty(row, 'setPointerCapture', {
        // jsdom は setPointerCapture 未実装のため no-op で代替する。
        // カルーセルへの通知は useRowScrub 実体が発火する ta:rowscrubstart で行われる。
        value: () => {},
        configurable: true
      });
      Object.defineProperty(row, 'releasePointerCapture', { value: () => {}, configurable: true });

      vi.useFakeTimers();
      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            button: 0,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 50,
            clientY: 20
          })
        );
      });
      act(() => {
        vi.advanceTimersByTime(250); // 長押し確立 → setPointerCapture → gotpointercapture がカルーセルへバブル
      });
      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 20
          })
        );
      });
      act(() => {
        row.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: 150,
            clientY: 20
          })
        );
      });
      vi.useRealTimers();

      // バリアントは切替わらず TrackList が残る。スクラブは最後まで有効で onSeekFile が呼ばれる。
      expect(screen.getByTestId('track-list')).toHaveClass('opacity-100');
      expect(onSeekFile).toHaveBeenCalledTimes(1);
    });
  });
});
