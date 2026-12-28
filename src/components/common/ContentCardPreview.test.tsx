import { render, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { ContentCardPreview } from './ContentCardPreview';

const defaultProps = {
  title: 'テスト作品',
  thumbnailPreview: '',
  score: null,
  creators: [],
  tags: [],
  onSetThumbnail: vi.fn(),
  onClearThumbnail: vi.fn()
};

describe('ContentCardPreview', () => {
  it('タイトルが表示される', () => {
    render(<ContentCardPreview {...defaultProps} />);
    expect(screen.getByText('テスト作品')).toBeInTheDocument();
  });

  it('全フィールドが空のとき情報エリアにプレースホルダーが表示される', () => {
    render(<ContentCardPreview {...defaultProps} title='' />);
    expect(screen.getByText('ここに作品のプレビューが表示されます')).toBeInTheDocument();
  });

  it('タイトルが空でも他の情報があるときは「タイトル未入力」が表示される', () => {
    render(<ContentCardPreview {...defaultProps} title='' publisherName='テスト出版社' />);
    expect(screen.getByText('タイトル未入力')).toBeInTheDocument();
  });

  it('thumbnailPreview が空のときプレースホルダーアイコンが表示される', () => {
    render(<ContentCardPreview {...defaultProps} thumbnailPreview='' />);
    // 実サムネイル <img> は無いが、種別プレースホルダー(role=img)は表示される
    expect(screen.queryByRole('img', { name: defaultProps.title })).not.toBeInTheDocument();
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('contentTypeId を渡すと種別に応じたプレースホルダーが表示される', () => {
    render(<ContentCardPreview {...defaultProps} thumbnailPreview='' contentTypeId='video' />);
    expect(screen.getByRole('img', { name: '動画' })).toBeInTheDocument();
  });

  it('thumbnailPreview があるとき img が表示される', () => {
    render(<ContentCardPreview {...defaultProps} thumbnailPreview='blob:preview-url' />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', 'blob:preview-url');
  });

  it('contentTypeName バッジが表示される', () => {
    render(<ContentCardPreview {...defaultProps} contentTypeName='manga' />);
    expect(screen.getByText('manga')).toBeInTheDocument();
  });

  it('maturityRatingName バッジが表示される', () => {
    render(<ContentCardPreview {...defaultProps} maturityRatingName='R18' />);
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('publisherName が表示される', () => {
    render(<ContentCardPreview {...defaultProps} publisherName='テスト出版社' />);
    expect(screen.getByText('テスト出版社')).toBeInTheDocument();
  });

  it('クリエイタータグが表示される', () => {
    render(
      <ContentCardPreview
        {...defaultProps}
        creators={[
          { name: '作者A', role: '原作' },
          { name: '作者B', role: 'イラスト' }
        ]}
      />
    );
    expect(screen.getByText('原作: 作者A')).toBeInTheDocument();
    expect(screen.getByText('イラスト: 作者B')).toBeInTheDocument();
  });

  it('クリエイターが空のとき invisible クラスがつく', () => {
    const { container } = render(<ContentCardPreview {...defaultProps} creators={[]} />);
    // クリエイター行が invisible
    const creatorRow = container.querySelector('[data-testid="creator-row"]');
    expect(creatorRow).toHaveClass('invisible');
  });

  it('タグが表示される', () => {
    render(
      <ContentCardPreview
        {...defaultProps}
        tags={[{ name: 'ファンタジー' }, { name: 'アクション' }]}
      />
    );
    expect(screen.getByText('ファンタジー')).toBeInTheDocument();
    expect(screen.getByText('アクション')).toBeInTheDocument();
  });

  it('タグが空のとき invisible クラスがつく', () => {
    const { container } = render(<ContentCardPreview {...defaultProps} tags={[]} />);
    const tagRow = container.querySelector('[data-testid="tag-row"]');
    expect(tagRow).toHaveClass('invisible');
  });

  it('score が null でないとき StarRating の星が表示される', () => {
    const { container } = render(<ContentCardPreview {...defaultProps} score={4} />);
    // StarRating は 5つの Star SVG をレンダリングする
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(5);
  });

  it('サムネイル領域クリックで file input が click される', () => {
    render(<ContentCardPreview {...defaultProps} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByTestId('thumbnail-area'));
    expect(clickSpy).toHaveBeenCalledOnce();
  });

  it('ファイル選択で onSetThumbnail が呼ばれる', () => {
    const onSetThumbnail = vi.fn();
    render(<ContentCardPreview {...defaultProps} onSetThumbnail={onSetThumbnail} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['img'], 'cover.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:mock-url');
  });

  it('画像ファイルをドロップすると onSetThumbnail が呼ばれる', () => {
    const onSetThumbnail = vi.fn();
    render(<ContentCardPreview {...defaultProps} onSetThumbnail={onSetThumbnail} />);
    const file = new File(['img'], 'cover.jpg', { type: 'image/jpeg' });
    fireEvent.drop(screen.getByTestId('thumbnail-area'), {
      dataTransfer: { files: [file] }
    });
    expect(onSetThumbnail).toHaveBeenCalledWith(file, 'blob:mock-url');
  });

  it('非画像ファイルをドロップしても onSetThumbnail が呼ばれない', () => {
    const onSetThumbnail = vi.fn();
    render(<ContentCardPreview {...defaultProps} onSetThumbnail={onSetThumbnail} />);
    const file = new File(['data'], 'archive.zip', { type: 'application/zip' });
    fireEvent.drop(screen.getByTestId('thumbnail-area'), {
      dataTransfer: { files: [file] }
    });
    expect(onSetThumbnail).not.toHaveBeenCalled();
  });

  it('タイルが常に 4 つ固定順で出る', () => {
    render(<ContentCardPreview {...defaultProps} />);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['端末の画像を選ぶ', '一覧から選ぶ', '元に戻す', '削除']);
  });

  it('端末の画像を選ぶは常に有効で input.click を呼ぶ', () => {
    render(<ContentCardPreview {...defaultProps} />);
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    const btn = screen.getByRole('button', { name: '端末の画像を選ぶ' });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('各タイルの無効条件', () => {
    const { rerender } = render(<ContentCardPreview {...defaultProps} />);
    expect(screen.getByRole('button', { name: '一覧から選ぶ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '削除' })).toBeDisabled();
    rerender(
      <ContentCardPreview
        {...defaultProps}
        thumbnailPreview='blob:p'
        thumbnailModified
        onOpenFileList={vi.fn()}
        onResetThumbnail={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '一覧から選ぶ' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '削除' })).toBeEnabled();
    rerender(
      <ContentCardPreview {...defaultProps} thumbnailPreview='blob:p' onResetThumbnail={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
    rerender(<ContentCardPreview {...defaultProps} thumbnailModified />);
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
  });

  it('削除タイルは有効時だけ危険色', () => {
    const { rerender } = render(<ContentCardPreview {...defaultProps} />);
    expect(screen.getByRole('button', { name: '削除' }).className).not.toMatch(
      /text-on-art-danger/
    );
    rerender(<ContentCardPreview {...defaultProps} thumbnailPreview='blob:p' />);
    expect(screen.getByRole('button', { name: '削除' }).className).toMatch(/text-on-art-danger/);
  });

  it('一覧から選ぶで onOpenFileList が呼ばれ input.click は呼ばれない', () => {
    const onOpenFileList = vi.fn();
    render(<ContentCardPreview {...defaultProps} onOpenFileList={onOpenFileList} />);
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(onOpenFileList).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('タイルの面は下の絵をぼかす（明るい絵の文字が透けて文言と重ならないように）', () => {
    render(<ContentCardPreview {...defaultProps} />);
    for (const name of ['端末の画像を選ぶ', '一覧から選ぶ', '元に戻す', '削除']) {
      expect(screen.getByRole('button', { name }).className).toMatch(/backdrop-blur/);
    }
  });

  it('無効タイルを押しても何も呼ばれず input.click も呼ばれない', () => {
    const onClearThumbnail = vi.fn();
    render(<ContentCardPreview {...defaultProps} onClearThumbnail={onClearThumbnail} />);
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    for (const name of ['一覧から選ぶ', '元に戻す', '削除']) {
      const btn = screen.getByRole('button', { name });
      expect(btn.className).not.toMatch(/pointer-events-none/);
      // 無効でも面は有効と同じにそろえ、薄くするのは中身だけ
      expect(btn.className).not.toMatch(/opacity-50/);
      expect(btn.querySelector('[data-tile-content]')?.className).toMatch(/opacity-50/);
      fireEvent.click(btn);
    }
    expect(onClearThumbnail).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('膜は on-art-scrim で、隠れている間は pointer-events-none', () => {
    render(<ContentCardPreview {...defaultProps} />);
    const overlay = screen.getByRole('button', { name: '削除' }).closest('div.absolute');
    expect(overlay?.className).toMatch(/bg-on-art-scrim/);
    expect(overlay?.className).not.toMatch(/bg-black\/40/);
    expect(overlay?.className).toMatch(/(^|\s)pointer-events-none/);
    expect(overlay?.className).toMatch(/group-hover\/thumb:pointer-events-auto/);
  });

  it('ドラッグ中はタイルを出さずドロップ案内を出す', () => {
    render(<ContentCardPreview {...defaultProps} />);
    fireEvent.dragEnter(screen.getByTestId('thumbnail-area'), { dataTransfer: { files: [] } });
    expect(screen.queryByRole('button', { name: '削除' })).toBeNull();
    expect(screen.getByText('ここにサムネイルをドロップ')).toBeInTheDocument();
  });

  it('削除タイルで onClearThumbnail が呼ばれる', () => {
    const onClearThumbnail = vi.fn();
    render(
      <ContentCardPreview
        {...defaultProps}
        thumbnailPreview='blob:preview'
        onClearThumbnail={onClearThumbnail}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onClearThumbnail).toHaveBeenCalledTimes(1);
  });

  it('thumbnailModified=true のときサムネイル枠に警告リングがつく（絵の上なので固定色）', () => {
    render(<ContentCardPreview {...defaultProps} thumbnailModified={true} />);
    const area = screen.getByTestId('thumbnail-area');
    expect(area.className).toMatch(/ring-on-art-warning/);
  });

  it('thumbnailModified=false のとき warning のリングがつかない', () => {
    render(<ContentCardPreview {...defaultProps} thumbnailModified={false} />);
    const area = screen.getByTestId('thumbnail-area');
    expect(area.className).not.toMatch(/ring-on-art-warning/);
  });

  it('元に戻すタイルクリックで onResetThumbnail が呼ばれる', () => {
    const onResetThumbnail = vi.fn();
    render(
      <ContentCardPreview
        {...defaultProps}
        thumbnailModified={true}
        onResetThumbnail={onResetThumbnail}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(onResetThumbnail).toHaveBeenCalledTimes(1);
  });

  describe('タッチ端末（hover: none）', () => {
    let clickSpy: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(hover: none)' }));
      clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      clickSpy.mockRestore();
    });

    it('1 回目のタップは表示だけで picker を開かない', () => {
      render(<ContentCardPreview {...defaultProps} />);
      const area = screen.getByTestId('thumbnail-area');
      fireEvent.click(area);
      expect(area).toHaveAttribute('data-revealed', 'true');
      expect(clickSpy).not.toHaveBeenCalled();
    });

    it('表示中に一覧から選ぶで onOpenFileList が呼ばれ、picker は開かず閉じる', () => {
      const onOpenFileList = vi.fn();
      render(<ContentCardPreview {...defaultProps} onOpenFileList={onOpenFileList} />);
      const area = screen.getByTestId('thumbnail-area');
      fireEvent.click(area);
      fireEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
      expect(onOpenFileList).toHaveBeenCalledTimes(1);
      expect(clickSpy).not.toHaveBeenCalled();
      expect(area).toHaveAttribute('data-revealed', 'false');
    });

    it('表示中に端末の画像を選ぶで input.click が呼ばれる', () => {
      render(<ContentCardPreview {...defaultProps} />);
      fireEvent.click(screen.getByTestId('thumbnail-area'));
      fireEvent.click(screen.getByRole('button', { name: '端末の画像を選ぶ' }));
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });

    it('無効タイルは何もせず閉じもしない', () => {
      render(<ContentCardPreview {...defaultProps} />);
      const area = screen.getByTestId('thumbnail-area');
      fireEvent.click(area);
      fireEvent.click(screen.getByRole('button', { name: '削除' }));
      expect(area).toHaveAttribute('data-revealed', 'true');
    });

    it('外側の pointerdown で閉じる', () => {
      render(<ContentCardPreview {...defaultProps} />);
      const area = screen.getByTestId('thumbnail-area');
      fireEvent.click(area);
      fireEvent.pointerDown(document.body);
      expect(area).toHaveAttribute('data-revealed', 'false');
    });
  });
});
