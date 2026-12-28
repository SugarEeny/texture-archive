import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RefObject } from 'react';
import { VideoMomentInfoModal } from './VideoMomentInfoModal';
import type { MomentAnnotation, TagSuggestion } from '../../../services/api';
import type { ContentDetailBookmark } from '../../../types/ui';

// 次段で MomentInfoModal へ移設する前の特性テスト（characterization test）。
// タグ選択 UI はサジェスト元データ（allTags）が無いと操作できないため、
// 既存の ViewerPageInfoModal.test.tsx と同じ流儀で最小限だけ差し替える。
vi.mock('../../common/TagCategoryBrowser', () => ({
  TagCategoryBrowser: ({ onTagClick }: { onTagClick: (t: TagSuggestion) => void }) => (
    <button
      type='button'
      data-testid='tag-add'
      onClick={() =>
        onTagClick({
          id: 20,
          name: 'テストタグ',
          categoryId: null,
          primaryParentTitle: null,
          parentIds: [],
          usageCount: 0,
          aliases: []
        })
      }
    >
      タグ追加
    </button>
  )
}));
vi.mock('../../add-purchase/TagSelectedPanel', () => ({
  TagSelectedPanel: ({
    tags,
    onRemove
  }: {
    tags: { name: string }[];
    onRemove: (i: number) => void;
  }) => (
    <div data-testid='tag-selected'>
      {tags.map((t, i) => (
        <button key={i} type='button' onClick={() => onRemove(i)}>
          {t.name}
        </button>
      ))}
    </div>
  )
}));
vi.mock('../../../contexts/useTagData', () => ({
  useTagData: () => ({ allTags: [], tagCategories: [] })
}));

