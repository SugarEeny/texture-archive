import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiKeyCreateDialog } from './ApiKeyCreateDialog';

const ALL = [
  'contents:read',
  'files:read',
  'media:read',
  'contents:write',
  'master:read',
  'master:write',
  'upload:write',
  'admin'
];

function setup(grantableScopes: string[] = ALL) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(
    <ApiKeyCreateDialog
      open
      onOpenChange={vi.fn()}
      grantableScopes={grantableScopes}
      onSubmit={onSubmit}
    />
  );
  return { onSubmit, user: userEvent.setup() };
}

describe('ApiKeyCreateDialog', () => {
  it('付与できないスコープは選択肢に出さない', async () => {
    // サーバーの grantableScopes をそのまま使う（role の対応表をフロントに複製しない）
    setup(['contents:read', 'files:read']);
    expect(screen.getByRole('checkbox', { name: '作品情報の取得' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '管理操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '作品の編集' })).not.toBeInTheDocument();
  });

  it('発行とキャンセルは、スクロールする本文の外に置く', () => {
    setup();
    const body = screen.getByTestId('modal-scroll-body');
    for (const name of ['発行する', 'キャンセル'])
      expect(body).not.toContainElement(screen.getByRole('button', { name }));
  });

  it('名前とスコープが揃うまで発行できない', async () => {
    const { user } = setup();
    const submit = screen.getByRole('button', { name: '発行する' });
    expect(submit).toBeDisabled();

    await user.type(screen.getByLabelText('名前'), 'テスト');
    expect(submit).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: '作品情報の取得' }));
    expect(submit).toBeEnabled();
  });

  it('プリセットでスコープを一括選択できる', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'フォトフレーム' }));

    expect(screen.getByRole('checkbox', { name: '作品情報の取得' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '作品リソースの取得' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'サムネイルの取得' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '作品の編集' })).not.toBeChecked();
  });

  it('プリセットに付与できないスコープが混ざっていても落として適用する', async () => {
    // user が「取り込み」を選んでも、行使できない編集系は付かない
    const { user } = setup(['contents:read', 'master:read']);
    await user.click(screen.getByRole('button', { name: '取り込み（Chrome 拡張など）' }));

    expect(screen.getByRole('checkbox', { name: '作品情報の取得' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'マスタの取得' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: '作品の編集' })).not.toBeInTheDocument();
  });

  it('選んだ内容を onSubmit に渡す', async () => {
    const { user, onSubmit } = setup();
    await user.type(screen.getByLabelText('名前'), '  フレーム  ');
    await user.click(screen.getByRole('button', { name: 'フォトフレーム' }));
    await user.click(screen.getByRole('button', { name: '30日' }));
    await user.click(screen.getByRole('button', { name: '発行する' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'フレーム',
      scopes: ['contents:read', 'files:read', 'media:read'],
      expiresInDays: 30
    });
  });

  it('既定は無期限', async () => {
    const { user, onSubmit } = setup();
    await user.type(screen.getByLabelText('名前'), 'k');
    await user.click(screen.getByRole('checkbox', { name: '作品情報の取得' }));
    await user.click(screen.getByRole('button', { name: '発行する' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'k',
      scopes: ['contents:read'],
      expiresInDays: undefined
    });
  });

  it('発行に失敗したらエラーを出す', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('付与できないスコープです: admin'));
    render(
      <ApiKeyCreateDialog open onOpenChange={vi.fn()} grantableScopes={ALL} onSubmit={onSubmit} />
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('名前'), 'k');
    await user.click(screen.getByRole('checkbox', { name: '管理操作' }));
    await user.click(screen.getByRole('button', { name: '発行する' }));

    expect(await screen.findByText('付与できないスコープです: admin')).toBeInTheDocument();
  });
});
