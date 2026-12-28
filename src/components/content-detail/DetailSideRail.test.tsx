import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

const mockUseProcessingStatus = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockUseProcessingStatus()
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

import { DetailSideRail } from './DetailSideRail';
import {
  createMockContentDetail,
  createMockContentDetailVariant
} from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';

const video = (over: Partial<ContentDetail> = {}) =>
  createMockContentDetail({
    id: 1,
    title: '星降る夜のシンフォニー',
    contentTypeId: 'video',
    contentTypeName: '動画',
    thumbnailUrl: '/api/media/1/thumbnail',
    creatorList: [{ id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' }],
    progressPercent: 40,
    ...over
  });

function renderRail(over: Partial<ContentDetail> = {}, props: Record<string, unknown> = {}) {
  const content = video(over);
  return render(
    <DetailSideRail
      content={content}
      selectedId={(props.selectedId as number) ?? content.id}
      onOpenVariants={(props.onOpenVariants as () => void) ?? vi.fn()}
    />
  );
}

describe('DetailSideRail', () => {
  beforeEach(() => {
    mockUseProcessingStatus.mockReturnValue(null);
    mockNavigate.mockClear();
  });

  describe('サムネイル', () => {
    // 以前は max-h-96 の自由な箱で、縦長の表紙と横長で高さが変わり操作ボタンの位置が動いていた
    it('正方形の箱に収める（§7.5）', () => {
      renderRail();
      expect(screen.getByTestId('square-thumb').className).toContain('aspect-square');
    });

    it('サムネイルが無ければ種別のプレースホルダーを出す', () => {
      renderRail({ thumbnailUrl: null, contentTypeId: 'manga' });
      expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
    });

    it('処理中はオーバーレイを重ねる', () => {
      mockUseProcessingStatus.mockReturnValue({
        status: 'uploading',
        progress: 30,
        label: 'アップロード中 30%'
      });
      renderRail();
      expect(screen.getByText(/アップロード中/)).toBeInTheDocument();
    });
  });

  describe('操作', () => {
    // 以前は6つのボタンが flex-wrap で3行を占め、主従が見た目で分からなかった
    it('主ボタンは全幅で、ダウンロードとマイリストはアイコンだけ', () => {
      renderRail();
      expect(screen.getByRole('button', { name: '再生' }).className).toContain('w-full');
      expect(screen.getByRole('button', { name: 'ダウンロード' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'マイリスト' })).toBeInTheDocument();
    });

    it('途中まで見ていれば「最初から」が並ぶ', () => {
      renderRail({ progress: [{ fileIndex: 0, position: 90, isFinished: false }] });
      expect(screen.getByRole('button', { name: '最初から' })).toBeInTheDocument();
    });

    it('未視聴なら「最初から」は出さない', () => {
      renderRail();
      expect(screen.queryByRole('button', { name: '最初から' })).not.toBeInTheDocument();
    });
  });

  describe('進捗', () => {
    // 割合だけだと、あと何ページ・何分で終わるのかが分からない
    it('種別に応じた単位で「現在 / 全体」を出す', () => {
      renderRail({
        contentTypeId: 'manga',
        totalPages: 128,
        files: [{ fileIndex: 0, fileName: 'a.cbz', length: 128, fileSize: null }],
        progress: [{ fileIndex: 0, position: 79, isFinished: false }],
        progressPercent: 62
      });
      expect(screen.getByTestId('progress-bar')).toHaveTextContent('79 / 128 ページ');
    });

    it('未完了はアクセント、完了は foreground（§1.3）', () => {
      const { unmount } = renderRail({ progressPercent: 40, isCompleted: false });
      expect(screen.getByTestId('progress-bar').querySelector('[style]')).toHaveClass('bg-primary');
      unmount();
      renderRail({ progressPercent: 100, isCompleted: true });
      expect(screen.getByTestId('progress-bar').querySelector('[style]')).toHaveClass(
        'bg-foreground'
      );
    });

    it('一度も開いていなければ進捗ごと出さない', () => {
      renderRail({ progressPercent: null });
      expect(screen.queryByTestId('progress-bar')).not.toBeInTheDocument();
    });
  });

  describe('表示中のバリアント', () => {
    const withVariants = (over: Partial<ContentDetail> = {}) =>
      video({
        childVariants: [
          createMockContentDetailVariant({ id: 2, label: 'PDF版' }),
          createMockContentDetailVariant({ id: 3, label: null, title: '差分' })
        ],
        ...over
      });

    // 以前は shadcn の Select で、選択肢が名前の文字列だけになっていた
    it('今どれを見ているかをカードで出す（選び直しはここでしない）', () => {
      render(<DetailSideRail content={withVariants()} selectedId={2} onOpenVariants={vi.fn()} />);
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /表示中: PDF版/ })).toBeInTheDocument();
    });

    it('本体を見ているときは main と出す', () => {
      render(<DetailSideRail content={withVariants()} selectedId={1} onOpenVariants={vi.fn()} />);
      expect(screen.getByRole('button', { name: /表示中: main/ })).toBeInTheDocument();
    });

    it('件数は本体を含めて数える', () => {
      render(<DetailSideRail content={withVariants()} selectedId={1} onOpenVariants={vi.fn()} />);
      expect(screen.getByText('3件')).toBeInTheDocument();
    });

    it('押すとバリアントタブを開く', async () => {
      const onOpenVariants = vi.fn();
      render(
        <DetailSideRail content={withVariants()} selectedId={1} onOpenVariants={onOpenVariants} />
      );
      await userEvent.setup().click(screen.getByRole('button', { name: /表示中: main/ }));
      expect(onOpenVariants).toHaveBeenCalledOnce();
    });

    // 71作品中2件しか持たない。置き場を空けておくほうが無駄になる
    it('バリアントを持たなければブロックごと出さない', () => {
      renderRail();
      expect(screen.queryByText('表示中のバリアント')).not.toBeInTheDocument();
    });
  });

  // 素直に縦積みすると作品名がサムネ・操作・進捗の下まで落ち、
  // ファーストビューに何の作品かが出ない
  it('狭い画面では箱ごと溶けて、親のグリッドへ直接並ぶ', () => {
    const { container } = renderRail();
    const rail = container.firstElementChild as HTMLElement;
    expect(rail.className).toContain('contents');
    // lg 以上では1列目の2行ぶんを1つのセルとして占める（タブが押し下げられないように）
    expect(rail.className).toContain('lg:row-span-2');
  });

  // サーバーはファイルを読む口を 409 で止めるので、押せる見た目のまま残さない。理由はボタン自体に書く（案 C）
  describe('処理中', () => {
    it('自分の転送中は主ボタンを止め、% 付きの文言にする。ダウンロードも止める', () => {
      mockUseProcessingStatus.mockReturnValue({
        status: 'uploading',
        progress: 45,
        label: 'x',
        blocksAccess: true
      });
      renderRail();
      expect(screen.getByRole('button', { name: /アップロード中 45%/ })).toBeDisabled();
      expect(screen.queryByRole('button', { name: '再生' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'ダウンロード' })).toBeDisabled();
    });

    it('ほかの端末の処理中はサーバーの uploadState で止める', () => {
      renderRail({ uploadState: 'finalizing' });
      expect(screen.getByRole('button', { name: /ファイルを更新中…/ })).toBeDisabled();
    });

    it('処理中でなければ今までどおり', () => {
      renderRail({ uploadState: null });
      expect(screen.getByRole('button', { name: '再生' })).toBeEnabled();
    });
  });
});
