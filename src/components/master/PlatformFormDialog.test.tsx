import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlatformFormDialog } from './PlatformFormDialog';

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'プラットフォームを追加',
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('PlatformFormDialog', () => {
  it('名前フィールドとタイプセレクトが表示される', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    expect(screen.getByPlaceholderText('プラットフォーム名')).toBeInTheDocument();
    expect(screen.getByText('タイプ')).toBeInTheDocument();
  });

  it('名前が空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('名前を入力すると保存ボタンが有効になる', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('initialValues が反映される', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{ name: '既存プラットフォーム', type: 'subscription' }}
        />
      );
    });
    expect(screen.getByDisplayValue('既存プラットフォーム')).toBeInTheDocument();
  });

  it('保存ボタンクリックで name と type が onSubmit に渡る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト',
      type: 'purchase',
      billingPeriod: 'rolling',
      iconFile: null,
      removeIcon: false
    });
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog {...defaultProps} initialValues={{ name: '既存', type: 'purchase' }} />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('PlatformFormDialog のアイコンとドメイン', () => {
  it('アイコンピッカーが表示される', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: /アイコンを選択/ })).toBeInTheDocument();
  });

  it('iconPath がある場合にアイコン img が表示される', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{
            id: 7,
            name: 'サンプルストアA',
            type: 'purchase',
            iconPath: 'platforms/7/icon.webp'
          }}
        />
      );
    });
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      '/api/media/platforms/7/icon?v=icon.webp'
    );
  });

  it('既存のドメインがチップで初期表示される', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{
            id: 7,
            name: 'サンプルストアA',
            type: 'purchase',
            domains: ['example.com']
          }}
        />
      );
    });
    expect(screen.getByText('example.com')).toBeInTheDocument();
  });

  it('ドメインを足すと（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{ id: 7, name: 'サンプルストアA', type: 'purchase', domains: [] }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.type(screen.getByLabelText('ドメインを追加'), 'example.com{Enter}');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で domains が送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await user.type(screen.getByLabelText('ドメインを追加'), 'https://example.net/x{Enter}');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ domains: ['example.net'] }));
  });

  it('Enter を押していない入力も保存時に確定して送られる（打った内容を消さない）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await user.type(screen.getByLabelText('ドメインを追加'), 'example.org');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ domains: ['example.org'] }));
  });

  it('ドメインを触らなければ domains を送らない（サーバー側で全置換になるため）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{
            id: 7,
            name: 'サンプルストアA',
            type: 'purchase',
            domains: ['example.com']
          }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('プラットフォーム名'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ domains: expect.anything() })
    );
  });

  it('解釈できないドメインを入力しているあいだは保存できない', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    await user.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await user.type(screen.getByLabelText('ドメインを追加'), 'ex ample.com');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('保存に失敗したらサーバーの理由をそのまま表示する（重複ドメインの 409 など）', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new Error('他のプラットフォームが登録済みのドメインです: example.com（サンプルストアB）')
      );
    const user = userEvent.setup();
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await user.type(screen.getByLabelText('ドメインを追加'), 'example.com{Enter}');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '他のプラットフォームが登録済みのドメインです: example.com（サンプルストアB）'
    );
    // 直して押し直せるよう入力は残す
    expect(screen.getByDisplayValue('テスト')).toBeInTheDocument();
    expect(screen.getByText('example.com')).toBeInTheDocument();
  });

  // 削除・失敗理由はページが決め、フッターへ素通しされる（EntityFormDialog の actions）
  it('actions を渡さなければ削除ボタンは出ない', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog {...defaultProps} initialValues={{ name: '既存', type: 'purchase' }} />
      );
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.delete を渡すと削除ボタンが出て、押すと onDelete が呼ばれる', async () => {
    const onDelete = vi.fn();
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{ name: '既存', type: 'purchase' }}
          actions={{ delete: { onDelete } }}
        />
      );
    });
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  // 保存の失敗（ドメイン重複など）と操作の失敗（削除）は別のスロット。両方出てよい
  it('actions.error と保存の失敗は別々に出る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('重複ドメインです'));
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          actions={{ delete: { onDelete: vi.fn() }, error: '削除に失敗しました' }}
        />
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent('削除に失敗しました');
    await user.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    await screen.findByText('重複ドメインです');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      '重複ドメインです',
      '削除に失敗しました'
    ]);
  });
});

