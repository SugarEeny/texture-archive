import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SubscriptionPlanFormDialog } from './SubscriptionPlanFormDialog';
import { ApiError } from '@/services/apiFetch';

const mockCreators = [
  { id: 1, name: '作者A' },
  { id: 2, name: '作者B' }
];

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'プランを追加',
  creators: mockCreators,
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('SubscriptionPlanFormDialog', () => {
  it('name と author が未入力のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<SubscriptionPlanFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('initialValues がある場合各フィールドが初期値に設定される', async () => {
    await act(async () => {
      render(
        <SubscriptionPlanFormDialog
          {...defaultProps}
          initialValues={{ name: 'プラン名', tier: 2, authorId: 1, archivedAt: null }}
        />
      );
    });
    expect(screen.getByDisplayValue('プラン名')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2')).toBeInTheDocument();
  });

  // 廃止・削除などはページが決め、フッター（「⋯」/ 削除ボタン）へ素通しされる（EntityFormDialog の actions）。
  // 以前の onToggleArchive（左に廃止ボタン）は無い。廃止は actions の「⋯」へ移した
  it('actions を渡さなければ「⋯」も削除ボタンも、廃止ボタンも出ない', async () => {
    await act(async () => {
      render(
        <SubscriptionPlanFormDialog
          {...defaultProps}
          initialValues={{ name: 'プラン', tier: 1, authorId: 1, archivedAt: null }}
        />
      );
    });
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '廃止にする' })).not.toBeInTheDocument();
  });

  it('actions.menu を渡すと「⋯」が出て、項目を選ぶと onSelect が呼ばれる', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <SubscriptionPlanFormDialog
          {...defaultProps}
          initialValues={{ name: 'プラン', tier: 1, authorId: 1, archivedAt: null }}
          actions={{ menu: [{ label: '廃止にする', onSelect }], delete: { onDelete: vi.fn() } }}
        />
      );
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '廃止にする' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  // 保存の失敗（画像の 400 など）と操作の失敗（廃止・削除）は別のスロット。両方出てよい
  it('actions.error と保存の失敗は別々に出る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(400, 'SVG は受け付けられません'));
    await act(async () => {
      render(
        <SubscriptionPlanFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ name: 'プラン', tier: 1, authorId: 1, archivedAt: null }}
          actions={{ delete: { onDelete: vi.fn() }, error: '廃止に失敗しました' }}
        />
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent('廃止に失敗しました');
    const nameInput = screen.getByDisplayValue('プラン');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '新プラン');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await screen.findByText('SVG は受け付けられません');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      'SVG は受け付けられません',
      '廃止に失敗しました'
    ]);
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(
        <SubscriptionPlanFormDialog
          {...defaultProps}
          initialValues={{ name: 'プラン', tier: 1, authorId: 1, archivedAt: null }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('onSubmit は { name, tier, authorId } のみを渡す（archivedAt は含まない）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <SubscriptionPlanFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{
            name: 'プラン',
            tier: 1,
            authorId: 1,
            archivedAt: '2024-01-01T00:00:00Z'
          }}
        />
      );
    });
    const nameInput = screen.getByDisplayValue('プラン');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '新プラン');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: '新プラン',
      tier: 1,
      authorId: 1,
      description: null
    });
    expect(onSubmit).not.toHaveBeenCalledWith(
      expect.objectContaining({ archivedAt: expect.anything() })
    );
  });
});

