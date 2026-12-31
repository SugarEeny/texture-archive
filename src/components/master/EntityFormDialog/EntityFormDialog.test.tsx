import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntityFormDialog } from './EntityFormDialog';
import type { FieldDef } from './fields';

const FIELDS: FieldDef[] = [
  { kind: 'text', key: 'title', label: 'タイトル', placeholder: 'タイトルを入力', required: true }
];

const SELECT_OPTIONS = [
  { value: 'a', label: 'オプションA' },
  { value: 'b', label: 'オプションB' }
];

const FIELDS_WITH_SELECT: FieldDef[] = [
  { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
  { kind: 'select', key: 'type', label: 'タイプ', options: SELECT_OPTIONS, required: false }
];

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'タイトルを追加',
  fields: FIELDS,
  mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
    title: String(s['title'] ?? '').trim()
  }),
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('EntityFormDialog', () => {
  it('open=false のときコンテンツが表示されない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} open={false} />);
    });
    expect(screen.queryByText('タイトルを追加')).not.toBeInTheDocument();
  });

  it('recordId を渡すと ID を出し、開いたときのフォーカスは最初の欄のまま', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} title='タイトルを編集' recordId={42} />);
    });
    expect(screen.getByRole('button', { name: 'ID 42 をコピー' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('タイトルを入力')).toHaveFocus();
  });

  it('recordId が無ければ ID を出さない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('button', { name: /^ID / })).not.toBeInTheDocument();
  });

  it('required フィールドが空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('入力すると保存ボタンが有効になる', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存ボタンクリックで mapToSubmit 済みデータが onSubmit に渡る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ title: 'テスト' });
  });

  it('isSubmitting 中は保存ボタンが disabled', async () => {
    const onSubmit = vi.fn().mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('submit 成功後にフィールドがリセットされる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(screen.getByPlaceholderText('タイトルを入力')).toHaveValue('');
  });

  it('initialValues がある場合フィールドが初期値に設定される', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} initialValues={{ title: '既存タイトル' }} />);
    });
    expect(screen.getByDisplayValue('既存タイトル')).toBeInTheDocument();
  });

  it('initialValues から変更するとフィールドにオレンジ枠が表示される', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} initialValues={{ title: '旧タイトル' }} />);
    });
    const input = screen.getByDisplayValue('旧タイトル');
    await userEvent.clear(input);
    await userEvent.type(input, '新タイトル');
    expect(input.className).toContain('border-warning');
  });

  it('リセットボタンで initialValues に戻る', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} initialValues={{ title: '旧タイトル' }} />);
    });
    const input = screen.getByDisplayValue('旧タイトル');
    await userEvent.clear(input);
    await userEvent.type(input, '新タイトル');
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByDisplayValue('旧タイトル')).toBeInTheDocument();
  });

  // onSubmit の失敗は呼び出し側が表示する。ここで投げ直すと onClick の
  // unhandled rejection になり、入力を空へ戻すと入れ直しになる
  it('onSubmit が失敗しても入力を保持し、押し直せる状態に戻る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('保存できませんでした'));
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(screen.getByPlaceholderText('タイトルを入力')).toHaveValue('テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} initialValues={{ title: '既存' }} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('EntityFormDialog (select フィールド)', () => {
  const selectProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: 'アイテムを追加',
    fields: FIELDS_WITH_SELECT,
    mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
      name: String(s['name'] ?? '').trim(),
      type: String(s['type'] ?? 'a')
    }),
    onSubmit: vi.fn().mockResolvedValue(undefined)
  };

  // required でない select は「既定値がある」意味なので先頭を選んだ状態で始める
  it('required でない select は先頭の選択肢が既定になる', async () => {
    await act(async () => {
      render(<EntityFormDialog {...selectProps} />);
    });
    expect(screen.getByRole('combobox')).toHaveTextContent('オプションA');
  });

  it('select オプションが表示される', async () => {
    await act(async () => {
      render(<EntityFormDialog {...selectProps} />);
    });
    expect(screen.getByText('タイプ')).toBeInTheDocument();
  });

  it('select を変更すると dirty マークが付く (edit mode)', async () => {
    await act(async () => {
      render(<EntityFormDialog {...selectProps} initialValues={{ name: '既存', type: 'a' }} />);
    });
    const trigger = screen.getByRole('combobox');
    await userEvent.click(trigger);
    const optionB = await screen.findByRole('option', { name: 'オプションB' });
    await userEvent.click(optionB);
    expect(trigger.className).toContain('border-warning');
  });

  // 変えられない理由を欄の下に見せたいとき（自分自身の権限など）。disabledReason があれば無効になり、その文を出す
  it('disabledReason を渡すと select は無効になり、理由が欄の下に出る', async () => {
    const fields: FieldDef[] = [
      FIELDS_WITH_SELECT[0],
      {
        ...(FIELDS_WITH_SELECT[1] as Extract<FieldDef, { kind: 'select' }>),
        disabledReason: '変更できません'
      }
    ];
    await act(async () => {
      render(
        <EntityFormDialog
          {...selectProps}
          fields={fields}
          initialValues={{ name: '既存', type: 'a' }}
        />
      );
    });
    expect(screen.getByRole('combobox')).toBeDisabled();
    const reason = screen.getByText('変更できません');
    expect(reason).toHaveClass('text-xs', 'text-muted-foreground');
  });

  it('disabledReason が無ければ select は操作でき、理由の文も出ない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...selectProps} initialValues={{ name: '既存', type: 'a' }} />);
    });
    expect(screen.getByRole('combobox')).toBeEnabled();
  });

  it('select リセットボタンで initialValues に戻る', async () => {
    await act(async () => {
      render(<EntityFormDialog {...selectProps} initialValues={{ name: '既存', type: 'a' }} />);
    });
    const trigger = screen.getByRole('combobox');
    await userEvent.click(trigger);
    const optionB = await screen.findByRole('option', { name: 'オプションB' });
    await userEvent.click(optionB);
    const resetBtn = screen.getAllByRole('button', { name: 'リセット' })[0];
    await userEvent.click(resetBtn);
    expect(trigger.className).not.toContain('border-warning');
  });
});

