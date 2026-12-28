import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { KindSitePlatform } from '../../utils/contentKindChange';
import { KindSiteField } from './KindSiteField';

type Props = ComponentProps<typeof KindSiteField>;

const platforms: KindSitePlatform[] = [
  { id: 1, name: 'ストアA', type: 'purchase' },
  { id: 2, name: 'サブスクA', type: 'subscription' },
  { id: 3, name: 'SNS A', type: 'social_media' }
];

function setup(over: Partial<Props> = {}) {
  const onChange = vi.fn();
  const props: Props = {
    to: 'subscription',
    status: 'reselect',
    currentName: 'ストアA',
    platforms,
    platformId: undefined,
    onChange,
    noSitesNote: null,
    error: null,
    ...over
  };
  render(<KindSiteField {...props} />);
  return { onChange };
}

const openSelect = () =>
  fireEvent.pointerDown(screen.getByRole('combobox', { name: 'サイト' }), {
    button: 0,
    ctrlKey: false,
    pointerType: 'mouse'
  });

describe('KindSiteField', () => {
  it('そのまま使えるときは「そのまま使えます」と今のサイト名を出し、選び直しも選べる', async () => {
    const { onChange } = setup({ status: 'keep', currentName: 'サブスクA' });
    expect(screen.getByText('サブスクA')).toBeInTheDocument();
    expect(screen.getByText('そのまま使えます')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '別のサイトにする' }));
    openSelect();
    fireEvent.click(await screen.findByRole('option', { name: 'サブスクA' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('選び直しが要るときは必須と理由を出し、移る先の種別のサイトだけを並べる', async () => {
    const { onChange } = setup();
    expect(screen.getByText('必須')).toBeInTheDocument();
    expect(
      screen.getByText('今のサイト「ストアA」はサブスクではないので、選び直します。')
    ).toBeInTheDocument();
    openSelect();
    expect(screen.queryByRole('option', { name: 'ストアA' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'SNS A' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('option', { name: 'サブスクA' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('購入へ移るときは全種別のサイトを選べる', async () => {
    setup({ to: 'purchase', status: 'unset', currentName: '' });
    openSelect();
    expect(await screen.findByRole('option', { name: 'SNS A' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'ストアA' })).toBeInTheDocument();
  });

  it('未設定なら任意で、解除で今のまま（undefined）へ戻せる', async () => {
    const { onChange } = setup({ status: 'unset', currentName: '', platformId: 2 });
    expect(screen.getByText('任意')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'サイトの選択を解除' }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it('種別のサイトが無いときは注記を出して選べない', () => {
    setup({ status: 'noSites', noSitesNote: 'サブスクのサイトがありません' });
    expect(screen.getByText('サブスクのサイトがありません')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'サイト' })).toBeDisabled();
  });

  it('サイトのエラーだけを欄の下に出す', () => {
    setup({ error: 'サイトを選んでください' });
    expect(screen.getByText('サイトを選んでください')).toBeInTheDocument();
  });

  it('作者のエラーは出さない', () => {
    setup({ error: '作者を入れてください' });
    expect(screen.queryByText('作者を入れてください')).not.toBeInTheDocument();
  });
});