describe('SubscriptionPlanFormDialog（バナー画像）', () => {
  const REGISTERED_PATH = 'subscription-plans/3/banner-0123456789ab.png';
  const REGISTERED_URL = '/api/media/subscription-plans/3/banner?v=banner-0123456789ab.png';

  const plan = { id: 3, name: 'プラン', tier: 1, authorId: 1, archivedAt: null };
  const withoutBanner = { ...plan, bannerPath: null };
  const withBanner = { ...plan, bannerPath: REGISTERED_PATH };

  function png(name = 'banner.png') {
    return new File(['dummy'], name, { type: 'image/png' });
  }

  async function renderDialog(
    props: Partial<React.ComponentProps<typeof SubscriptionPlanFormDialog>> = {}
  ) {
    await act(async () => {
      render(<SubscriptionPlanFormDialog {...defaultProps} {...props} />);
    });
  }

  function chooseFile(file: File) {
    fireEvent.change(screen.getByTestId('banner-file-input'), { target: { files: [file] } });
  }

  const saveButton = () => screen.getByRole('button', { name: '保存する' });

  it('作者欄の下に「バナー画像」欄を出す（追加でも編集でも）', async () => {
    await renderDialog();
    expect(screen.getByRole('group', { name: 'バナー画像' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toBeInTheDocument();
  });

  it('編集では登録済みのバナーが（?v= 付きの URL で）プレビューに出る', async () => {
    await renderDialog({ initialValues: withBanner });
    expect(screen.getByRole('img', { name: 'バナー画像のプレビュー' })).toHaveAttribute(
      'src',
      REGISTERED_URL
    );
    expect(screen.getByText('登録済みの画像')).toBeInTheDocument();
  });

  it('バナーが無いプランの編集では帯（未設定）を出す', async () => {
    await renderDialog({ initialValues: withoutBanner });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toBeInTheDocument();
  });

  it('バナーだけ変えても保存でき、送信に banner: { kind: set, file } が載る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit, initialValues: withoutBanner });
    expect(saveButton()).toBeDisabled();

    const file = png();
    chooseFile(file);
    expect(saveButton()).toBeEnabled();
    await userEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'プラン',
      tier: 1,
      authorId: 1,
      description: null,
      banner: { kind: 'set', file }
    });
  });

  it('登録済みのバナーをクリアすると banner: { kind: clear } が載り、それだけで保存できる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit, initialValues: withBanner });
    expect(saveButton()).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'クリア' }));
    expect(saveButton()).toBeEnabled();
    await userEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'プラン',
      tier: 1,
      authorId: 1,
      description: null,
      banner: { kind: 'clear' }
    });
  });

  it('バナーに触らなければ banner キーを送らない（サーバは未指定なら既存のバナーに触らない）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit, initialValues: withBanner });
    const nameInput = screen.getByDisplayValue('プラン');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '新プラン');
    await userEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: '新プラン',
      tier: 1,
      authorId: 1,
      description: null
    });
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('banner');
  });

  it('選んだ画像をリセットすると変更なしに戻り、保存できなくなる', async () => {
    await renderDialog({ initialValues: withBanner });
    chooseFile(png());
    expect(saveButton()).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('img', { name: 'バナー画像のプレビュー' })).toHaveAttribute(
      'src',
      REGISTERED_URL
    );
  });

  it('SVG を選ぶとエラーを出すが、直前の状態のまま他の変更は保存できる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit, initialValues: withoutBanner });
    const nameInput = screen.getByDisplayValue('プラン');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, '新プラン');

    chooseFile(new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }));
    expect(screen.getByRole('alert')).toHaveTextContent('SVG は使えません');
    // 断った選択は状態に入っていないので、エラーだけで保存を止めない
    expect(saveButton()).toBeEnabled();
    await userEvent.click(saveButton());

    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: '新プラン',
      tier: 1,
      authorId: 1,
      description: null
    });
  });

  it('保存に成功したらバナー欄も初期状態へ戻す（追加ダイアログは開閉後も mount されたまま）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit, initialValues: withoutBanner });
    chooseFile(png());
    expect(screen.getByRole('img', { name: 'バナー画像のプレビュー' })).toBeInTheDocument();

    await userEvent.click(saveButton());

    await waitFor(() => expect(screen.queryByRole('img')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /画像を選択、またはドロップ/ })).toBeInTheDocument();
  });

  describe('保存に失敗したとき', () => {
    it('サーバの文言をダイアログ内に出し、閉じない・入力も残す', async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new ApiError(400, '対応していない画像形式です（サーバ判定）'));
      const onOpenChange = vi.fn();
      await renderDialog({ onSubmit, onOpenChange, initialValues: withoutBanner });
      const file = png();
      chooseFile(file);
      await userEvent.click(saveButton());

      expect(await screen.findByRole('alert')).toHaveTextContent(
        '対応していない画像形式です（サーバ判定）'
      );
      expect(onOpenChange).not.toHaveBeenCalled();
      // 失敗時は入力を消さない（直して押し直せる）
      expect(screen.getByRole('img', { name: 'バナー画像のプレビュー' })).toBeInTheDocument();
      expect(screen.getByText('banner.png')).toBeInTheDocument();
    });

    it('Error でなければ既定の文言を出す', async () => {
      const onSubmit = vi.fn().mockRejectedValue('boom');
      await renderDialog({ onSubmit, initialValues: withoutBanner });
      chooseFile(png());
      await userEvent.click(saveButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('プランの保存に失敗しました');
    });

    it('押し直して成功したらエラーは消える', async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValueOnce(new ApiError(500, '一時的な失敗'))
        .mockResolvedValueOnce(undefined);
      await renderDialog({ onSubmit, initialValues: withoutBanner });
      chooseFile(png());
      await userEvent.click(saveButton());
      expect(await screen.findByRole('alert')).toHaveTextContent('一時的な失敗');

      await userEvent.click(saveButton());
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    it('閉じたらエラーを消す', async () => {
      const onSubmit = vi.fn().mockRejectedValue(new ApiError(400, '失敗した'));
      const onOpenChange = vi.fn();
      await renderDialog({ onSubmit, onOpenChange, initialValues: withoutBanner });
      chooseFile(png());
      await userEvent.click(saveButton());
      expect(await screen.findByRole('alert')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(screen.queryByText('失敗した')).not.toBeInTheDocument();
    });
  });
});

