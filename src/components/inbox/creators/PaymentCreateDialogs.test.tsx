import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentCreateDialogs } from './PaymentCreateDialogs';

const CREATORS = [
  { id: 5, name: '山田太郎' },
  { id: 6, name: '同名（声優）' }
];

function renderDialogs(over: Partial<React.ComponentProps<typeof PaymentCreateDialogs>> = {}) {
  const props = {
    creatorOpen: false,
    planOpen: false,
    authorId: 5 as number | null,
    creators: CREATORS,
    platforms: [],
    onCloseCreator: vi.fn(),
    onClosePlan: vi.fn(),
    onSubmitCreator: vi.fn().mockResolvedValue(undefined),
    onSubmitPlan: vi.fn().mockResolvedValue(undefined),
    ...over
  };
  render(<PaymentCreateDialogs {...props} />);
  return props;
}

describe('PaymentCreateDialogs', () => {
  it('どちらも閉じている間は何も描かない', () => {
    renderDialogs();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('クリエイター: 空のまま開き、名前を打つまで保存できない。保存すると入力値を渡す', async () => {
    const props = renderDialogs({ creatorOpen: true });
    expect(screen.getByText('クリエイターを追加')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: '保存する' });
    expect(save).toBeDisabled();

    await userEvent.type(screen.getByPlaceholderText('クリエイター名'), '新しい人');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(props.onSubmitCreator).toHaveBeenCalledWith(
      expect.objectContaining({ name: '新しい人', distinguishingText: null })
    );
  });

  it('プラン: ティア 1 と選んだクリエイターを入れた状態で開き、プラン名を打てば保存できる', async () => {
    const props = renderDialogs({ planOpen: true });
    expect(screen.getByText('プランを追加')).toBeInTheDocument();
    // 初期値（ティア 1・作者）は「変更」に数えないが、プラン名が必須なのでまだ保存できない
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    expect(screen.getByRole('combobox')).toHaveTextContent('山田太郎');

    await userEvent.type(screen.getByPlaceholderText('プラン名'), '標準');
    const save = screen.getByRole('button', { name: '保存する' });
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(props.onSubmitPlan).toHaveBeenCalledWith(
      expect.objectContaining({ name: '標準', tier: 1, authorId: 5 })
    );
  });

  it('閉じる（キャンセル）で onClose を呼ぶ', async () => {
    const props = renderDialogs({ planOpen: true });
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(props.onClosePlan).toHaveBeenCalled();
  });

  it('開き直すたびに入力は初期化される（開いている間だけマウントする）', async () => {
    const props = {
      creatorOpen: true,
      planOpen: false,
      authorId: 5,
      creators: CREATORS,
      platforms: [],
      onCloseCreator: vi.fn(),
      onClosePlan: vi.fn(),
      onSubmitCreator: vi.fn(),
      onSubmitPlan: vi.fn()
    };
    const { rerender } = render(<PaymentCreateDialogs {...props} />);
    await userEvent.type(screen.getByPlaceholderText('クリエイター名'), '途中');
    rerender(<PaymentCreateDialogs {...props} creatorOpen={false} />);
    rerender(<PaymentCreateDialogs {...props} creatorOpen />);
    expect(screen.getByPlaceholderText('クリエイター名')).toHaveValue('');
  });
});