describe('EntityFormDialog (searchableSelect フィールド)', () => {
  const SEARCHABLE_OPTIONS = [
    { value: 'plan:1', label: 'プラン: 岡田玲奈 / アーリーアクセス' },
    { value: 'plan:2', label: 'プラン: 佐藤太郎 / ベーシック' }
  ];

  const searchableFields = (
    options: ReadonlyArray<{ value: string; label: string }>
  ): FieldDef[] => [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    {
      kind: 'searchableSelect',
      key: 'target',
      label: '対象',
      options,
      placeholder: '対象を選択',
      required: true
    }
  ];

  const searchableProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: '契約を追加',
    mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
      name: String(s['name'] ?? '').trim(),
      target: String(s['target'] ?? '')
    })
  };

  it('絞り込んで選ぶと mapToSubmit に値が渡る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <EntityFormDialog
          {...searchableProps}
          fields={searchableFields(SEARCHABLE_OPTIONS)}
          onSubmit={onSubmit}
        />
      );
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト');
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.type(screen.getByRole('searchbox'), '佐藤');
    await userEvent.click(screen.getByRole('option', { name: 'プラン: 佐藤太郎 / ベーシック' }));

    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: 'テスト', target: 'plan:2' });
  });

  // select と同じく、options は非同期で届くので既定値を入れてはいけない
  it('required なら未選択始まりで、options が後から届いても勝手に選ばれない', async () => {
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(
        <EntityFormDialog
          {...searchableProps}
          fields={searchableFields([])}
          onSubmit={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト');
    expect(screen.getByRole('combobox')).toHaveTextContent('対象を選択');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();

    await act(async () => {
      view.rerender(
        <EntityFormDialog
          {...searchableProps}
          fields={searchableFields(SEARCHABLE_OPTIONS)}
          onSubmit={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });
    expect(screen.getByRole('combobox')).toHaveTextContent('対象を選択');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('initialValues があればそのラベルを表示する', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...searchableProps}
          fields={searchableFields(SEARCHABLE_OPTIONS)}
          initialValues={{ name: '既存', target: 'plan:1' }}
          onSubmit={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });
    expect(screen.getByRole('combobox')).toHaveTextContent('プラン: 岡田玲奈 / アーリーアクセス');
  });
});

describe('EntityFormDialog (required な select と後から届く options)', () => {
  const asyncFields = (options: ReadonlyArray<{ value: string; label: string }>): FieldDef[] => [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    {
      kind: 'select',
      key: 'target',
      label: '対象',
      options,
      placeholder: '対象を選択',
      required: true
    }
  ];

  const asyncProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: '契約を追加',
    mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
      name: String(s['name'] ?? '').trim(),
      target: String(s['target'] ?? '')
    })
  };

  // options はマスタを非同期で取ってから組み立てるので、初期化の時点では空配列になる。
  // ここで先頭を既定選択にすると「何も選んでいないのに選ばれている」状態が作れてしまう
  it('options が空のまま初期化されても未選択のままで、保存が有効にならない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(
        <EntityFormDialog {...asyncProps} fields={asyncFields([])} onSubmit={onSubmit} />
      );
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();

    // options が後から届いても勝手に選ばれない
    await act(async () => {
      view.rerender(
        <EntityFormDialog
          {...asyncProps}
          fields={asyncFields(SELECT_OPTIONS)}
          onSubmit={onSubmit}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();

    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: 'オプションB' }));
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: 'テスト', target: 'b' });
  });

  it('未選択のあいだは何を選ぶ欄か分かるプレースホルダを出す', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...asyncProps}
          fields={asyncFields([])}
          onSubmit={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });
    expect(screen.getByRole('combobox')).toHaveTextContent('対象を選択');
  });

  it('options が揃っていても required な select は未選択から始まる', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...asyncProps}
          fields={asyncFields(SELECT_OPTIONS)}
          onSubmit={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト');
    expect(screen.getByRole('combobox')).toHaveTextContent('対象を選択');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('EntityFormDialog (number + asyncSelect)', () => {
  const CREATORS = [
    { id: 1, name: '作者A' },
    { id: 2, name: '作者B' }
  ];

  const FIELDS_COMPLEX: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    {
      kind: 'number',
      key: 'tier',
      label: 'ティア',
      placeholder: '1',
      min: 0,
      minExclusive: true,
      widthClass: 'w-24',
      required: true
    },
    {
      kind: 'asyncSelect',
      key: 'authorId',
      label: '作者',
      options: CREATORS,
      required: true,
      placeholder: '作者を選択'
    }
  ];

  const complexProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: 'プランを追加',
    fields: FIELDS_COMPLEX,
    mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
      name: String(s['name'] ?? '').trim(),
      tier: Number(s['tier'] ?? 0),
      authorId: Number(s['authorId'] ?? 0)
    }),
    onSubmit: vi.fn().mockResolvedValue(undefined)
  };

  it('required フィールドが未入力のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<EntityFormDialog {...complexProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('tier=0 のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<EntityFormDialog {...complexProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト');
    await userEvent.type(screen.getByPlaceholderText('1'), '0');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('asyncSelect に動的オプションが表示される', async () => {
    await act(async () => {
      render(<EntityFormDialog {...complexProps} />);
    });
    const trigger = screen.getAllByRole('combobox')[0];
    await userEvent.click(trigger);
    expect(await screen.findByRole('option', { name: '作者A' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '作者B' })).toBeInTheDocument();
  });
});

