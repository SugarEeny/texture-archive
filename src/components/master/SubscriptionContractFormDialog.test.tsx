import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SubscriptionContractFormDialog } from './SubscriptionContractFormDialog';
import type { SubscriptionContract } from '@/services/api';

const PLANS = [
  {
    id: 3,
    name: 'プレミアム',
    tier: 1,
    authorId: 10,
    archivedAt: null,
    usageCount: 2,
    platformIds: [],
    bannerPath: null,
    description: null
  },
  {
    id: 4,
    name: '旧プラン',
    tier: 2,
    authorId: 10,
    archivedAt: '2025-01-01T00:00:00.000Z',
    usageCount: 0,
    platformIds: [],
    bannerPath: null,
    description: null
  }
];

const PLATFORMS = [
  {
    id: 7,
    name: 'サンプルサブスクA',
    type: 'subscription' as const,
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling' as const,
    provisional: false,
    sourceName: null,
    usageCount: 3
  },
  {
    id: 8,
    name: 'サンプルストアA',
    type: 'purchase' as const,
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling' as const,
    provisional: false,
    sourceName: null,
    usageCount: 9
  }
];

const CREATORS = [{ id: 10, name: '作者A' }];

/** 編集対象。フォームが触らない項目（通貨・取り込み元・外部参照キー）を持たせてある */
const EXISTING: SubscriptionContract = {
  id: 1,
  targetKind: 'platform',
  targetId: 7,
  targetName: 'サンプルサブスクA',
  planId: null,
  platformId: 7,
  planArchived: false,
  amount: 980,
  currency: 'USD',
  baseAmount: 1500,
  baseCurrency: 'JPY',
  cycle: 'yearly',
  startedAt: '2025-01-01',
  endedAt: '2025-12-31',
  note: '年末に見直す',
  source: 'email',
  externalRef: 'mail-42',
  paymentCount: 0
};

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: '契約を追加',
  plans: PLANS,
  platforms: PLATFORMS,
  creators: CREATORS,
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

async function renderDialog(props: Partial<typeof defaultProps> = {}) {
  await act(async () => {
    render(<SubscriptionContractFormDialog {...defaultProps} {...props} />);
  });
}

function targetSelect() {
  return screen.getAllByRole('combobox')[0];
}

function cycleSelect() {
  return screen.getAllByRole('combobox')[1];
}

/** 契約対象は既定値を持たない（未選択始まり）ので、送信するテストでは明示的に選ぶ */
async function chooseTarget(name: string | RegExp) {
  await userEvent.click(targetSelect());
  await userEvent.click(await screen.findByRole('option', { name }));
}

