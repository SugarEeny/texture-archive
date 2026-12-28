import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoViewerModals } from './VideoViewerModals';
import type { ResolvedVariantMember } from '../../../utils/variantDisplay';
import type { useVideoBookmarkModals } from '../../../hooks/viewer/useVideoBookmarkModals';
import type { useVideoMomentAnnotations } from '../../../hooks/viewer/useVideoMomentAnnotations';

// 複雑な依存を持つサブモーダルはモック
// 受け取った props を DOM へ出して、配線が繋がっているかだけを確かめる
vi.mock('./VideoMomentInfoModal', () => ({
  VideoMomentInfoModal: ({ open, startMs, initialEndMs }: Record<string, unknown>) =>
    open ? (
      <div
        data-testid='moment-modal'
        data-start={String(startMs)}
        data-end={String(initialEndMs)}
      />
    ) : null
}));
vi.mock('./VideoSettingsDialog', () => ({
  VideoSettingsDialog: ({ open }: { open: boolean }) => (open ? <div>動画設定モーダル</div> : null)
}));
vi.mock('../list/VideoFileListBody', () => ({
  VideoFileListBody: () => <div>ファイル一覧コンテンツ</div>
}));
vi.mock('../list/VideoQueueListBody', () => ({
  VideoQueueListBody: () => <div>キューコンテンツ</div>
}));

// 範囲のしおり 1 件（ループ再生の経路は「行を選ぶ → 詳細のループ再生」）
const rangeBookmark = {
  id: 7,
  fileIndex: 0,
  positionStart: 1000,
  positionEnd: 2000,
  comment: null,
  createdAt: ''
};

const makeBm = () => ({
  infoOpen: false,
  setInfoOpen: vi.fn(),
  listOpen: false,
  setListOpen: vi.fn(),
  listTab: 'files' as const,
  setListTab: vi.fn(),
  openList: vi.fn(),
  editingBookmark: null,
  startMs: 0,
  saveMoment: vi.fn(),
  deleteMoment: vi.fn(),
  openEdit: vi.fn(),
  openInfo: vi.fn(),
  anyModalOpen: false,
  autoPauseModalOpen: false,
  addAt: vi.fn(),
  bookmarks: []
});

const makeMa = () => ({
  annotations: new Map()
});

const makeMembers = (): ResolvedVariantMember[] => [
  {
    id: 10,
    title: '本体',
    label: null,
    contentTypeId: 'video',
    thumbnailUrl: null,
    isMain: true,
    displayLabel: 'main',
    isActive: true,
    isViewerSupported: true
  },
  {
    id: 11,
    title: 'バリアント1',
    label: null,
    contentTypeId: 'video',
    thumbnailUrl: null,
    isMain: false,
    displayLabel: 'variant1',
    isActive: false,
    isViewerSupported: true
  }
];

type Bm = ReturnType<typeof useVideoBookmarkModals>;
type Ma = ReturnType<typeof useVideoMomentAnnotations>;

function setup(over: Partial<Parameters<typeof VideoViewerModals>[0]> = {}) {
  const onSelectVariant = vi.fn();
  const setVariantOpen = vi.fn();
  render(
    <VideoViewerModals
      bm={makeBm() as unknown as Bm}
      ma={makeMa() as unknown as Ma}
      videoRef={{ current: null }}
      contentId={1}
      fileIndex={0}
      currentMs={0}
      onGoto={vi.fn()}
      files={[]}
      onSelectFile={vi.fn()}
      variantOpen={true}
      setVariantOpen={setVariantOpen}
      variantMembers={makeMembers()}
      onSelectVariant={onSelectVariant}
      settingsOpen={false}
      setSettingsOpen={vi.fn()}
      {...over}
    />
  );
  return { onSelectVariant, setVariantOpen };
}

describe('VideoViewerModals — バリアントモーダル', () => {
  it('variantOpen=true のとき「バリアント」が表示される', () => {
    setup();
    expect(screen.getByText('バリアント')).toBeInTheDocument();
  });

  it('メンバーの displayLabel が表示される', () => {
    setup();
    expect(screen.getByText('main')).toBeInTheDocument();
    expect(screen.getByText('variant1')).toBeInTheDocument();
  });

  it('非アクティブメンバーをクリックすると onSelectVariant が呼ばれる', () => {
    const { onSelectVariant } = setup();
    fireEvent.click(screen.getByText('variant1'));
    expect(onSelectVariant).toHaveBeenCalledWith(11);
  });

  it('variantOpen=false のときバリアントが表示されない', () => {
    setup({ variantOpen: false });
    expect(screen.queryByText('バリアント')).not.toBeInTheDocument();
  });
});