describe('EntityFormDialog (date フィールド)', () => {
  const FIELDS_WITH_DATE: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    { kind: 'date', key: 'startedAt', label: '開始日', required: true },
    { kind: 'date', key: 'endedAt', label: '解約日' }
  ];

  const dateProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: '契約を追加',
    fields: FIELDS_WITH_DATE,
    mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
      name: String(s['name'] ?? '').trim(),
      startedAt: String(s['startedAt'] ?? ''),
      endedAt: String(s['endedAt'] ?? '') || null
    }),
    onSubmit: vi.fn().mockResolvedValue(undefined)
  };

  it('ネイティブの日付入力として描画される', async () => {
    await act(async () => {
      render(<EntityFormDialog {...dateProps} />);
    });
    expect(screen.getByLabelText('開始日')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('解約日')).toHaveAttribute('type', 'date');
  });

  it('required な date が空のあいだは保存ボタンが disabled', async () => {
    await act(async () => {
      render(<EntityFormDialog {...dateProps} />);
    });
    // 他の required を埋めて、日付だけが disabled の理由である状態にする
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト契約');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('required な date を入れると保存ボタンが有効になる（任意の date は空のままでよい）', async () => {
    await act(async () => {
      render(<EntityFormDialog {...dateProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト契約');
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    expect(screen.getByLabelText('解約日')).toHaveValue('');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  // サーバの zod は YYYY-MM-DD のみ受理する。DSL が ISO instant へ変換しないことを固定する
  it('YYYY-MM-DD 文字列がそのまま mapToSubmit に渡る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<EntityFormDialog {...dateProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト契約');
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('解約日'), { target: { value: '2026-06-30' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'テスト契約',
      startedAt: '2026-03-01',
      endedAt: '2026-06-30'
    });
  });

  it('initialValues の日付が入力欄に反映される', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...dateProps}
          initialValues={{ name: '既存契約', startedAt: '2026-03-01', endedAt: '2026-06-30' }}
        />
      );
    });
    expect(screen.getByLabelText('開始日')).toHaveValue('2026-03-01');
    expect(screen.getByLabelText('解約日')).toHaveValue('2026-06-30');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('日付を変更するとオレンジ枠が付き、リセットで initialValues に戻る', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...dateProps}
          initialValues={{ name: '既存契約', startedAt: '2026-03-01', endedAt: '' }}
        />
      );
    });
    const started = screen.getByLabelText('開始日');
    fireEvent.change(started, { target: { value: '2026-04-01' } });
    expect(started.className).toContain('border-warning');

    // リセットボタンは dirty なフィールドにしか出ないので、この時点では開始日の1つだけ
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByLabelText('開始日')).toHaveValue('2026-03-01');
    expect(screen.getByLabelText('開始日').className).not.toContain('border-warning');
  });

  it('submit 成功後に日付が空へリセットされる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<EntityFormDialog {...dateProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('名前を入力'), 'テスト契約');
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(screen.getByLabelText('開始日')).toHaveValue('');
  });
});