describe('PlatformFormDialog の請求の区切り', () => {
  async function pick(label: string, option: string) {
    await userEvent.click(screen.getByLabelText(label));
    await userEvent.click(await screen.findByRole('option', { name: option }));
  }

  it('購入のときは欄が出ない', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    expect(screen.queryByLabelText('請求の区切り')).not.toBeInTheDocument();
  });

  it('サブスクリプションに切り替えると欄が出て、既定は「支払日から 1 か月」', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    await pick('タイプ', 'サブスクリプション');
    expect(screen.getByLabelText('請求の区切り')).toHaveTextContent('支払日から 1 か月');
  });

  it('既存の値が initialValues から反映される', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{ name: '既存', type: 'subscription', billingPeriod: 'monthEnd' }}
        />
      );
    });
    expect(screen.getByLabelText('請求の区切り')).toHaveTextContent('月末締め');
  });

  it('保存で選んだ billingPeriod が載る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
    await pick('タイプ', 'サブスクリプション');
    await pick('請求の区切り', '月末締め');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'subscription', billingPeriod: 'monthEnd' })
    );
  });

  it('他の種別に変えて欄が隠れても値は保持して送る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ name: '既存', type: 'subscription', billingPeriod: 'monthEnd' }}
        />
      );
    });
    await pick('タイプ', '購入');
    expect(screen.queryByLabelText('請求の区切り')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'purchase', billingPeriod: 'monthEnd' })
    );
  });
});

describe('PlatformFormDialog の広幅レイアウト', () => {
  const wraps = () => document.querySelectorAll('[data-field-row]');

  it('追加でも max-w-2xl', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('max-w-2xl');
  });

  it('サブスクでは「タイプ」と「請求の区切り」が同じ行に入り、幅は SP で保ち @lg で全幅', async () => {
    await act(async () => {
      render(
        <PlatformFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: 'S', type: 'subscription' }}
        />
      );
    });
    expect(wraps()).toHaveLength(1);
    expect(wraps()[0]).toHaveClass('@lg:grid-cols-2');
    expect(wraps()[0]).toContainElement(screen.getByLabelText('タイプ'));
    expect(wraps()[0]).toContainElement(screen.getByLabelText('請求の区切り'));
    // cn() が variant 付きの w-* を落とさないこと
    expect(screen.getByLabelText('タイプ')).toHaveClass('w-48', '@lg:w-full');
    expect(screen.getByLabelText('請求の区切り')).toHaveClass('w-48', '@lg:w-full');
  });

  it('購入でも行は残り、請求の区切りは出ない', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    expect(wraps()).toHaveLength(1);
    expect(wraps()[0]).toContainElement(screen.getByLabelText('タイプ'));
    expect(screen.queryByLabelText('請求の区切り')).not.toBeInTheDocument();
  });

  it('ドメインの入力はアイコンと同じ包みに入る', async () => {
    await act(async () => {
      render(<PlatformFormDialog {...defaultProps} />);
    });
    const wrap = screen.getByLabelText('ドメインを追加').closest('.grid');
    expect(wrap).toHaveClass('@lg:grid-cols-[200px_minmax(0,1fr)]');
    expect(wrap).toContainElement(screen.getByText('アイコン'));
  });

  describe('別名', () => {
    const base = { id: 1, name: '既存', type: 'purchase' as const, aliases: ['旧ストア'] };

    it('初期値の別名がチップで出て、説明文も出る', async () => {
      await act(async () => {
        render(<PlatformFormDialog {...defaultProps} initialValues={base} />);
      });
      expect(screen.getByText('旧ストア')).toBeInTheDocument();
      expect(
        screen.getByText(
          '拡張がこの名前で送っても、このプラットフォームとして受けます。消すと、その名前で届いた投函は新しい仮登録になります'
        )
      ).toBeInTheDocument();
    });

    it('✕ で消すと aliases: [] 付きで送られる', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      await act(async () => {
        render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} initialValues={base} />);
      });
      await user.click(screen.getByRole('button', { name: '旧ストア を削除' }));
      await user.click(screen.getByRole('button', { name: '保存する' }));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: [] }));
    });

    it('入力して Enter で足すと aliases が送られる', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      await act(async () => {
        render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} />);
      });
      await user.type(screen.getByPlaceholderText('プラットフォーム名'), 'テスト');
      await user.type(screen.getByLabelText('別名を追加'), '別表記{Enter}');
      await user.click(screen.getByRole('button', { name: '保存する' }));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: ['別表記'] }));
    });

    it('触らなければ aliases は付かない', async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      await act(async () => {
        render(<PlatformFormDialog {...defaultProps} onSubmit={onSubmit} initialValues={base} />);
      });
      await user.type(screen.getByPlaceholderText('プラットフォーム名'), '改');
      await user.click(screen.getByRole('button', { name: '保存する' }));
      expect(onSubmit).toHaveBeenCalledWith(
        expect.not.objectContaining({ aliases: expect.anything() })
      );
    });

    it('別名だけの変更でも保存できる', async () => {
      const user = userEvent.setup();
      await act(async () => {
        render(<PlatformFormDialog {...defaultProps} initialValues={base} />);
      });
      expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
      await user.type(screen.getByLabelText('別名を追加'), '別表記{Enter}');
      expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
    });
  });
});
