import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../../utils/document/viewerSettings';
import { DocumentBottomBar } from './DocumentBottomBar';

// MiniPlayer は Router / 再生 Context に依存する（非アクティブ時 null）ためスタブ化する。
// props（variant/compact の中継）を検証できるよう、受け取った値を data-* へ出す
vi.mock('../../MiniPlayer', () => ({
  MiniPlayer: (p: { variant: string; compact?: boolean }) => (
    <div
      data-testid='mini-player-stub'
      data-variant={p.variant}
      data-compact={String(p.compact ?? false)}
    />
  )
}));

const defaultProps = {
  visible: true,
  globalPage: 3,
  totalPages: 12,
  isTotalExact: true,
  progressPercent: 40,
  onSeekPercent: vi.fn(),
  onOpenToc: vi.fn(),
  onOpenSearch: vi.fn(),
  onAddBookmark: vi.fn(),
  settings: DEFAULT_DOCUMENT_VIEWER_SETTINGS,
  onChangeSettings: vi.fn(),
  fullscreen: { supported: true, isFullscreen: false, toggle: vi.fn() },
  compact: false
};

// MiniPlayer が useNavigate を使うため Router が要る
function renderBar(props: Partial<typeof defaultProps> = {}) {
  return render(
    <MemoryRouter>
      <DocumentBottomBar {...defaultProps} {...props} />
    </MemoryRouter>
  );
}

describe('DocumentBottomBar', () => {
  it('現在ページと総ページ数を「N / M」形式で表示する', () => {
    renderBar({ globalPage: 3, totalPages: 12 });
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('/ 12')).toBeInTheDocument();
  });

  it('isTotalExact=false のとき総ページ数に「約」を付す', () => {
    renderBar({ isTotalExact: false, totalPages: 120 });
    expect(screen.getByText('/ 約120')).toBeInTheDocument();
  });

  it('進捗パーセントを四捨五入して表示する', () => {
    renderBar({ progressPercent: 41.6 });
    expect(screen.getByText('42%')).toBeInTheDocument();
  });

  it('スライダーが進捗パーセントを値として持つ', () => {
    renderBar({ progressPercent: 40 });
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '40');
  });

  it('スライダーのキーボード操作で onSeekPercent が呼ばれる', () => {
    const onSeekPercent = vi.fn();
    renderBar({ progressPercent: 40, onSeekPercent });
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(onSeekPercent).toHaveBeenCalledWith(41);
  });

  // 縦書き(vertical-rl)は RTL。シークバーも右=先頭 / 左=末尾に反転する（読み進み方向と一致）。
  // RTL 横スライダーでは ArrowRight が減少方向になるため、LTR の 41 と対になり 39 になる
  it('縦書き（RTL）ではシークバーの向きを反転する（ArrowRight で戻る）', () => {
    const onSeekPercent = vi.fn();
    renderBar({
      progressPercent: 40,
      onSeekPercent,
      settings: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, writingMode: 'vertical' }
    });
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(onSeekPercent).toHaveBeenCalledWith(39);
  });

  it('しおり追加ボタンクリックで onAddBookmark が呼ばれる', () => {
    const onAddBookmark = vi.fn();
    renderBar({ onAddBookmark });
    fireEvent.click(screen.getByTitle('ブックマークを追加'));
    expect(onAddBookmark).toHaveBeenCalled();
  });

  it('検索ボタンクリックで onOpenSearch が呼ばれる', () => {
    const onOpenSearch = vi.fn();
    renderBar({ onOpenSearch });
    fireEvent.click(screen.getByTitle('検索'));
    expect(onOpenSearch).toHaveBeenCalled();
  });

  it('ギャラリーチップクリックで onOpenToc が呼ばれる（目次・しおり）', () => {
    const onOpenToc = vi.fn();
    renderBar({ onOpenToc });
    fireEvent.click(screen.getByTitle('目次・ブックマークを開く'));
    expect(onOpenToc).toHaveBeenCalled();
  });

  it('設定ボタンは持たない（上部バーへ移動）', () => {
    renderBar();
    expect(screen.queryByTitle('設定')).not.toBeInTheDocument();
  });

  it('文字サイズ操作を下段に持つ', () => {
    const onChangeSettings = vi.fn();
    renderBar({ onChangeSettings });
    fireEvent.click(screen.getByTitle('文字を大きく'));
    expect(onChangeSettings).toHaveBeenCalledWith({ fontSize: 18 });
  });

  it('visible=true のとき pointer-events-auto クラスが付く', () => {
    const { container } = renderBar({ visible: true });
    expect(container.firstChild).toHaveClass('pointer-events-auto');
  });

  it('visible=false のとき pointer-events-none クラスが付く', () => {
    const { container } = renderBar({ visible: false });
    expect(container.firstChild).toHaveClass('pointer-events-none');
  });

  it('compact でも操作群（しおり/検索/文字サイズ）を保持する', () => {
    renderBar({ compact: true });
    expect(screen.getByTitle('ブックマークを追加')).toBeInTheDocument();
    expect(screen.getByTitle('検索')).toBeInTheDocument();
    expect(screen.getByText('17px')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  describe('MiniPlayer への variant/compact の中継', () => {
    it('通常レイアウトでは variant=floating・compact=false を渡す', () => {
      renderBar();
      const stub = screen.getByTestId('mini-player-stub');
      expect(stub).toHaveAttribute('data-variant', 'floating');
      expect(stub).toHaveAttribute('data-compact', 'false');
    });

    it('compact=true のとき MiniPlayer にも compact=true を渡す', () => {
      renderBar({ compact: true });
      const stub = screen.getByTestId('mini-player-stub');
      expect(stub).toHaveAttribute('data-variant', 'floating');
      expect(stub).toHaveAttribute('data-compact', 'true');
    });
  });
});