describe('EntityFormDialog (iconPicker フィールド)', () => {
  const FIELDS_WITH_ICON: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    {
      kind: 'iconPicker',
      key: 'icon',
      label: 'アイコン',
      resolveCurrentIconUrl: (iv) => (iv.id && iv.iconPath ? `/api/media/test/${iv.id}/icon` : null)
    }
  ];

  const iconProps = {
    open: true,
    onOpenChange: vi.fn(),
    title: 'アイコンテスト',
    fields: FIELDS_WITH_ICON,
    mapToSubmit: ({
      values: s,
      icons: ic
    }: {
      values: Record<string, unknown>;
      icons: Record<string, { iconFile: File | null; removeIcon: boolean }>;
    }) => ({
      name: String(s['name'] ?? '').trim(),
      iconFile: ic['icon']?.iconFile ?? null,
      removeIcon: ic['icon']?.removeIcon ?? false
    }),
    onSubmit: vi.fn().mockResolvedValue(undefined)
  };

  it('iconPicker のラベルと選択ボタンが表示される', async () => {
    await act(async () => {
      render(<EntityFormDialog {...iconProps} />);
    });
    expect(screen.getByText('アイコン')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'アイコンを選択' })).toBeInTheDocument();
  });

  it('initialValues に iconPath がある場合アイコン img が表示される', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...iconProps}
          initialValues={{ name: '既存', id: 5, iconPath: 'test/5/icon.webp' }}
        />
      );
    });
    expect(screen.getByRole('img')).toHaveAttribute('src', '/api/media/test/5/icon');
  });

  it('クリアを押すと removeIcon: true で submit される', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <EntityFormDialog
          {...iconProps}
          onSubmit={onSubmit}
          initialValues={{ name: '既存', id: 5, iconPath: 'test/5/icon.webp' }}
        />
      );
    });
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: '既存', iconFile: null, removeIcon: true });
  });
});

describe('EntityFormDialog (送信エラー)', () => {
  it('error を role=alert で出す', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} error='同じ対象で期間が重複する契約があります' />);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('同じ対象で期間が重複する契約があります');
  });

  it('error が無ければ alert を出さない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // ボタンと同じ行に置くと、長い文が細い列へ潰れて何行にも折れる。
  // エラーは行いっぱいに出したいので別のスロットに分けてある（実機で 131px / 4行になっていた）
  // 本文側に置くと、上へスクロールしているときに失敗へ気付けない
  it('エラーはボタンと同じ行ではなく、下に残る段のボタンの上に置かれる', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} error='失敗しました' />);
    });
    const alert = screen.getByRole('alert');
    const save = screen.getByRole('button', { name: '保存する' });
    expect(alert.parentElement).not.toBe(save.parentElement?.parentElement);
    expect(alert.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('modal-scroll-body')).not.toContainElement(alert);
  });
});

// FieldDef DSL は FieldValue = string | number | null しか表現できないため、
// リンク行やドメインのチップのような「配列を持つ入力」は DSL では書けない。
// bodyExtra はそれを行いっぱいの枠で差し込むための逃がし口
describe('EntityFormDialog (bodyExtra スロット)', () => {
  it('bodyExtra の中身をフィールドの下・フッターの上に描画する', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          bodyExtra={() => <div data-testid='links-panel'>リンク編集</div>}
        />
      );
    });
    const panel = screen.getByTestId('links-panel');
    const field = screen.getByPlaceholderText('タイトルを入力');
    const save = screen.getByRole('button', { name: '保存する' });
    // フィールドより後ろ・保存ボタンより前
    expect(field.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // フッター（ボタンと同じ行）とは別のスロットであること
    expect(panel.parentElement).not.toBe(save.parentElement?.parentElement);
  });

  it('bodyExtra を渡さなければ本文はフィールドだけのまま', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} />);
    });
    const field = screen.getByPlaceholderText('タイトルを入力');
    const body = field.closest('div.flex.flex-col.gap-4');
    // 本文直下はフィールドのラッパだけ = 空スロットの要素が挟まらない
    expect(body?.children.length).toBe(1);
  });
});