describe('SubscriptionContractFormDialog (契約対象)', () => {
  it('プランとサブスクのプラットフォームが1つの select に並ぶ', async () => {
    await renderDialog();
    await userEvent.click(targetSelect());
    expect(
      await screen.findByRole('option', { name: 'プラン: 作者A / プレミアム' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'プラットフォーム: サンプルサブスクA' })
    ).toBeInTheDocument();
  });

  // 廃止プランの過去契約を編集できるように includeArchived で取っている
  it('廃止済みプランも選べる（廃止済みと分かる形で）', async () => {
    await renderDialog();
    await userEvent.click(targetSelect());
    expect(
      await screen.findByRole('option', { name: 'プラン: 作者A / 旧プラン（廃止済み）' })
    ).toBeInTheDocument();
  });

  // プランは年月が経つと100件を超える。作者名で絞れれば「クリエイターで絞る」を1欄で満たせる
  it('作者名を打つとそのクリエイターのプランだけに絞れる', async () => {
    await renderDialog();
    await userEvent.click(targetSelect());
    await userEvent.type(screen.getByRole('searchbox'), '作者A');

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('プラン: 作者A / プレミアム');
    expect(options[1]).toHaveTextContent('プラン: 作者A / 旧プラン（廃止済み）');
    expect(screen.queryByRole('option', { name: /サンプルサブスクA/ })).not.toBeInTheDocument();
  });

  it('プラン名でも絞れる', async () => {
    await renderDialog();
    await userEvent.click(targetSelect());
    await userEvent.type(screen.getByRole('searchbox'), 'プレミアム');
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  // 購入型プラットフォームに定額契約はぶら下がらない
  it('purchase 型のプラットフォームは候補に出さない', async () => {
    await renderDialog();
    await userEvent.click(targetSelect());
    await screen.findByRole('option', { name: 'プラットフォーム: サンプルサブスクA' });
    expect(screen.queryByRole('option', { name: /サンプルストアA/ })).not.toBeInTheDocument();
  });
});

describe('SubscriptionContractFormDialog (送信)', () => {
  it('プランを選ぶと planId 側に振り分けられる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit });

    await chooseTarget('プラン: 作者A / プレミアム');
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith({
      planId: 3,
      platformId: null,
      amount: 500,
      cycle: 'monthly',
      startedAt: '2026-03-01',
      endedAt: null,
      note: null
    });
  });

  it('プラットフォームを選ぶと platformId 側に振り分けられる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit });

    await chooseTarget('プラットフォーム: サンプルサブスクA');
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '980' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-01-01' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ planId: null, platformId: 7, amount: 980 })
    );
  });

  it('終了日は YYYY-MM-DD のまま送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit });

    await chooseTarget('プラン: 作者A / プレミアム');
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText(/終了日/), { target: { value: '2026-06-30' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ startedAt: '2026-03-01', endedAt: '2026-06-30' })
    );
  });

  // サーバは once + endedAt を 400 で弾く。入力が残っていても送らないことで構造的に防ぐ
  it('単発のときは終了日を送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onSubmit });

    await chooseTarget('プラン: 作者A / プレミアム');
    await userEvent.click(cycleSelect());
    await userEvent.click(await screen.findByRole('option', { name: '単発' }));
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '3000' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText(/終了日/), { target: { value: '2026-06-30' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ cycle: 'once', endedAt: null })
    );
  });

  it('終了日の欄に「この日まで契約」であることが書いてある', async () => {
    await renderDialog();
    expect(screen.getByText(/この日まで契約/)).toBeInTheDocument();
  });
});

describe('SubscriptionContractFormDialog (必須と初期値)', () => {
  it('金額と開始日が空のあいだは保存ボタンが disabled', async () => {
    await renderDialog();
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  // 実機で踏んだ穴: 対象が未選択でも金額と開始日を埋めると保存が押せてしまい、
  // planId も platformId も null のまま送ってサーバが 400 を返していた
  it('対象が未選択なら金額と開始日を埋めても保存できない', async () => {
    await renderDialog();
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('契約対象は未選択から始まり、何を選ぶ欄か分かる', async () => {
    await renderDialog();
    expect(targetSelect()).toHaveTextContent('契約対象を選択');
  });

  // 周期はほとんどが月額なので、選ばせずに既定値を入れておく
  it('課金周期は月額が既定で選ばれている', async () => {
    await renderDialog();
    expect(cycleSelect()).toHaveTextContent('月額');
  });

  it('既存契約の値が入力欄に反映される', async () => {
    await renderDialog({ initialValues: EXISTING } as Partial<typeof defaultProps>);

    expect(targetSelect()).toHaveTextContent('プラットフォーム: サンプルサブスクA');
    expect(cycleSelect()).toHaveTextContent('年額');
    expect(screen.getByLabelText('開始日')).toHaveValue('2025-01-01');
    expect(screen.getByLabelText(/終了日/)).toHaveValue('2025-12-31');
    expect(screen.getByDisplayValue('年末に見直す')).toBeInTheDocument();
    // 変更前なので保存は押せない
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('SubscriptionContractFormDialog (編集時の全項目置換)', () => {
  // PUT は部分更新ではないので、フォームが扱わない項目を送らないと既定値へ戻ってしまう
  it('通貨・取り込み元・外部参照キーを往復させる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ initialValues: EXISTING, onSubmit } as Partial<typeof defaultProps>);

    fireEvent.change(screen.getByLabelText(/終了日/), { target: { value: '2026-01-31' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'USD',
        source: 'email',
        externalRef: 'mail-42',
        platformId: 7,
        planId: null,
        cycle: 'yearly',
        endedAt: '2026-01-31'
      })
    );
  });

  // 金額が変わると元の換算額は嘘になる。サーバー側の換算規則に任せる
  it('金額を変えたら換算額は送らない（据え置きなら往復させる）', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ initialValues: EXISTING, onSubmit } as Partial<typeof defaultProps>);

    fireEvent.change(screen.getByDisplayValue('980'), { target: { value: '1200' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1200, baseAmount: undefined })
    );
  });

  it('金額を据え置いたら換算額を往復させる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ initialValues: EXISTING, onSubmit } as Partial<typeof defaultProps>);

    fireEvent.change(screen.getByLabelText(/終了日/), { target: { value: '2026-01-31' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ baseAmount: 1500 }));
  });
});

describe('SubscriptionContractFormDialog (サーバー拒否)', () => {
  // 期間重複(409) の理由はサーバーにしか無い。出さないと利用者は原因を知れない
  it('保存に失敗したら理由をダイアログ内に出し、入力を保持する', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('同じ対象の契約期間が重複しています'));
    await renderDialog({ onSubmit });

    await chooseTarget('プラン: 作者A / プレミアム');
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));

    expect(await screen.findByText('同じ対象の契約期間が重複しています')).toBeInTheDocument();
    // 入力が消えると入れ直しになる
    expect(screen.getByLabelText('開始日')).toHaveValue('2026-03-01');
  });
});