function makeBookmark(overrides: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark {
  return {
    id: 1,
    fileIndex: 0,
    positionStart: 5000,
    positionEnd: null,
    comment: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides
  };
}

function makeAnnotation(overrides: Partial<MomentAnnotation> = {}): MomentAnnotation {
  return {
    fileIndex: 0,
    positionMs: 5000,
    score: null,
    tags: [],
    ...overrides
  };
}

const videoRef: RefObject<HTMLVideoElement | null> = { current: null };

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  videoRef,
  startMs: 5000,
  bookmark: null,
  annotation: null,
  onSaveMoment: vi.fn().mockResolvedValue(undefined),
  onDeleteMoment: vi.fn().mockResolvedValue(undefined)
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('VideoMomentInfoModal', () => {
  it('新規モードでは見出しが「ブックマークを追加」になり削除ボタンが無い', () => {
    render(<VideoMomentInfoModal {...defaultProps} />);
    expect(screen.getByText('ブックマークを追加')).toBeInTheDocument();
    expect(screen.queryByText('ブックマークを削除')).not.toBeInTheDocument();
  });

  it('編集モードでは見出しが「ブックマーク編集」になり削除ボタンが表示される', () => {
    render(<VideoMomentInfoModal {...defaultProps} bookmark={makeBookmark()} />);
    expect(screen.getByText('ブックマーク編集')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ブックマークを削除' })).toBeInTheDocument();
  });

  it('削除ボタンを押すと onDeleteMoment が呼ばれてモーダルが閉じる', async () => {
    const user = userEvent.setup();
    const onDeleteMoment = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    const bookmark = makeBookmark();
    render(
      <VideoMomentInfoModal
        {...defaultProps}
        bookmark={bookmark}
        onDeleteMoment={onDeleteMoment}
        onOpenChange={onOpenChange}
      />
    );
    await user.click(screen.getByRole('button', { name: 'ブックマークを削除' }));
    await waitFor(() => expect(onDeleteMoment).toHaveBeenCalledWith(bookmark));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('点/範囲を切り替えると終了時刻入力欄が現れる・消える', async () => {
    const user = userEvent.setup();
    render(<VideoMomentInfoModal {...defaultProps} />);
    expect(screen.queryByPlaceholderText('mm:ss')).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '範囲' }));
    expect(screen.getByPlaceholderText('mm:ss')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '点' }));
    expect(screen.queryByPlaceholderText('mm:ss')).not.toBeInTheDocument();
  });

  it('終了時刻を mm:ss で入力すると保存時に ms へ変換されて渡る（2:35 → 155000）', async () => {
    const user = userEvent.setup();
    const onSaveMoment = vi.fn().mockResolvedValue(undefined);
    render(<VideoMomentInfoModal {...defaultProps} onSaveMoment={onSaveMoment} />);

    await user.click(screen.getByRole('radio', { name: '範囲' }));
    await user.type(screen.getByPlaceholderText('mm:ss'), '2:35');
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(onSaveMoment).toHaveBeenCalledTimes(1));
    const [, bmState] = onSaveMoment.mock.calls[0];
    expect(bmState).toMatchObject({ isRange: true, endMs: 155000 });
  });

  it('開始時刻は表示専用で編集用の input が無い（mm:ss 表示）', () => {
    render(<VideoMomentInfoModal {...defaultProps} startMs={65000} />);
    const startValue = screen.getByText('1:05');
    expect(startValue.tagName).toBe('SPAN');
    expect(screen.queryByRole('textbox', { name: /開始/ })).not.toBeInTheDocument();
  });

  it('コメントを入力すると保存時に渡り、保存後にモーダルが閉じる', async () => {
    const user = userEvent.setup();
    const onSaveMoment = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(
      <VideoMomentInfoModal
        {...defaultProps}
        onSaveMoment={onSaveMoment}
        onOpenChange={onOpenChange}
      />
    );

    await user.type(screen.getByPlaceholderText('コメント（任意）'), 'テストコメント');
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(onSaveMoment).toHaveBeenCalledWith(
        expect.any(Number),
        expect.objectContaining({ comment: 'テストコメント' }),
        null,
        []
      )
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('保存処理が pending の間は保存ボタンが無効化される（二重送信防止）', async () => {
    const user = userEvent.setup();
    let resolveSave: () => void = () => {};
    const onSaveMoment = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        })
    );
    render(<VideoMomentInfoModal {...defaultProps} onSaveMoment={onSaveMoment} />);

    await user.click(screen.getByRole('button', { name: '保存' }));
    expect(screen.getByRole('button', { name: '保存中…' })).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(onSaveMoment).toHaveBeenCalledTimes(1));
  });

  it('注釈（評価・タグ）が初期表示され、変更が保存時に渡る', async () => {
    const user = userEvent.setup();
    const onSaveMoment = vi.fn().mockResolvedValue(undefined);
    const annotation = makeAnnotation({ score: 3, tags: [{ id: 1, title: '既存タグ' }] });
    render(
      <VideoMomentInfoModal {...defaultProps} annotation={annotation} onSaveMoment={onSaveMoment} />
    );

    // 既存タグが初期表示される
    expect(screen.getByText('既存タグ')).toBeInTheDocument();

    // タグを追加し、評価を未評価にリセットしてから保存
    await user.click(screen.getByTestId('tag-add'));
    await user.click(screen.getByRole('button', { name: '未評価' }));
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(onSaveMoment).toHaveBeenCalledWith(
        expect.any(Number),
        expect.anything(),
        null,
        expect.arrayContaining([
          expect.objectContaining({ name: '既存タグ' }),
          expect.objectContaining({ name: 'テストタグ' })
        ])
      )
    );
  });

  it('ヘッダーの閉じるボタンで onOpenChange(false) が呼ばれる', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<VideoMomentInfoModal {...defaultProps} onOpenChange={onOpenChange} />);
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('キャンセルボタンで onOpenChange(false) が呼ばれる', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<VideoMomentInfoModal {...defaultProps} onOpenChange={onOpenChange} />);
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  // handleSave の effectiveBm フォールバック（VideoBookmarkSection から一度も
  // onStateChange が呼ばれないまま保存 = ユーザーが何も操作しないケース）を固定する。
  // 移設で最も壊れやすい経路（bookmark の有無・positionEnd の有無で分岐が変わる）。
  describe('無操作のまま保存（VideoBookmarkSection の onStateChange が一度も呼ばれない）', () => {
    it('新規モードでは startMs を開始とする点しおりとして渡る（終了は undefined）', async () => {
      const user = userEvent.setup();
      const onSaveMoment = vi.fn().mockResolvedValue(undefined);
      render(<VideoMomentInfoModal {...defaultProps} startMs={5000} onSaveMoment={onSaveMoment} />);

      await user.click(screen.getByRole('button', { name: '保存' }));

      await waitFor(() => expect(onSaveMoment).toHaveBeenCalledTimes(1));
      const [positionMs, bmState] = onSaveMoment.mock.calls[0];
      expect(positionMs).toBe(5000);
      expect(bmState).toEqual({ isRange: false, startMs: 5000, endMs: undefined, comment: '' });
    });

    it('編集モード（範囲しおり）では元の開始・終了・コメントがそのまま渡る', async () => {
      const user = userEvent.setup();
      const onSaveMoment = vi.fn().mockResolvedValue(undefined);
      const bookmark = makeBookmark({
        positionStart: 5000,
        positionEnd: 155000,
        comment: '既存コメント'
      });
      render(
        <VideoMomentInfoModal {...defaultProps} bookmark={bookmark} onSaveMoment={onSaveMoment} />
      );

      await user.click(screen.getByRole('button', { name: '保存' }));

      await waitFor(() => expect(onSaveMoment).toHaveBeenCalledTimes(1));
      const [positionMs, bmState] = onSaveMoment.mock.calls[0];
      expect(positionMs).toBe(5000);
      expect(bmState).toEqual({
        isRange: true,
        startMs: 5000,
        endMs: 155000,
        comment: '既存コメント'
      });
    });

    it('編集モード（点しおり）では点のまま保存される', async () => {
      const user = userEvent.setup();
      const onSaveMoment = vi.fn().mockResolvedValue(undefined);
      const bookmark = makeBookmark({ positionStart: 5000, positionEnd: null, comment: null });
      render(
        <VideoMomentInfoModal {...defaultProps} bookmark={bookmark} onSaveMoment={onSaveMoment} />
      );

      await user.click(screen.getByRole('button', { name: '保存' }));

      await waitFor(() => expect(onSaveMoment).toHaveBeenCalledTimes(1));
      const [positionMs, bmState] = onSaveMoment.mock.calls[0];
      expect(positionMs).toBe(5000);
      expect(bmState).toEqual({ isRange: false, startMs: 5000, endMs: undefined, comment: '' });
    });
  });

  // A-B 区間リピートの「しおりとして保存」から開いたときの初期値（第15段）
  describe('initialEndMs（A-B 区間リピートからの持ち込み）', () => {
    it('範囲ラジオが初期選択され、終了欄に mm:ss で入る', () => {
      render(<VideoMomentInfoModal {...defaultProps} startMs={5000} initialEndMs={155000} />);
      expect(screen.getByRole('radio', { name: '範囲' })).toBeChecked();
      expect(screen.getByPlaceholderText('mm:ss')).toHaveValue('2:35');
    });

    it('無操作のまま保存すると positionEnd(initialEndMs) が渡る', async () => {
      const user = userEvent.setup();
      const onSaveMoment = vi.fn().mockResolvedValue(undefined);
      render(
        <VideoMomentInfoModal
          {...defaultProps}
          startMs={5000}
          initialEndMs={155000}
          onSaveMoment={onSaveMoment}
        />
      );

      await user.click(screen.getByRole('button', { name: '保存' }));

      await waitFor(() => expect(onSaveMoment).toHaveBeenCalledTimes(1));
      const [positionMs, bmState] = onSaveMoment.mock.calls[0];
      expect(positionMs).toBe(5000);
      expect(bmState).toEqual({ isRange: true, startMs: 5000, endMs: 155000, comment: '' });
    });

    it('initialEndMs 未指定（既存の呼び出し）では従来どおり点が初期選択される', () => {
      render(<VideoMomentInfoModal {...defaultProps} startMs={5000} />);
      expect(screen.getByRole('radio', { name: '点' })).toBeChecked();
      expect(screen.queryByPlaceholderText('mm:ss')).not.toBeInTheDocument();
    });
  });
});