describe('EntityFormDialog (extraDirty / extraValid)', () => {
  const editProps = {
    ...defaultProps,
    initialValues: { title: '既存タイトル' }
  };

  it('フィールド未変更 + extraDirty=true なら保存できる', async () => {
    await act(async () => {
      render(<EntityFormDialog {...editProps} extraDirty />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('フィールド未変更 + extraDirty=false なら従来どおり保存できない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...editProps} extraDirty={false} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('フィールド未変更 + extraDirty 未指定なら従来どおり保存できない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...editProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  // 差し込んだパネル側（URL が不正など）からも保存を止められるようにする
  it('extraValid=false ならフィールドが変更済みでも保存できない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} extraValid={false} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('extraValid=false なら extraDirty=true でも保存できない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...editProps} extraDirty extraValid={false} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('extraValid 未指定なら true 扱いで従来どおり保存できる', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タイトルを入力'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });
});

// bodyExtra は全フィールドの後ろにしか置けないため、「名前 / 識別 / 別名 / アイコン」のように
// DSL で書けない入力をフィールドの間へ挟みたいときの口
describe('EntityFormDialog (slotsAfter スロット)', () => {
  const twoFields: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    { kind: 'text', key: 'note', label: 'メモ', placeholder: 'メモを入力' }
  ];

  it('指定したフィールドの直後・次のフィールドの前に描画する', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={twoFields}
          slotsAfter={{ name: () => <div data-testid='alias-panel'>別名</div> }}
        />
      );
    });
    const panel = screen.getByTestId('alias-panel');
    const name = screen.getByPlaceholderText('名前を入力');
    const note = screen.getByPlaceholderText('メモを入力');
    expect(name.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('bodyExtra と併用しても bodyExtra は全フィールドの後ろのまま', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={twoFields}
          slotsAfter={{ name: () => <div data-testid='alias-panel'>別名</div> }}
          bodyExtra={() => <div data-testid='links-panel'>リンク</div>}
        />
      );
    });
    const note = screen.getByPlaceholderText('メモを入力');
    const links = screen.getByTestId('links-panel');
    expect(note.compareDocumentPosition(links) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('slotsAfter を渡さなければ本文はフィールドだけのまま', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={twoFields} slotsAfter={{}} />);
    });
    const body = screen.getByPlaceholderText('名前を入力').closest('div.flex.flex-col.gap-4');
    // フィールド 2 つだけ = 空スロットの要素が挟まらない
    expect(body?.children.length).toBe(2);
  });
});

