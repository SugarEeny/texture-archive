import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorFormDialog } from './CreatorFormDialog';
import type { EntityLink } from '@/services/api';

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'クリエイターを追加',
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('CreatorFormDialog', () => {
  it('タイトル・名前入力・識別テキスト入力が表示される', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    expect(screen.getByText('クリエイターを追加')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('クリエイター名')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/漫画家/)).toBeInTheDocument();
  });

  it('アイコンピッカーが表示される', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: /アイコンを選択/ })).toBeInTheDocument();
  });

  it('name が空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('name を入力すると保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で onSubmit が { name, distinguishingText: null, iconFile: null, removeIcon: false } で呼ばれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト',
      distinguishingText: null,
      iconFile: null,
      removeIcon: false
    });
  });

  it('distinguishingText を入力して保存できる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト作者');
    await user.type(screen.getByPlaceholderText(/漫画家/), '声優');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト作者',
      distinguishingText: '声優',
      iconFile: null,
      removeIcon: false
    });
  });

  it('initialValues がある場合 name と distinguishingText が初期値に設定される', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{
            id: 1,
            name: '既存クリエイター',
            distinguishingText: '漫画家',
            iconPath: null
          }}
        />
      );
    });
    expect(screen.getByDisplayValue('既存クリエイター')).toBeInTheDocument();
    expect(screen.getByDisplayValue('漫画家')).toBeInTheDocument();
  });

  it('iconPath がある場合にアイコン img が表示される', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{
            id: 3,
            name: 'テスト',
            distinguishingText: null,
            iconPath: 'creators/3/icon.webp'
          }}
        />
      );
    });
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      '/api/media/creators/3/icon?v=icon.webp'
    );
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存', distinguishingText: null, iconPath: null }}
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
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{
            id: 3,
            name: 'テスト',
            distinguishingText: null,
            iconPath: 'creators/3/icon.webp'
          }}
        />
      );
    });
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト',
      distinguishingText: null,
      iconFile: null,
      removeIcon: true
    });
  });
});

const PLATFORMS = [{ id: 10, name: 'サンプルストアA', iconPath: null }];

const existingLink: EntityLink = {
  id: 1,
  url: 'https://example.com/a',
  label: '本店',
  sortOrder: 0,
  platform: null,
  resolvedBy: null
};

