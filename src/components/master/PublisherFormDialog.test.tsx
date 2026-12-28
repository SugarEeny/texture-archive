import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublisherFormDialog } from './PublisherFormDialog';
import type { EntityLink } from '@/services/api';

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'パブリッシャーを追加',
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('PublisherFormDialog', () => {
  it('タイトルと名前入力が表示される', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(screen.getByText('パブリッシャーを追加')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('パブリッシャー名')).toBeInTheDocument();
  });

  it('アイコンピッカーが表示される', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: /アイコンを選択/ })).toBeInTheDocument();
  });

  it('iconPath テキスト入力は表示されない', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(screen.queryByPlaceholderText('/icons/example.png')).not.toBeInTheDocument();
  });

  it('name が空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('name を入力すると保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で onSubmit が { name, iconFile: null, removeIcon: false } で呼ばれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト',
      nameReading: null,
      iconFile: null,
      removeIcon: false
    });
  });

  it('initialValues がある場合 name が初期値に設定される', async () => {
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存パブ', iconPath: null }}
        />
      );
    });
    expect(screen.getByDisplayValue('既存パブ')).toBeInTheDocument();
  });

  it('iconPath がある場合にアイコン img が表示される', async () => {
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          initialValues={{ id: 5, name: 'テスト', iconPath: 'publishers/5/icon.webp' }}
        />
      );
    });
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      '/api/media/publishers/5/icon?v=icon.webp'
    );
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存', iconPath: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('クリアボタンを押すと removeIcon: true で submit される', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ id: 5, name: 'テスト', iconPath: 'publishers/5/icon.webp' }}
        />
      );
    });
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト',
      nameReading: null,
      iconFile: null,
      removeIcon: true
    });
  });
});

const PLATFORMS = [{ id: 10, name: 'サンプルストアA', iconPath: null }];

const existingLink: EntityLink = {
  id: 1,
  url: 'https://example.com/a',
  label: null,
  sortOrder: 0,
  platform: PLATFORMS[0],
  resolvedBy: 'domain'
};

describe('PublisherFormDialog の読み', () => {
  it('既存の読みが初期表示され、変えると保存で送られる（前後の空白は落とす）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ id: 1, name: '既存パブ', nameReading: 'きぞん' }}
        />
      );
    });
    const input = screen.getByDisplayValue('きぞん');
    await user.clear(input);
    await user.type(input, ' キゾン ');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ nameReading: 'キゾン' }));
  });

  it('読みを空にすると null で送る（サーバーで消す）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ id: 1, name: '既存パブ', nameReading: 'きぞん' }}
        />
      );
    });
    await user.clear(screen.getByDisplayValue('きぞん'));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ nameReading: null }));
  });
});

describe('PublisherFormDialog の外部リンク', () => {
  it('既存のリンクが初期表示される（解決済みプラットフォームのバッジ付き）', async () => {
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          platforms={PLATFORMS}
          initialValues={{ id: 1, name: '既存', iconPath: null, links: [existingLink] }}
        />
      );
    });
    expect(screen.getByLabelText('リンクURL')).toHaveValue('https://example.com/a');
    expect(screen.getByRole('button', { name: /プラットフォームを選択/ })).toHaveTextContent(
      'サンプルストアA'
    );
  });

  it('リンクを足すと（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          platforms={PLATFORMS}
          initialValues={{ id: 1, name: '既存', iconPath: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(screen.getByLabelText('リンクURL'), 'https://example.net');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で links が送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} onSubmit={onSubmit} platforms={PLATFORMS} />);
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(screen.getByLabelText('リンクURL'), 'https://example.net/x');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        links: [{ url: 'https://example.net/x', label: null, platformId: null }]
      })
    );
  });

  it('手動でプラットフォームを選ぶと platformId 付きで送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} onSubmit={onSubmit} platforms={PLATFORMS} />);
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(screen.getByLabelText('リンクURL'), 'https://example.net/x');
    await user.click(screen.getByRole('button', { name: /プラットフォームを選択/ }));
    await user.click(await screen.findByRole('menuitem', { name: /サンプルストアA/ }));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        links: [{ url: 'https://example.net/x', label: null, platformId: 10 }]
      })
    );
  });

  it('リンクを触らなければ links を送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          platforms={PLATFORMS}
          initialValues={{ id: 1, name: '既存', iconPath: null, links: [existingLink] }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ links: expect.anything() })
    );
  });
});

describe('PublisherFormDialog の別名', () => {
  it('別名欄は名前・読み・アイコンの後（アイコンの右隣）、外部リンクの前にある', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    const labels = Array.from(document.querySelectorAll('label')).map((el) => el.textContent);
    expect(labels).toEqual(['名前', '読み', 'アイコン', '別名', '外部リンク']);
  });

  it('追加モードでも広幅（max-w-2xl）で、別名の入力はアイコンと同じ包みに入る', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('max-w-2xl');
    const alias = screen.getByLabelText('別名を追加');
    const wrap = alias.closest('.grid');
    expect(wrap).toHaveClass('@lg:grid-cols-[200px_minmax(0,1fr)]');
    expect(wrap).toContainElement(screen.getByText('アイコン'));
  });

  it('外部リンクの一覧は max-h-64 で頭打ちにしない', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(document.querySelector('.max-h-64')).toBeNull();
  });

  it('既存の別名がチップで初期表示される', async () => {
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存', iconPath: null, aliases: ['やまだ商店'] }}
        />
      );
    });
    expect(screen.getByText('やまだ商店')).toBeInTheDocument();
  });

  it('別名だけ変えても（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存', iconPath: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.type(screen.getByLabelText('別名を追加'), 'やまだ商店{Enter}');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で aliases が送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    await user.type(screen.getByLabelText('別名を追加'), 'やまだ商店{Enter}');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: ['やまだ商店'] }));
  });

  it('別名を触らなければ aliases を送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ id: 1, name: '既存', iconPath: null, aliases: ['やまだ商店'] }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ aliases: expect.anything() })
    );
  });

  it('保存に失敗すると409の文言が表示され、入力は保持される', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('その名前は別名として登録されています'));
    const user = userEvent.setup();
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(await screen.findByText('その名前は別名として登録されています')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('パブリッシャー名')).toHaveValue('テスト');
  });

  // 統合・削除などはページが決め、フッター（「⋯」/ 削除ボタン）へ素通しされる（EntityFormDialog の actions）
  it('actions を渡さなければ「⋯」も削除ボタンも出ない', async () => {
    await act(async () => {
      render(<PublisherFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.menu を渡すと「⋯」が出て、項目を選ぶと onSelect が呼ばれる', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          actions={{ menu: [{ label: '統合…', onSelect }], delete: { onDelete: vi.fn() } }}
        />
      );
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  // 保存の失敗（自前 state）と操作の失敗（actions.error）は別のスロット。両方出てよい
  it('actions.error は保存の失敗とは別に出る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('その名前は別名として登録されています'));
    const user = userEvent.setup();
    await act(async () => {
      render(
        <PublisherFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          actions={{ delete: { onDelete: vi.fn() }, error: '削除に失敗しました' }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('パブリッシャー名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    await screen.findByText('その名前は別名として登録されています');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      'その名前は別名として登録されています',
      '削除に失敗しました'
    ]);
  });
});
