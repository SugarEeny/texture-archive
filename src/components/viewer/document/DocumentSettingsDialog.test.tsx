import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DocumentSettingsDialog } from './DocumentSettingsDialog';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../../utils/document/viewerSettings';
import type { DocumentViewerSettings } from '../../../utils/document/viewerSettings';

function renderDialog(
  override: Partial<DocumentViewerSettings> = {},
  onChange = vi.fn(),
  onOpenChange = vi.fn(),
  open = true
) {
  return render(
    <DocumentSettingsDialog
      open={open}
      onOpenChange={onOpenChange}
      settings={{ ...DEFAULT_DOCUMENT_VIEWER_SETTINGS, ...override }}
      onChange={onChange}
    />
  );
}

describe('DocumentSettingsDialog', () => {
  it('open=false のとき何も表示しない', () => {
    renderDialog({}, vi.fn(), vi.fn(), false);
    expect(screen.queryByText('表示設定')).not.toBeInTheDocument();
  });

  it('open=true のとき全設定項目のラベルを表示する', () => {
    renderDialog();
    expect(screen.getByText('表示設定')).toBeInTheDocument();
    expect(screen.getByText('書字方向')).toBeInTheDocument();
    expect(screen.getByText('フォント')).toBeInTheDocument();
    expect(screen.getByText('文字サイズ')).toBeInTheDocument();
    expect(screen.getByText('行間')).toBeInTheDocument();
    expect(screen.getByText('余白')).toBeInTheDocument();
    expect(screen.getByText('テーマ')).toBeInTheDocument();
    expect(screen.getByText('ルビ表示')).toBeInTheDocument();
    expect(screen.getByText('ページ送り方式')).toBeInTheDocument();
    expect(screen.getByText('本文レイアウト')).toBeInTheDocument();
    expect(screen.getByText('見開きの区切り線')).toBeInTheDocument();
    expect(screen.getByText('進捗表示')).toBeInTheDocument();
  });

  it('進捗表示はページ送りモードでも出る（スクロール専用にしない）', () => {
    renderDialog({ pageMode: 'paged' });
    expect(screen.getByText('進捗表示')).toBeInTheDocument();
  });

  it('「進捗率」クリックで onChange({ progressDisplay: "percent" }) が呼ばれる', async () => {
    const onChange = vi.fn();
    renderDialog({}, onChange);
    await userEvent.click(screen.getByText('進捗率'));
    expect(onChange).toHaveBeenCalledWith({ progressDisplay: 'percent' });
  });

  it('「スクロール」クリックで onChange({ pageMode: "scroll" }) が呼ばれる', async () => {
    const onChange = vi.fn();
    renderDialog({}, onChange);
    await userEvent.click(screen.getByText('スクロール'));
    expect(onChange).toHaveBeenCalledWith({ pageMode: 'scroll' });
  });

  it('「縦書き」クリックで onChange({ writingMode: "vertical" }) が呼ばれる', async () => {
    const onChange = vi.fn();
    renderDialog({}, onChange);
    await userEvent.click(screen.getByText('縦書き'));
    expect(onChange).toHaveBeenCalledWith({ writingMode: 'vertical' });
  });

  it('「ゴシック」クリックで onChange({ fontFamily: "gothic" }) が呼ばれる', async () => {
    const onChange = vi.fn();
    renderDialog({}, onChange);
    await userEvent.click(screen.getByText('ゴシック'));
    expect(onChange).toHaveBeenCalledWith({ fontFamily: 'gothic' });
  });

  it('「セピア」クリックで onChange({ theme: "sepia" }) が呼ばれる', async () => {
    const onChange = vi.fn();
    renderDialog({}, onChange);
    await userEvent.click(screen.getByText('セピア'));
    expect(onChange).toHaveBeenCalledWith({ theme: 'sepia' });
  });

  it('文字サイズの + で onChange({ fontSize: 18 }) が呼ばれる（17 から +1）', () => {
    const onChange = vi.fn();
    renderDialog({ fontSize: 17 }, onChange);
    fireEvent.click(screen.getByLabelText('文字サイズを増やす'));
    expect(onChange).toHaveBeenCalledWith({ fontSize: 18 });
  });

  it('文字サイズが上限 32 のとき + が disabled になる', () => {
    renderDialog({ fontSize: 32 });
    expect(screen.getByLabelText('文字サイズを増やす')).toBeDisabled();
  });

  it('行間の + で浮動小数点誤差なく onChange({ lineHeight: 1.9 }) が呼ばれる（1.8 から +0.1）', () => {
    const onChange = vi.fn();
    renderDialog({ lineHeight: 1.8 }, onChange);
    fireEvent.click(screen.getByLabelText('行間を増やす'));
    expect(onChange).toHaveBeenCalledWith({ lineHeight: 1.9 });
  });

  it('余白の − で onChange({ pageMargin: 20 }) が呼ばれる（24 から −4）', () => {
    const onChange = vi.fn();
    renderDialog({ pageMargin: 24 }, onChange);
    fireEvent.click(screen.getByLabelText('余白を減らす'));
    expect(onChange).toHaveBeenCalledWith({ pageMargin: 20 });
  });

  it('余白が下限 0 のとき − が disabled になる', () => {
    renderDialog({ pageMargin: 0 });
    expect(screen.getByLabelText('余白を減らす')).toBeDisabled();
  });

  it('数値入力の変更は範囲内にクランプされる（文字サイズ 99 → 32）', () => {
    const onChange = vi.fn();
    renderDialog({}, onChange);
    fireEvent.change(screen.getByLabelText('文字サイズ'), { target: { value: '99' } });
    expect(onChange).toHaveBeenCalledWith({ fontSize: 32 });
  });

  it('ルビ表示スイッチの切り替えで onChange({ ruby: false }) が呼ばれる', async () => {
    const onChange = vi.fn();
    renderDialog({ ruby: true }, onChange);
    await userEvent.click(screen.getByRole('switch', { name: 'ルビ表示' }));
    expect(onChange).toHaveBeenCalledWith({ ruby: false });
  });

  it('X ボタンクリックで onOpenChange(false) が呼ばれる', async () => {
    const onOpenChange = vi.fn();
    renderDialog({}, vi.fn(), onOpenChange);
    await userEvent.click(screen.getByTitle('閉じる'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  // ページめくりアニメーションは端末ごと localStorage の別系統。onPageAnimationChange を
  // 渡したときだけスイッチ行を出す（in-viewer 表示設定でのみ切替。/settings パネルには出さない）
  it('onPageAnimationChange 未指定ならアニメスイッチ行は出ない', () => {
    renderDialog();
    expect(screen.queryByText('ページめくりアニメーション')).not.toBeInTheDocument();
  });

  it('onPageAnimationChange 指定時にアニメスイッチ行が出る', () => {
    render(
      <DocumentSettingsDialog
        open
        onOpenChange={vi.fn()}
        settings={DEFAULT_DOCUMENT_VIEWER_SETTINGS}
        onChange={vi.fn()}
        pageAnimation
        onPageAnimationChange={vi.fn()}
      />
    );
    expect(screen.getByText('ページめくりアニメーション')).toBeInTheDocument();
  });

  it('アニメスイッチのトグルで onPageAnimationChange(false) が呼ばれる', async () => {
    const onPageAnimationChange = vi.fn();
    render(
      <DocumentSettingsDialog
        open
        onOpenChange={vi.fn()}
        settings={DEFAULT_DOCUMENT_VIEWER_SETTINGS}
        onChange={vi.fn()}
        pageAnimation
        onPageAnimationChange={onPageAnimationChange}
      />
    );
    await userEvent.click(screen.getByRole('switch', { name: 'ページめくりアニメーション' }));
    expect(onPageAnimationChange).toHaveBeenCalledWith(false);
  });
});
