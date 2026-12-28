import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { EditContentPageScaffold } from './EditContentPageScaffold';

vi.mock('react-router-dom', () => ({
  Navigate: ({ to }: { to: string }) => <div>Navigate:{to}</div>,
  useNavigate: () => vi.fn()
}));

let mockProcessingInfo: boolean | null = null;
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockProcessingInfo
}));

const baseForm = {
  isLoading: false,
  loadError: null,
  content: { id: 1, title: 'テスト' },
  masterData: {}
};

describe('EditContentPageScaffold', () => {
  it('isLoading=true のとき Loader を表示する', () => {
    const form = { ...baseForm, isLoading: true };
    render(<EditContentPageScaffold id={1} form={form} renderShell={() => <div>Shell</div>} />);
    expect(screen.queryByText('Shell')).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="brand-spinner"]')).toBeInTheDocument();
  });

  it('loadError がある場合エラーを表示する', () => {
    const form = { ...baseForm, loadError: 'ロードエラー', content: null, masterData: null };
    render(<EditContentPageScaffold id={1} form={form} renderShell={() => <div>Shell</div>} />);
    expect(screen.getByText('ロードエラー')).toBeInTheDocument();
  });

  it('content が null の場合デフォルトエラーを表示する', () => {
    const form = { ...baseForm, content: null, masterData: null };
    render(<EditContentPageScaffold id={1} form={form} renderShell={() => <div>Shell</div>} />);
    expect(screen.getByText('作品が見つかりません')).toBeInTheDocument();
  });

  it('正常ロード時に renderShell を呼び出す', () => {
    const renderShell = vi.fn(() => <div>Shell rendered</div>);
    render(<EditContentPageScaffold id={1} form={baseForm} renderShell={renderShell} />);
    expect(screen.getByText('Shell rendered')).toBeInTheDocument();
    expect(renderShell).toHaveBeenCalledWith(baseForm);
  });

  it('processingInfo が truthy のとき /contents/:id に Navigate する', () => {
    mockProcessingInfo = true;
    render(
      <EditContentPageScaffold id={42} form={baseForm} renderShell={() => <div>Shell</div>} />
    );
    expect(screen.getByText('Navigate:/contents/42')).toBeInTheDocument();
    mockProcessingInfo = null;
  });
});