describe('CreatorFormDialog の外部リンク', () => {
  it('既存のリンクが初期表示される', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          platforms={PLATFORMS}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            links: [existingLink]
          }}
        />
      );
    });
    expect(screen.getByLabelText('リンクURL')).toHaveValue('https://example.com/a');
    expect(screen.getByLabelText('リンクのラベル')).toHaveValue('本店');
  });

  it('リンクを足すと（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          platforms={PLATFORMS}
          initialValues={{ id: 1, name: '既存', distinguishingText: null, iconPath: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(screen.getByLabelText('リンクURL'), 'https://example.net');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で links が配列順どおり送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} platforms={PLATFORMS} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(screen.getByLabelText('リンクURL'), 'https://example.net/x');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        links: [{ url: 'https://example.net/x', label: null, platformId: null }]
      })
    );
  });

  it('リンクを触らなければ links を送らない（サーバー側の全置換で id を無駄に振り直さないため）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          platforms={PLATFORMS}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            links: [existingLink]
          }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ links: expect.anything() })
    );
  });

  it('不正な URL のあいだは保存できない', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} platforms={PLATFORMS} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(screen.getByLabelText('リンクURL'), 'javascript:alert(1)');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('CreatorFormDialog の別名', () => {
  it('別名欄と成人向け欄が識別テキストとアイコンの間にある（成人向けは別名の下）', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    const labels = Array.from(document.querySelectorAll('label')).map((el) => el.textContent);
    // カバー画像はアイコンの欄の右隣（slotsBeside）に置くので、アイコンの直後に並ぶ
    expect(labels).toEqual([
      '名前',
      '識別テキスト',
      '別名',
      '成人向け',
      'アイコン',
      'カバー画像',
      '外部リンク'
    ]);
  });

  it('既存の別名がチップで初期表示される', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            aliases: ['やまだ']
          }}
        />
      );
    });
    expect(screen.getByText('やまだ')).toBeInTheDocument();
  });

  it('別名だけ変えても（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存', distinguishingText: null, iconPath: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.type(screen.getByLabelText('別名を追加'), 'やまだ{Enter}');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で aliases が送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.type(screen.getByLabelText('別名を追加'), 'やまだ{Enter}');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: ['やまだ'] }));
  });

  it('別名を触らなければ aliases を送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            aliases: ['やまだ']
          }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ aliases: expect.anything() })
    );
  });

  it('成人向けの初期値が initialValues.adult から入る', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            adult: true
          }}
        />
      );
    });
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveAttribute('aria-checked', 'true');
  });

  it('追加では成人向けが未設定で始まる', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('radio', { name: '未設定' })).toHaveAttribute('aria-checked', 'true');
  });

  it('成人向けだけ変えても（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{ id: 1, name: '既存', distinguishingText: null, iconPath: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'なし' }));
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で adult が送られる（あり は true、未設定へ戻すと null）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('radio', { name: 'あり' }));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ adult: true }));
  });

  it('既存が あり のとき 未設定 に戻すと adult: null を送る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            adult: true
          }}
        />
      );
    });
    await user.click(screen.getByRole('radio', { name: '未設定' }));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ adult: null }));
  });

  it('成人向けを触らなければ adult を送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{
            id: 1,
            name: '既存',
            distinguishingText: null,
            iconPath: null,
            adult: null
          }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ adult: expect.anything() })
    );
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('adult');
  });

  it('保存に失敗すると409の文言が表示され、入力は保持される', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('名前と同じ別名は登録できません'));
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(await screen.findByText('名前と同じ別名は登録できません')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('クリエイター名')).toHaveValue('テスト');
  });

  // 統合・削除などはページが決め、フッター（「⋯」/ 削除ボタン）へ素通しされる（EntityFormDialog の actions）
  it('actions を渡さなければ「⋯」も削除ボタンも出ない', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.menu を渡すと「⋯」が出て、項目を選ぶと onSelect が呼ばれる', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <CreatorFormDialog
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

  it('actions.error は保存の失敗とは別に出る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('名前と同じ別名は登録できません'));
    const user = userEvent.setup();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          actions={{ delete: { onDelete: vi.fn() }, error: '削除に失敗しました' }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    await screen.findByText('名前と同じ別名は登録できません');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      '名前と同じ別名は登録できません',
      '削除に失敗しました'
    ]);
  });
});

describe('CreatorFormDialog（カバー画像）', () => {
  const coverInput = () => screen.getByTestId('banner-file-input') as HTMLInputElement;
  const png = () => new File(['dummy'], 'cover.png', { type: 'image/png' });
  const withCover = {
    id: 3,
    name: 'テスト',
    distinguishingText: null,
    coverPath: 'cover-0123456789ab.png'
  };

  it('追加モードでも「カバー画像」欄が出て、カードは広幅になる', async () => {
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} />);
    });
    expect(screen.getByText('カバー画像')).toBeInTheDocument();
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('max-w-2xl');
  });

  it('ファイルを選ぶと保存でき、送信データに cover: set が載る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    const file = png();
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ id: 3, name: 'テスト', distinguishingText: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    fireEvent.change(coverInput(), { target: { files: [file] } });
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ cover: { kind: 'set', file } })
    );
  });

  it('触らなければ cover キーが無い', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('cover');
  });

  it('登録済みのカバーをクリアすると cover: clear が載る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} initialValues={withCover} />);
    });
    await user.click(screen.getByRole('button', { name: 'クリア' }));
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ cover: { kind: 'clear' } }));
  });

  it('断った選択（形式違い）では保存を止めず cover も載らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<CreatorFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('クリエイター名'), 'テスト');
    const bad = new File(['x'], 'a.txt', { type: 'text/plain' });
    fireEvent.change(coverInput(), { target: { files: [bad] } });
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('cover');
  });

  it('外部リンクの一覧はカード全体がスクロールするので max-h-64 を持たない', async () => {
    await act(async () => {
      render(
        <CreatorFormDialog
          {...defaultProps}
          initialValues={{ id: 3, name: 'テスト', distinguishingText: null, links: [existingLink] }}
        />
      );
    });
    expect(screen.getByRole('list')).not.toHaveClass('max-h-64');
  });
});
