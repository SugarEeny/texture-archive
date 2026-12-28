/**
 * ViewerErrorScreen のテスト。
 * メッセージ描画と、閉じるボタンの遷移先分岐（履歴あり=戻る / 直リンク=フォールバック先）を検証。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerErrorScreen } from './ViewerErrorScreen';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

beforeEach(() => {
  mockNavigate.mockClear();
  // デフォルトを idx:0（直リンク）に設定
  history.replaceState({ idx: 0 }, '');
});

afterEach(() => {
  history.replaceState({ idx: 0 }, '');
});

const clickClose = () => fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

describe('ViewerErrorScreen', () => {
  it('メッセージと閉じるボタンを表示する', () => {
    render(<ViewerErrorScreen message='エラー: コンテンツが見つかりません' />);
    expect(screen.getByText('エラー: コンテンツが見つかりません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });

  it('履歴があるとき（idx>0）は前のページへ戻る', () => {
    history.replaceState({ idx: 1 }, '');
    render(<ViewerErrorScreen message='エラー' contentId={5} />);
    clickClose();
    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it('直リンク（idx=0）で contentId 指定時は詳細ページへ遷移する', () => {
    render(<ViewerErrorScreen message='エラー' contentId={5} />);
    clickClose();
    expect(mockNavigate).toHaveBeenCalledWith('/contents/5');
  });

  it('直リンク（idx=0）で contentId 未指定時はコンテンツ一覧へ遷移する', () => {
    render(<ViewerErrorScreen message='エラー' />);
    clickClose();
    expect(mockNavigate).toHaveBeenCalledWith('/contents');
  });
});