// 編集ダイアログの中の操作（削除・統合など）。ラベル・可否・実行はページが決めて actions で渡し、
// 表示は共通のフッター部品（MasterDialogFooter）が担う
describe('EntityFormDialog (actions)', () => {
  const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });
  const REASON = '34件の作品で使用中のため削除できません';

  async function renderDialog(extra: Partial<Parameters<typeof EntityFormDialog>[0]> = {}) {
    const onOpenChange = vi.fn();
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} onOpenChange={onOpenChange} {...extra} />);
    });
    return { onOpenChange };
  }

  it('actions を渡さなければ従来どおり（削除も「⋯」も出ず、右寄せ）', async () => {
    await renderDialog();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    const row = screen.getByRole('button', { name: 'キャンセル' }).parentElement?.parentElement;
    expect(row).toHaveClass('justify-end');
  });

  it('delete だけなら左に削除ボタンが直置きされ、押すと onDelete が呼ばれる', async () => {
    const user = setupUser();
    const onDelete = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ actions: { delete: { onDelete } }, onSubmit });
    const del = screen.getByRole('button', { name: '削除' });
    expect(
      del.compareDocumentPosition(screen.getByRole('button', { name: 'キャンセル' })) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    await user.click(del);
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // 削除は入力内容と無関係な操作。未入力・未変更で保存が止まっていても押せる
  it('保存が無効でも削除は押せる', async () => {
    await renderDialog({ actions: { delete: { onDelete: vi.fn() } } });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '削除' })).toBeEnabled();
  });

  it('disabledReason があれば削除は無効になり、理由がフッター上に出る', async () => {
    await renderDialog({ actions: { delete: { onDelete: vi.fn(), disabledReason: REASON } } });
    const del = screen.getByRole('button', { name: '削除' });
    expect(del).toBeDisabled();
    expect(del).toHaveAccessibleDescription(REASON);
    expect(screen.getByText(REASON)).toBeInTheDocument();
  });

  it('menu があれば「⋯」になり、削除は直置きされずメニューの中に入る', async () => {
    const user = setupUser();
    const onSelect = vi.fn();
    const onDelete = vi.fn();
    await renderDialog({
      actions: { menu: [{ label: '統合…', onSelect }], delete: { onDelete } }
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  // メニューは body 直下の Portal に出る。ここでの操作をダイアログの外側クリックと取り違えて
  // 編集ダイアログごと閉じないこと（z-[80] と Radix のレイヤー判定の両方が効いている確認）
  it('メニュー内の操作でダイアログ自体は閉じない', async () => {
    const user = setupUser();
    const { onOpenChange } = await renderDialog({
      actions: { menu: [{ label: '統合…', onSelect: vi.fn() }] }
    });
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('actions.error はフッターの上に role=alert で出る', async () => {
    await renderDialog({ actions: { error: '最後の管理者は外せません' } });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('最後の管理者は外せません');
    expect(
      alert.compareDocumentPosition(screen.getByRole('button', { name: '保存する' })) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  // 保存の失敗（error）は今までどおりフィールドの下。操作の失敗（actions.error）とは別のスロットで、統合しない
  it('error（保存の失敗）と actions.error（操作の失敗）は別々に出る', async () => {
    await renderDialog({ error: '保存に失敗しました', actions: { error: '操作に失敗しました' } });
    const alerts = screen.getAllByRole('alert');
    expect(alerts.map((a) => a.textContent)).toEqual(['保存に失敗しました', '操作に失敗しました']);
  });

  it('保存・削除・失敗の理由は、スクロールする本文の外に置く', async () => {
    await renderDialog({
      actions: { delete: { onDelete: vi.fn(), disabledReason: REASON }, error: '失敗' }
    });
    const body = screen.getByTestId('modal-scroll-body');
    expect(body).toContainElement(screen.getByPlaceholderText('タイトルを入力'));
    for (const name of ['保存する', 'キャンセル', '削除'])
      expect(body).not.toContainElement(screen.getByRole('button', { name }));
    expect(body).not.toContainElement(screen.getByRole('alert'));
  });
});

describe('EntityFormDialog (ラベルと入力欄の結び付き)', () => {
  const FIELDS_ALL: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力' },
    { kind: 'password', key: 'password', label: 'パスワード' },
    { kind: 'number', key: 'fee', label: '月額', placeholder: '500' },
    { kind: 'date', key: 'startedAt', label: '開始日' },
    { kind: 'select', key: 'type', label: 'タイプ', options: SELECT_OPTIONS },
    { kind: 'asyncSelect', key: 'authorId', label: '作者', options: [{ id: 1, name: '作者A' }] },
    { kind: 'searchableSelect', key: 'roleId', label: '役割', options: SELECT_OPTIONS }
  ];

  // ラベルを押すと欄に入り、読み上げで欄の名前が伝わる（テストもラベル名で欄を取れる）
  it.each([
    ['名前', 'INPUT'],
    ['パスワード', 'INPUT'],
    ['月額', 'INPUT'],
    ['開始日', 'INPUT'],
    ['タイプ', 'BUTTON'],
    ['作者', 'BUTTON'],
    ['役割', 'BUTTON']
  ])('%s の欄がラベル名で取れる', async (label, tagName) => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={FIELDS_ALL} />);
    });
    expect(screen.getByLabelText(label).tagName).toBe(tagName);
  });

  it('同じ欄の定義を 2 つ描いても id が重ならない', async () => {
    await act(async () => {
      render(
        <>
          <EntityFormDialog {...defaultProps} fields={FIELDS} />
          <EntityFormDialog {...defaultProps} title='もう 1 つ' fields={FIELDS} />
        </>
      );
    });
    const inputs = screen.getAllByLabelText(/タイトル/);
    expect(new Set(inputs.map((el) => el.id)).size).toBe(inputs.length);
  });
  describe('visibleWhen（表示条件）', () => {
    const COND_FIELDS: FieldDef[] = [
      { kind: 'text', key: 'name', label: '名前', required: true },
      {
        kind: 'select',
        key: 'kind',
        label: '種別',
        options: [
          { value: 'x', label: '種別X' },
          { value: 'y', label: '種別Y' }
        ]
      },
      {
        kind: 'select',
        key: 'period',
        label: '区切り',
        required: true,
        placeholder: '選んでください',
        options: [
          { value: 'p1', label: 'P1' },
          { value: 'p2', label: 'P2' }
        ],
        visibleWhen: { key: 'kind', equals: 'y' }
      }
    ];

    it('条件を満たさない欄は描画されない', async () => {
      await act(async () => {
        render(<EntityFormDialog {...defaultProps} fields={COND_FIELDS} />);
      });
      expect(screen.queryByLabelText('区切り')).not.toBeInTheDocument();
    });

    it('条件を満たす値に切り替えると欄が出る', async () => {
      await act(async () => {
        render(<EntityFormDialog {...defaultProps} fields={COND_FIELDS} />);
      });
      await userEvent.click(screen.getByLabelText('種別'));
      await userEvent.click(await screen.findByRole('option', { name: '種別Y' }));
      expect(screen.getByLabelText('区切り')).toBeInTheDocument();
    });

    it('隠れている required の欄は保存を止めない', async () => {
      await act(async () => {
        render(<EntityFormDialog {...defaultProps} fields={COND_FIELDS} />);
      });
      await userEvent.type(screen.getByLabelText('名前'), 'a');
      expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
    });

    it('表示されると required の判定に戻る', async () => {
      await act(async () => {
        render(<EntityFormDialog {...defaultProps} fields={COND_FIELDS} />);
      });
      await userEvent.type(screen.getByLabelText('名前'), 'a');
      await userEvent.click(screen.getByLabelText('種別'));
      await userEvent.click(await screen.findByRole('option', { name: '種別Y' }));
      expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    });

    it('隠れていても値は mapToSubmit に載る', async () => {
      const mapToSubmit = vi.fn().mockReturnValue({});
      await act(async () => {
        render(
          <EntityFormDialog
            {...defaultProps}
            fields={COND_FIELDS}
            initialValues={{ name: 'n', kind: 'x', period: 'p2' }}
            mapToSubmit={mapToSubmit}
          />
        );
      });
      await userEvent.type(screen.getByLabelText('名前'), 'z');
      await userEvent.click(screen.getByRole('button', { name: '保存する' }));
      expect(mapToSubmit.mock.calls[0][0].values['period']).toBe('p2');
    });
  });
});

describe('EntityFormDialog (size / slotsBeside)', () => {
  const twoFields: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    { kind: 'text', key: 'note', label: 'メモ', placeholder: 'メモを入力' }
  ];
  const card = () => screen.getByTestId('unified-modal-content');

  it('既定のカードは max-w-sm のまま', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={twoFields} />);
    });
    expect(card()).toHaveClass('max-w-sm', 'w-full');
  });

  it("size='wide' は max-w-2xl", async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={twoFields} size='wide' />);
    });
    expect(card()).toHaveClass('max-w-2xl');
    expect(card()).not.toHaveClass('max-w-sm');
  });

  // カード自身がスクロールすると、ボタンも一緒に流れる。上限が無いと、低い画面でボタンが画面の外に出る
  it.each(['default', 'wide'] as const)('%s のカードは画面の高さまでで、自身は流れない', (size) => {
    render(<EntityFormDialog {...defaultProps} fields={twoFields} size={size} />);
    expect(card()).toHaveClass('flex', 'max-h-full', 'flex-col');
    expect(card()).not.toHaveClass('overflow-y-auto');
  });

  it('欄の列は @container を持つ', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={twoFields} />);
    });
    const col = screen.getByPlaceholderText('名前を入力').closest('div.flex.flex-col.gap-4');
    expect(col).toHaveClass('@container');
  });

  it('slotsBeside の中身はその欄と同じ grid の包みの中に描く', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={twoFields}
          slotsBeside={{ name: () => <div data-testid='beside'>カバー</div> }}
        />
      );
    });
    const wrap = screen.getByTestId('beside').parentElement;
    expect(wrap).toHaveClass('grid', '@lg:grid-cols-[200px_minmax(0,1fr)]');
    expect(wrap).toContainElement(screen.getByPlaceholderText('名前を入力'));
    expect(wrap).not.toContainElement(screen.getByPlaceholderText('メモを入力'));
  });

  it('隠れた欄では slotsBeside も描かない', async () => {
    const fields: FieldDef[] = [
      { kind: 'text', key: 'a', label: 'A', placeholder: 'a を入力' },
      {
        kind: 'select',
        key: 'b',
        label: 'B',
        options: [{ value: 'x', label: 'X' }],
        visibleWhen: { key: 'a', equals: 'show' }
      }
    ];
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={fields}
          slotsBeside={{ b: () => <div data-testid='beside'>x</div> }}
        />
      );
    });
    expect(screen.queryByTestId('beside')).not.toBeInTheDocument();
  });
});

