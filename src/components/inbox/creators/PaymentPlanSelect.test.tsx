import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentPlanSelect } from './PaymentPlanSelect';
import type { PlanOption } from '../../../utils/payments/planOptions';
import type { PlanChoice } from '../../../utils/payments/proposalView';

const OPTIONS: PlanOption[] = [
  {
    choice: { source: 'master', id: 1 },
    key: 'master:1',
    section: 'master',
    name: 'スタンダード',
    fee: null,
    tag: '同じ額の契約あり',
    muted: false
  },
  {
    choice: { source: 'master', id: 2 },
    key: 'master:2',
    section: 'master',
    name: 'プレミアム',
    fee: null,
    tag: null,
    muted: false
  },
  {
    choice: { source: 'master', id: 3 },
    key: 'master:3',
    section: 'master',
    name: '全部入り',
    fee: null,
    tag: null,
    muted: true
  }
];

function renderSelect(over: Partial<React.ComponentProps<typeof PaymentPlanSelect>> = {}) {
  const props = {
    options: OPTIONS,
    isEmpty: false,
    hasCreator: true,
    value: null as PlanChoice | null,
    onChange: vi.fn(),
    onCreatePlan: vi.fn(),
    ...over
  };
  render(<PaymentPlanSelect {...props} />);
  return props;
}

const trigger = () => screen.getByRole('combobox', { name: 'プラン' });