// 削除・失敗理由はページが決め、フッターへ素通しされる（EntityFormDialog の actions）
describe('SubscriptionContractFormDialog (actions)', () => {
  it('actions を渡さなければ削除ボタンは出ない', async () => {
    await renderDialog({ initialValues: EXISTING } as Partial<typeof defaultProps>);
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.delete を渡すと削除ボタンが出て、押すと onDelete が呼ばれる', async () => {
    const onDelete = vi.fn();
    await renderDialog({ initialValues: EXISTING, actions: { delete: { onDelete } } } as Partial<
      typeof defaultProps
    >);
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  // 保存の失敗（期間重複の 409 など）と操作の失敗（削除）は別のスロット。両方出てよい
  it('actions.error と保存の失敗は別々に出る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('同じ対象の契約期間が重複しています'));
    await renderDialog({
      onSubmit,
      actions: { delete: { onDelete: vi.fn() }, error: '削除に失敗しました' }
    } as Partial<typeof defaultProps>);
    expect(screen.getByRole('alert')).toHaveTextContent('削除に失敗しました');

    await chooseTarget('プラン: 作者A / プレミアム');
    fireEvent.change(screen.getByPlaceholderText('500'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('開始日'), { target: { value: '2026-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await screen.findByText('同じ対象の契約期間が重複しています');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      '同じ対象の契約期間が重複しています',
      '削除に失敗しました'
    ]);
  });
});

describe('SubscriptionContractFormDialog の広幅レイアウト', () => {
  const wraps = () => Array.from(document.querySelectorAll('[data-field-row]'));
  const rowOf = (label: string) => wraps().find((w) => w.contains(screen.getByLabelText(label)));

  it('max-w-2xl で、課金額と周期が同じ行（SP は w-32・@lg で全幅）', async () => {
    await renderDialog();
    expect(screen.getByTestId('unified-modal-content')).toHaveClass('max-w-2xl');
    const row = rowOf('1回の課金額');
    expect(row).toBeDefined();
    expect(row).toHaveClass('@lg:grid-cols-2');
    expect(row).toBe(rowOf('課金周期'));
    expect(screen.getByLabelText('1回の課金額')).toHaveClass('w-32', '@lg:w-full');
    expect(screen.getByLabelText('課金周期')).toHaveClass('w-32', '@lg:w-full');
  });

  it('開始日と終了日が同じ行', async () => {
    await renderDialog();
    const row = rowOf('開始日');
    expect(row).toHaveClass('@lg:grid-cols-2');
    expect(row).toBe(rowOf('終了日（この日まで契約）'));
    expect(row).not.toBe(rowOf('課金周期'));
  });

  it('契約対象とメモは行に入らない', async () => {
    await renderDialog();
    expect(wraps()).toHaveLength(2);
    expect(wraps().some((w) => w.contains(screen.getByText('契約対象')))).toBe(false);
    expect(wraps().some((w) => w.contains(screen.getByLabelText('メモ')))).toBe(false);
  });
});