describe('EntityFormDialog (rows)', () => {
  const fields: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', placeholder: '名前を入力', required: true },
    { kind: 'text', key: 'x', label: 'X', placeholder: 'x を入力' },
    { kind: 'text', key: 'y', label: 'Y', placeholder: 'y を入力' },
    { kind: 'text', key: 'note', label: 'メモ', placeholder: 'メモを入力' }
  ];
  const rows = [
    { keys: ['x', 'y'], gridClass: 'grid-cols-2', cellClass: { y: 'col-span-1 test-cell' } }
  ];
  const wraps = () => document.querySelectorAll('[data-field-row]');

  it('行の欄は同じ data-field-row に入り gridClass が付く。行の外の欄は入らない', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={fields} rows={rows} />);
    });
    expect(wraps()).toHaveLength(1);
    const wrap = wraps()[0];
    expect(wrap).toHaveClass('grid', 'gap-x-6', 'gap-y-4', 'items-start', 'grid-cols-2');
    expect(wrap).toContainElement(screen.getByPlaceholderText('x を入力'));
    expect(wrap).toContainElement(screen.getByPlaceholderText('y を入力'));
    expect(wrap).not.toContainElement(screen.getByPlaceholderText('名前を入力'));
    expect(wrap).not.toContainElement(screen.getByPlaceholderText('メモを入力'));
  });

  it('cellClass がセルに付く', async () => {
    await act(async () => {
      render(<EntityFormDialog {...defaultProps} fields={fields} rows={rows} />);
    });
    const cell = screen.getByPlaceholderText('y を入力').closest('.test-cell');
    expect(cell).toHaveClass('min-w-0', 'col-span-1');
    expect(cell?.parentElement).toBe(wraps()[0]);
  });

  it('visibleWhen で隠れた欄はセルごと描かず、全員隠れたら包みも描かない', async () => {
    const hidden: FieldDef[] = [
      { kind: 'text', key: 'a', label: 'A', placeholder: 'a を入力' },
      {
        kind: 'select',
        key: 'b',
        label: 'B',
        options: [{ value: 'x', label: 'X' }],
        visibleWhen: { key: 'a', equals: 'show' }
      },
      {
        kind: 'select',
        key: 'c',
        label: 'C',
        options: [{ value: 'x', label: 'X' }],
        visibleWhen: { key: 'a', equals: 'show' }
      }
    ];
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={hidden}
          rows={[{ keys: ['b', 'c'], gridClass: 'grid-cols-2' }]}
        />
      );
    });
    expect(wraps()).toHaveLength(0);
    await userEvent.type(screen.getByPlaceholderText('a を入力'), 'show');
    expect(wraps()).toHaveLength(1);
    expect(wraps()[0].children).toHaveLength(2);
  });

  it('行の中の欄も入力すると保存できる（dirty の合流）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const mapToSubmit = vi.fn(({ values }: { values: Record<string, unknown> }) => values);
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={[
            { kind: 'text', key: 'x', label: 'X', placeholder: 'x を入力' },
            { kind: 'text', key: 'y', label: 'Y', placeholder: 'y を入力' }
          ]}
          rows={[{ keys: ['x', 'y'], gridClass: 'grid-cols-2' }]}
          initialValues={{ x: 'a', y: 'b' }}
          mapToSubmit={mapToSubmit}
          onSubmit={onSubmit}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText('y を入力'), 'v');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ y: 'bv' }));
  });

  it('行のメンバーの slotsAfter は行の直後に出る', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={fields}
          rows={rows}
          slotsAfter={{ x: () => <div data-testid='after-x'>後</div> }}
        />
      );
    });
    expect(wraps()[0].nextElementSibling).toBe(screen.getByTestId('after-x'));
    expect(wraps()[0]).not.toContainElement(screen.getByTestId('after-x'));
  });

  it('行のメンバーには slotsBeside を付けない（無視される）', async () => {
    await act(async () => {
      render(
        <EntityFormDialog
          {...defaultProps}
          fields={fields}
          rows={rows}
          slotsBeside={{ x: () => <div data-testid='beside-x'>横</div> }}
        />
      );
    });
    expect(screen.queryByTestId('beside-x')).not.toBeInTheDocument();
  });
});

