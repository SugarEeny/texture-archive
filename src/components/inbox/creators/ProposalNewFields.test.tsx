import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProposalNewFields } from './ProposalNewFields';
import type { PaymentProposal } from '../../../../server/helpers/inbox/payments/planPaymentProposals';
import type { PlanOption } from '../../../utils/payments/planOptions';
import type { ProposalDraft } from '../../../utils/payments/proposalView';

type NewProposal = Extract<PaymentProposal, { kind: 'new' }>;

const monthly: NewProposal = {
  kind: 'new',
  cycle: 'monthly',
  startedAt: '2024-04-01',
  endedAt: '2024-09-01',
  amount: 1000,
  currency: 'JPY',
  paymentIds: [1, 2, 3, 4, 5]
};
const ongoing: NewProposal = { ...monthly, endedAt: null };
const once: NewProposal = {
  kind: 'new',
  cycle: 'once',
  startedAt: '2024-12-24',
  amount: 3000,
  currency: 'JPY',
  paymentIds: [9]
};

const SITE_OPTION: PlanOption = {
  choice: { source: 'site', id: 10 },
  key: 'site:10',
  section: 'site',
  name: 'ライトプラン',
  fee: { amount: 1000, currency: 'JPY' },
  tag: null,
  muted: false
};

function renderFields(
  proposal: NewProposal,
  draft: ProposalDraft = { plan: null },
  empty = false,
  extra: { hasCreator?: boolean; site?: boolean } = {}
) {
  const onChange = vi.fn();
  const onCreatePlan = vi.fn();
  render(
    <ProposalNewFields
      proposal={proposal}
      draft={draft}
      planOptions={{
        options: empty
          ? []
          : [
              ...(extra.site ? [SITE_OPTION] : []),
              {
                choice: { source: 'master', id: 1 },
                key: 'master:1',
                section: 'master',
                name: '応援',
                fee: null,
                tag: null,
                muted: false
              }
            ],
        defaultChoice: null,
        aliases: new Map(),
        isEmpty: empty
      }}
      hasCreator={extra.hasCreator ?? true}
      onChange={onChange}
      onCreatePlan={onCreatePlan}
    />
  );
  return { onChange, onCreatePlan };
}

describe('ProposalNewFields: プランが 0 件のとき', () => {
  // 警告枠（文言 + ボタン）は 1 列目に収まらず文字が切れるので、行全体を使う
  it('プランの欄が 4 列グリッドの行全体にまたがる（枠の中で折り返せる幅になる）', () => {
    renderFields(monthly, { plan: null }, true);
    const field = screen
      .getByText('このクリエイターにはプランがありません')
      .closest('[data-field="plan"]');
    expect(field?.className).toContain('@md:col-span-4');
  });

  it('プランがあるときは 1 列のまま', () => {
    renderFields(monthly);
    const field = screen.getByRole('combobox', { name: 'プラン' }).closest('[data-field="plan"]');
    expect(field).not.toBeNull();
    expect(field?.className).not.toContain('col-span-4');
  });
});