describe('SubscriptionPlanFormDialog 月額', () => {
  const base = { name: 'プラン', tier: 1, authorId: 1, archivedAt: null };

  async function renderFee(
    props: Partial<React.ComponentProps<typeof SubscriptionPlanFormDialog>>
  ) {
    await act(async () => {
      render(<SubscriptionPlanFormDialog {...defaultProps} {...props} />);
    });
  }

  it('応答に fee キーが無い（金額を見られない）編集では月額欄を出さず、送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderFee({ onSubmit, initialValues: base });
    expect(screen.queryByText('月額')).not.toBeInTheDocument();
    await userEvent.type(screen.getByDisplayValue('プラン'), 'X');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'プランX',
      tier: 1,
      authorId: 1,
      description: null
    });
  });

  it('fee: null（見られるが未設定）なら欄を出し、空のまま保存すると fee / currency とも null', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderFee({ onSubmit, initialValues: { ...base, fee: null, currency: null } });
    expect(screen.getByLabelText('月額')).toHaveValue(null);
    await userEvent.type(screen.getByDisplayValue('プラン'), 'X');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'プランX',
      tier: 1,
      authorId: 1,
      description: null,
      fee: null,
      currency: null
    });
  });

  it('月額を入れると fee と currency（既定 JPY）の両方を送る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderFee({ onSubmit, initialValues: { ...base, fee: null, currency: null } });
    await userEvent.type(screen.getByLabelText('月額'), '500');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'プラン',
      tier: 1,
      authorId: 1,
      description: null,
      fee: 500,
      currency: 'JPY'
    });
  });

  it('既存の月額が初期値に入る', async () => {
    await renderFee({ initialValues: { ...base, fee: 800, currency: 'USD' } });
    expect(screen.getByLabelText('月額')).toHaveValue(800);
  });
});