describe('PaymentPlanSelect', () => {
  it('未選択は警告枠のセレクトで「プランを選ぶ」を出す', () => {
    renderSelect();
    expect(trigger()).toHaveTextContent('プランを選ぶ');
    expect(trigger().className).toContain('border-warning');
  });

  it('選択済みはプラン名を出し、警告枠にしない', () => {
    renderSelect({ value: { source: 'master', id: 2 } });
    expect(trigger()).toHaveTextContent('プレミアム');
    expect(trigger().className).not.toContain('border-warning');
  });

  it('開くと、現在のチェック・同じ額のタグ・廃止の淡い表示とタグ、末尾に「プランを作る…」を出す', async () => {
    renderSelect({ value: { source: 'master', id: 1 } });
    await userEvent.click(trigger());

    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining('スタンダード'),
      expect.stringContaining('プレミアム'),
      expect.stringContaining('全部入り')
    ]);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(within(options[0]).getByText('同じ額の契約あり')).toBeInTheDocument();
    expect(within(options[2]).getByText('廃止')).toBeInTheDocument();
    expect(options[2].className).toContain('text-muted-foreground');
    expect(screen.getByRole('button', { name: 'プランを作る…' })).toBeInTheDocument();
  });

  it('選ぶと onChange にプラン id を渡して閉じる', async () => {
    const props = renderSelect();
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('option', { name: /プレミアム/ }));
    expect(props.onChange).toHaveBeenCalledWith({ source: 'master', id: 2 });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('「プランを作る…」で onCreatePlan を呼ぶ', async () => {
    const props = renderSelect();
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'プランを作る…' }));
    expect(props.onCreatePlan).toHaveBeenCalledTimes(1);
  });

  it('クリエイター未選択なら無効で「先にクリエイターを選ぶ」を出す（開けない）', async () => {
    renderSelect({ hasCreator: false, options: [] });
    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveTextContent('先にクリエイターを選ぶ');
    await userEvent.click(trigger());
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('プランが 0 件なら警告枠「このクリエイターにはプランがありません」と「プランを作る」ボタン', async () => {
    const props = renderSelect({ options: [], isEmpty: true });
    expect(screen.getByText('このクリエイターにはプランがありません')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'プランを作る' }));
    expect(props.onCreatePlan).toHaveBeenCalledTimes(1);
  });

  it('value が選択肢に無ければ未選択として扱う', () => {
    renderSelect({ value: { source: 'master', id: 999 } });
    expect(trigger()).toHaveTextContent('プランを選ぶ');
  });

  describe('onCreatePlan を渡さないとき（作る処理が無い）', () => {
    it('一覧の「プランを作る…」を出さない', async () => {
      renderSelect({ onCreatePlan: undefined });
      await userEvent.click(trigger());
      expect(screen.queryByText('プランを作る…')).not.toBeInTheDocument();
      expect(screen.getAllByRole('option')).toHaveLength(3);
    });

    it('プランが 0 件の警告枠は文言だけで、「プランを作る」ボタンを出さない', () => {
      renderSelect({ options: [], isEmpty: true, onCreatePlan: undefined });
      expect(screen.getByText('このクリエイターにはプランがありません')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'プランを作る' })).not.toBeInTheDocument();
    });
  });

  describe('サイトのプラン（未登録）の区画', () => {
    const SITE: PlanOption[] = [
      {
        choice: { source: 'site', id: 10 },
        key: 'site:10',
        section: 'site',
        name: 'ライトプラン',
        fee: { amount: 500, currency: 'JPY' },
        tag: '月額が同じ',
        muted: false
      },
      {
        choice: { source: 'site', id: 11 },
        key: 'site:11',
        section: 'site',
        name: 'プレミアムプラン',
        fee: { amount: 1000, currency: 'JPY' },
        tag: null,
        muted: false
      }
    ];

    it('区画見出しを出し、行は区画の順に並ぶ（見出しは option に数えない）', async () => {
      renderSelect({ options: [...OPTIONS, ...SITE] });
      await userEvent.click(trigger());
      expect(screen.getByRole('group', { name: 'マスタのプラン' })).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'サイトのプラン（未登録）' })).toBeInTheDocument();
      expect(screen.getByText('マスタのプラン')).toBeInTheDocument();
      expect(screen.getAllByRole('option')).toHaveLength(5);
    });

    it('サイトの区画の見出しは、マスタの区画があるときだけ区切り線を持つ', async () => {
      renderSelect({ options: [...OPTIONS, ...SITE] });
      await userEvent.click(trigger());
      expect(screen.getByText('サイトのプラン（未登録）').className).toContain('border-t');
      expect(screen.getByText('マスタのプラン').className).not.toContain('border-t');
    });

    it('各行に月額を出す', async () => {
      renderSelect({ options: SITE, hasCreator: false });
      await userEvent.click(trigger());
      const row = screen.getByRole('option', { name: /ライトプラン/ });
      expect(within(row).getByText('500 JPY')).toBeInTheDocument();
      expect(within(row).getByText('月額 500 JPY')).toBeInTheDocument();
    });

    it('マスタが無ければ、見出しはサイトのプランだけ', async () => {
      renderSelect({ options: SITE, hasCreator: false });
      await userEvent.click(trigger());
      expect(screen.queryByText('マスタのプラン')).not.toBeInTheDocument();
      expect(screen.getByText('サイトのプラン（未登録）').className).not.toContain('border-t');
    });

    it('クリエイター未確定でもサイトのプランがあれば開け、選ぶと site の choice を返す', async () => {
      const props = renderSelect({ options: SITE, hasCreator: false });
      expect(trigger()).toBeEnabled();
      await userEvent.click(trigger());
      await userEvent.click(screen.getByRole('option', { name: /プレミアムプラン/ }));
      expect(props.onChange).toHaveBeenCalledWith({ source: 'site', id: 11 });
    });

    it('「プランを作る…」はクリエイターがあるときだけ出す', async () => {
      renderSelect({ options: SITE, hasCreator: false });
      await userEvent.click(trigger());
      expect(screen.queryByRole('button', { name: 'プランを作る…' })).not.toBeInTheDocument();
    });

    it('マスタが 0 件でもサイトのプランがあれば警告枠にせず開ける', () => {
      renderSelect({ options: SITE, isEmpty: false });
      expect(screen.getByRole('combobox', { name: 'プラン' })).toBeInTheDocument();
    });
  });
});