describe('ProposalNewFields: 月額', () => {
  it('プラン・開始日・終了日・月額を案の値で出す', () => {
    renderFields(monthly);
    expect(screen.getByRole('combobox', { name: 'プラン' })).toBeInTheDocument();
    expect(screen.getByLabelText('開始日')).toHaveValue('2024-04-01');
    expect(screen.getByLabelText('終了日')).toHaveValue('2024-09-01');
    expect(screen.getByLabelText('月額')).toHaveValue('1000');
  });

  it('終了日が空（継続中）なら placeholder「継続中」', () => {
    renderFields(ongoing);
    const end = screen.getByLabelText('終了日');
    expect(end).toHaveValue('');
    expect(end).toHaveAttribute('placeholder', '継続中');
  });

  it('下書きの値が案の値より優先される', () => {
    renderFields(monthly, {
      plan: { source: 'master', id: 1 },
      startedAt: '2024-05-01',
      endedAt: null,
      amount: 1200
    });
    expect(screen.getByLabelText('開始日')).toHaveValue('2024-05-01');
    expect(screen.getByLabelText('終了日')).toHaveValue('');
    expect(screen.getByLabelText('月額')).toHaveValue('1200');
    expect(screen.getByRole('combobox', { name: 'プラン' })).toHaveTextContent('応援');
  });

  it('入力すると onChange に変えた項目だけを渡す（終了日を空にすると null）', async () => {
    const { onChange } = renderFields(monthly);
    await userEvent.type(screen.getByLabelText('開始日'), '1');
    expect(onChange).toHaveBeenLastCalledWith({ startedAt: '2024-04-011' });
    await userEvent.clear(screen.getByLabelText('終了日'));
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: null });
    await userEvent.type(screen.getByLabelText('月額'), '5');
    expect(onChange).toHaveBeenLastCalledWith({ amount: 10005 });
  });

  it('月額は数字以外を受けず、空にすると NaN（確定できない値）を渡す', async () => {
    const { onChange } = renderFields(monthly);
    await userEvent.type(screen.getByLabelText('月額'), 'a');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText('月額'));
    expect(onChange).toHaveBeenLastCalledWith({ amount: NaN });
  });

  it('月額の「¥」は Input に重ねて出す（Input 自身が枠を持つ）', () => {
    renderFields(monthly);
    expect(screen.getByText('¥')).toBeInTheDocument();
  });

  it('SP（狭いコンテナ）では月額の欄を隠す（@container で切り替え）', () => {
    renderFields(monthly);
    expect(screen.getByLabelText('月額').closest('[data-field="amount"]')?.className).toContain(
      'hidden'
    );
  });

  it('プランの選択を onChange へ流す', async () => {
    const { onChange } = renderFields(monthly);
    await userEvent.click(screen.getByRole('combobox', { name: 'プラン' }));
    await userEvent.click(screen.getByRole('option', { name: /応援/ }));
    expect(onChange).toHaveBeenLastCalledWith({ plan: { source: 'master', id: 1 } });
  });

  it('プランを作る…を onCreatePlan へ流す', async () => {
    const { onCreatePlan } = renderFields(monthly);
    await userEvent.click(screen.getByRole('combobox', { name: 'プラン' }));
    await userEvent.click(screen.getByRole('button', { name: 'プランを作る…' }));
    expect(onCreatePlan).toHaveBeenCalledTimes(1);
  });
});

describe('ProposalNewFields: 単発', () => {
  it('プラン・日付・金額だけを出す（終了日は無い）', () => {
    renderFields(once);
    expect(screen.getByLabelText('日付')).toHaveValue('2024-12-24');
    expect(screen.getByLabelText('金額')).toHaveValue('3000');
    expect(screen.queryByLabelText('終了日')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('開始日')).not.toBeInTheDocument();
  });

  it('日付・金額の変更を onChange へ（日付は startedAt）', async () => {
    const { onChange } = renderFields(once);
    await userEvent.type(screen.getByLabelText('日付'), '5');
    expect(onChange).toHaveBeenLastCalledWith({ startedAt: '2024-12-245' });
    await userEvent.type(screen.getByLabelText('金額'), '1');
    expect(onChange).toHaveBeenLastCalledWith({ amount: 30001 });
  });
});

describe('ProposalNewFields: サイトのプラン', () => {
  const SITE_DRAFT: ProposalDraft = { plan: { source: 'site', id: 10 } };

  it('サイトのプランを選んだら、マスタへ登録して結ぶ注記を出す（他のプランも登録される）', () => {
    renderFields(monthly, SITE_DRAFT, false, { site: true });
    expect(
      screen.getByText(
        '確定すると、サイトのプラン「ライトプラン」をマスタに登録し、この契約に結ぶ（届いた他のプランも登録される）。'
      )
    ).toBeInTheDocument();
  });

  it('マスタのプランを選んでいるときは注記を出さない', () => {
    renderFields(monthly, { plan: { source: 'master', id: 1 } }, false, { site: true });
    expect(screen.queryByText(/マスタに登録し/)).not.toBeInTheDocument();
  });

  it('クリエイター未確定でサイトのプランを選んでいると、確定できない理由を出す', () => {
    renderFields(monthly, SITE_DRAFT, false, { site: true, hasCreator: false });
    expect(
      screen.getByText('先にマスタのクリエイターを選ぶか作ってください。')
    ).toBeInTheDocument();
    expect(screen.queryByText('プランを選ぶと確定できる。')).not.toBeInTheDocument();
  });

  it('クリエイター確定済みなら、その理由は出ない', () => {
    renderFields(monthly, SITE_DRAFT, false, { site: true });
    expect(
      screen.queryByText('先にマスタのクリエイターを選ぶか作ってください。')
    ).not.toBeInTheDocument();
  });

  it('プラン未選択なら「プランを選ぶと確定できる。」', () => {
    renderFields(monthly);
    expect(screen.getByText('プランを選ぶと確定できる。')).toBeInTheDocument();
  });
});