describe('SubscriptionPlanFormDialog の広幅レイアウト', () => {
  const base = { name: 'プラン', tier: 1, authorId: 1, archivedAt: null };
  const wraps = () => Array.from(document.querySelectorAll('[data-field-row]'));
  const inRow = (row: Element, label: string) => row.contains(screen.getByLabelText(label));

  async function renderPlan(
    props: Partial<React.ComponentProps<typeof SubscriptionPlanFormDialog>>
  ) {
    await act(async () => {
      render(<SubscriptionPlanFormDialog {...defaultProps} {...props} />);
    });
  }

  it('追加・編集とも max-w-2xl', async () => {
    await renderPlan({});
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('max-w-2xl');
  });

  it('編集でも max-w-2xl', async () => {
    await renderPlan({ initialValues: base });
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('max-w-2xl');
  });

  it('プラン名とティアが同じ行に入り、ティアは SP で w-24・@lg で全幅', async () => {
    await renderPlan({ initialValues: base });
    const row = wraps()[0];
    expect(row).toHaveClass('@lg:grid-cols-[minmax(0,1fr)_112px]');
    expect(inRow(row, 'プラン名')).toBe(true);
    expect(inRow(row, 'ティア')).toBe(true);
    expect(screen.getByLabelText('ティア')).toHaveClass('w-24', '@lg:w-full');
  });

  it('月額が見られるとき作者・月額・通貨が同じ行で、作者のセルは col-span-2', async () => {
    await renderPlan({ initialValues: { ...base, fee: null, currency: null } });
    expect(wraps()).toHaveLength(2);
    const row = wraps()[1];
    expect(row).toHaveClass('grid-cols-[112px_minmax(0,1fr)]');
    expect(inRow(row, '月額')).toBe(true);
    expect(inRow(row, '通貨')).toBe(true);
    expect(row.contains(screen.getByText('作者'))).toBe(true);
    expect(screen.getByText('作者').closest('.col-span-2')).toHaveClass('@lg:col-span-1');
  });

  it('月額欄が無い場合は作者が行に入らない', async () => {
    await renderPlan({ initialValues: base });
    expect(wraps()).toHaveLength(1);
    expect(wraps()[0].contains(screen.getByText('作者'))).toBe(false);
  });
});

describe('SubscriptionPlanFormDialog の説明文', () => {
  const base = { name: 'プラン', tier: 1, authorId: 1, archivedAt: null };

  async function renderPlan(
    props: Partial<React.ComponentProps<typeof SubscriptionPlanFormDialog>>
  ) {
    await act(async () => {
      render(<SubscriptionPlanFormDialog {...defaultProps} {...props} />);
    });
  }

  it('初期値の説明文が表示される', async () => {
    await renderPlan({ initialValues: { ...base, description: '特典あり\n月初に更新' } });
    expect(screen.getByLabelText('説明文')).toHaveValue('特典あり\n月初に更新');
  });

  it('編集すると description が送られる（前後の空白は除く）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderPlan({ onSubmit, initialValues: { ...base, description: '旧' } });
    await userEvent.clear(screen.getByLabelText('説明文'));
    await userEvent.type(screen.getByLabelText('説明文'), ' 新しい説明 ');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: '新しい説明' })
    );
  });

  it('空にすると null が送られる（消せる）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderPlan({ onSubmit, initialValues: { ...base, description: '旧' } });
    await userEvent.clear(screen.getByLabelText('説明文'));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: null })
    );
  });

  it('月額が見えない場合でも欄が出る。maxLength は上限', async () => {
    await renderPlan({ initialValues: base });
    expect(screen.queryByText('月額')).not.toBeInTheDocument();
    expect(screen.getByLabelText('説明文')).toHaveAttribute('maxlength', '2000');
  });

  it('月額の行には入らず全幅の 1 欄で、月額の後ろに置かれる', async () => {
    await renderPlan({ initialValues: { ...base, fee: null, currency: null } });
    const area = screen.getByLabelText('説明文');
    expect(area.closest('[data-field-row]')).toBeNull();
    const fee = screen.getByLabelText('月額');
    expect(fee.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
