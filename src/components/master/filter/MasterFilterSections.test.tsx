import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterFilterSections } from './MasterFilterSections';
import type { MasterFilterDef, MasterFilterValues } from '@/utils/masterFilter/types';

/** テスト用の最小フィクスチャ型。判定ロジックには使わないので item 側は空でよい */
interface Item {
  id: string;
}

const rolesDef: MasterFilterDef<Item> = {
  kind: 'multi',
  key: 'roles',
  label: '役割',
  options: [
    { id: 'illustrator', label: 'イラスト' },
    { id: 'writer', label: '作家' }
  ],
  resolveLabel: (id) => (id === 'illustrator' ? 'イラスト' : id === 'writer' ? '作家' : null),
  valuesOf: () => []
};

const aliasDef: MasterFilterDef<Item> = {
  kind: 'presence',
  key: 'alias',
  label: '別名',
  has: () => false
};

const cycleDef: MasterFilterDef<Item> = {
  kind: 'choice',
  key: 'cycle',
  label: '周期',
  options: [
    { id: 'monthly', label: '月額' },
    { id: 'yearly', label: '年額' }
  ],
  valueOf: () => null
};

const amountDef: MasterFilterDef<Item> = {
  kind: 'range',
  key: 'amount',
  label: '金額',
  unit: '円',
  valueOf: () => null
};

const onlyUsedDef: MasterFilterDef<Item> = {
  kind: 'only',
  key: 'onlyUsed',
  label: '未使用のみ',
  test: () => true
};

const defs: readonly MasterFilterDef<Item>[] = [
  rolesDef,
  aliasDef,
  cycleDef,
  amountDef,
  onlyUsedDef
];

function renderSections(values: MasterFilterValues = {}) {
  const setValue = vi.fn();
  const toggleMulti = vi.fn();
  render(
    <MasterFilterSections
      defs={defs}
      values={values}
      setValue={setValue}
      toggleMulti={toggleMulti}
    />
  );
  return { setValue, toggleMulti };
}

describe('MasterFilterSections', () => {
  it('defs の順にセクションを描画する（kind ごとに1つ以上の要素が見える）', () => {
    renderSections();
    // multi: 見出しとピル
    expect(screen.getByText('役割')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'イラスト' })).toBeInTheDocument();
    // presence: ラベルとセグメント
    expect(screen.getByRole('radiogroup', { name: '別名' })).toBeInTheDocument();
    // choice: ラベルとセグメント（options 由来の項目を含む）
    expect(screen.getByRole('radiogroup', { name: '周期' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '月額' })).toBeInTheDocument();
    // range: 見出しと下限・上限入力
    expect(screen.getByLabelText('金額の下限')).toBeInTheDocument();
    expect(screen.getByLabelText('金額の上限')).toBeInTheDocument();
    // only: ラベルとスイッチ
    expect(screen.getByRole('switch', { name: '未使用のみ' })).toBeInTheDocument();
  });

  it('multi のピルを押すと toggleMulti(key, id) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { toggleMulti } = renderSections();
    await user.click(screen.getByRole('button', { name: 'イラスト' }));
    expect(toggleMulti).toHaveBeenCalledWith('roles', 'illustrator', 'include');
  });

  it('候補から消えた除外中の id も、外せるようピルに残す', () => {
    renderSections({ roles: { kind: 'multi', ids: [], excludeIds: ['ghost'] } });
    expect(screen.getByRole('button', { name: /ghost.*除外/ })).toBeInTheDocument();
  });

  it('allowMatchAll の multi だけ OR / AND を出し、切り替えても選んだ候補は保つ', async () => {
    const user = userEvent.setup();
    const setValue = vi.fn();
    const value = { kind: 'multi', ids: ['writer'], excludeIds: ['illustrator'] } as const;
    const props = { values: { roles: value }, setValue, toggleMulti: vi.fn() };
    const { rerender } = render(<MasterFilterSections defs={[rolesDef]} {...props} />);
    expect(screen.queryByRole('radio', { name: 'AND' })).not.toBeInTheDocument();
    rerender(<MasterFilterSections defs={[{ ...rolesDef, allowMatchAll: true }]} {...props} />);
    await user.click(screen.getByRole('radio', { name: 'AND' }));
    expect(setValue).toHaveBeenCalledWith('roles', { ...value, match: 'and' });
  });

  it('presence のセグメントで "あり" を選ぶと setValue(key, {kind:"presence",value:"yes"}) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { setValue } = renderSections();
    await user.click(screen.getByRole('radio', { name: 'あり' }));
    expect(setValue).toHaveBeenCalledWith('alias', { kind: 'presence', value: 'yes' });
  });

  it('presence のセグメントで "すべて" を選ぶと setValue(key, null) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { setValue } = renderSections({ alias: { kind: 'presence', value: 'yes' } });
    const group = screen.getByRole('radiogroup', { name: '別名' });
    await user.click(within(group).getByRole('radio', { name: 'すべて' }));
    expect(setValue).toHaveBeenCalledWith('alias', null);
  });

  it('choice のセグメントで選ぶと setValue(key, {kind:"choice",value}) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { setValue } = renderSections();
    await user.click(screen.getByRole('radio', { name: '月額' }));
    expect(setValue).toHaveBeenCalledWith('cycle', { kind: 'choice', value: 'monthly' });
  });

  it('range の下限を入力すると setValue(key, {kind:"range",min,max}) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { setValue } = renderSections();
    await user.type(screen.getByLabelText('金額の下限'), '5');
    expect(setValue).toHaveBeenCalledWith('amount', { kind: 'range', min: 5, max: null });
  });

  it('only のスイッチを ON にすると setValue(key, {kind:"only"}) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { setValue } = renderSections();
    await user.click(screen.getByRole('switch', { name: '未使用のみ' }));
    expect(setValue).toHaveBeenCalledWith('onlyUsed', { kind: 'only' });
  });

  it('only のスイッチを OFF にすると setValue(key, null) が呼ばれる', async () => {
    const user = userEvent.setup();
    const { setValue } = renderSections({ onlyUsed: { kind: 'only' } });
    await user.click(screen.getByRole('switch', { name: '未使用のみ' }));
    expect(setValue).toHaveBeenCalledWith('onlyUsed', null);
  });
});