describe('VideoViewerModals — 設定モーダル', () => {
  it('settingsOpen=true のとき設定モーダルが表示される', () => {
    setup({ settingsOpen: true, variantOpen: false });
    expect(screen.getByText('動画設定モーダル')).toBeInTheDocument();
  });

  it('settingsOpen=false のとき設定モーダルが表示されない', () => {
    setup({ settingsOpen: false, variantOpen: false });
    expect(screen.queryByText('動画設定モーダル')).not.toBeInTheDocument();
  });
});

describe('VideoViewerModals — ギャラリーモーダル', () => {
  it('bm.listOpen=true のときギャラリーモーダルが開く', () => {
    setup({
      variantOpen: false,
      bm: { ...makeBm(), listOpen: true } as unknown as Bm
    });
    expect(screen.getByText('ギャラリー')).toBeInTheDocument();
  });

  it('bm.listOpen=false のときギャラリーモーダルが閉じている', () => {
    setup({ variantOpen: false });
    expect(screen.queryByText('ギャラリー')).not.toBeInTheDocument();
  });

  it('ギャラリー内にファイルタブが表示される', () => {
    setup({
      variantOpen: false,
      bm: { ...makeBm(), listOpen: true, listTab: 'files' } as unknown as Bm
    });
    expect(screen.getByRole('tab', { name: /ファイル/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /ブックマーク/ })).toBeInTheDocument();
  });

  // 作品を跨ぐ列をビューアーの中から確かめられるようにする
  it('ギャラリー内にキュータブが表示される', () => {
    setup({
      variantOpen: false,
      bm: { ...makeBm(), listOpen: true, listTab: 'files' } as unknown as Bm
    });
    expect(screen.getByRole('tab', { name: /キュー/ })).toBeInTheDocument();
  });

  it('キュータブを選ぶとキューの中身が出る', () => {
    setup({
      variantOpen: false,
      bm: { ...makeBm(), listOpen: true, listTab: 'queue' } as unknown as Bm
    });
    expect(screen.getByText('キューコンテンツ')).toBeInTheDocument();
  });

  it('onLoop 未指定ではブックマーク詳細にループ再生が出ない', () => {
    setup({
      variantOpen: false,
      bm: {
        ...makeBm(),
        listOpen: true,
        listTab: 'bookmarks',
        bookmarks: [rangeBookmark]
      } as unknown as Bm
    });
    fireEvent.click(screen.getByRole('button', { name: '0:01 – 0:02 を選ぶ' }));
    expect(screen.queryByRole('button', { name: 'ループ再生' })).not.toBeInTheDocument();
  });

  it('onLoop を渡すと、行を選ぶ → 詳細のループ再生でループを開始し、一覧モーダルが閉じる', () => {
    const onLoop = vi.fn();
    const setListOpen = vi.fn();
    setup({
      variantOpen: false,
      bm: {
        ...makeBm(),
        listOpen: true,
        listTab: 'bookmarks',
        setListOpen,
        bookmarks: [rangeBookmark]
      } as unknown as Bm,
      onLoop
    });
    fireEvent.click(screen.getByRole('button', { name: '0:01 – 0:02 を選ぶ' }));
    fireEvent.click(screen.getByRole('button', { name: 'ループ再生' }));
    expect(onLoop).toHaveBeenCalledWith(1000, 2000);
    expect(setListOpen).toHaveBeenCalledWith(false);
  });

  it('しおりが 0 件なら、空状態のボタンで bm.addAt(currentMs) を呼ぶ', () => {
    const addAt = vi.fn().mockResolvedValue(undefined);
    setup({
      variantOpen: false,
      currentMs: 42000,
      bm: { ...makeBm(), listOpen: true, listTab: 'bookmarks', addAt } as unknown as Bm
    });
    fireEvent.click(screen.getByRole('button', { name: '今の時刻（0:42）をブックマーク' }));
    expect(addAt).toHaveBeenCalledWith(42000);
  });

  // A-B 区間の「しおりとして保存」は bm.openRange が initialEndMs を入れ、ここを通って
  // モーダルの範囲初期値になる。経路が切れていると点しおりとして保存されてしまう
  it('bm.initialEndMs / startMs がモーメント情報モーダルへ渡る', () => {
    setup({
      variantOpen: false,
      bm: { ...makeBm(), infoOpen: true, startMs: 12000, initialEndMs: 155000 } as unknown as Bm
    });
    const modal = screen.getByTestId('moment-modal');
    expect(modal).toHaveAttribute('data-start', '12000');
    expect(modal).toHaveAttribute('data-end', '155000');
  });

  it('bm.initialEndMs が無ければ undefined のまま渡る（従来どおり点で開く）', () => {
    setup({
      variantOpen: false,
      bm: { ...makeBm(), infoOpen: true, startMs: 12000 } as unknown as Bm
    });
    expect(screen.getByTestId('moment-modal')).toHaveAttribute('data-end', 'undefined');
  });
});