describe('EntityFormDialog (textarea)', () => {
  const TEXTAREA_FIELDS: FieldDef[] = [
    { kind: 'text', key: 'name', label: '名前', required: true },
    {
      kind: 'textarea',
      key: 'memo',
      label: 'メモ',
      placeholder: 'メモを入力',
      maxLength: 50
    }
  ];
  const props = {
    ...defaultProps,
    fields: TEXTAREA_FIELDS,
    mapToSubmit: ({ values: s }: { values: Record<string, unknown> }) => ({
      name: String(s['name'] ?? ''),
      memo: String(s['memo'] ?? '')
    })
  };

  it('textarea が描かれ、ラベル名で取れる', async () => {
    await act(async () => {
      render(<EntityFormDialog {...props} />);
    });
    expect(screen.getByLabelText('メモ').tagName).toBe('TEXTAREA');
  });

  it('スクロールさせるため max-h が付き、maxLength が付く', async () => {
    await act(async () => {
      render(<EntityFormDialog {...props} />);
    });
    const el = screen.getByLabelText('メモ');
    expect(el).toHaveAttribute('maxlength', '50');
    expect(el.className).toContain('max-h-60');
  });

  it('改行を含む入力が mapToSubmit 経由で onSubmit に渡る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<EntityFormDialog {...props} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByLabelText('名前'), 'a');
    await userEvent.type(screen.getByLabelText('メモ'), '一行目{Enter}二行目');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: 'a', memo: '一行目\n二行目' });
  });

  it('編集で変えると変更の印が出て、リセットで戻る', async () => {
    await act(async () => {
      render(<EntityFormDialog {...props} initialValues={{ name: 'a', memo: '元' }} />);
    });
    const el = screen.getByLabelText('メモ');
    expect(screen.queryByRole('button', { name: 'リセット' })).not.toBeInTheDocument();
    await userEvent.type(el, '追加');
    expect(el.className).toContain('border-warning');
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByLabelText('メモ')).toHaveValue('元');
  });

  it('required で空白だけなら保存できず、入力すると保存できる', async () => {
    const fields: FieldDef[] = [{ kind: 'textarea', key: 'memo', label: 'メモ', required: true }];
    await act(async () => {
      render(<EntityFormDialog {...props} fields={fields} />);
    });
    await userEvent.type(screen.getByLabelText('メモ'), '  ');
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('メモ'), 'x');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });
});
