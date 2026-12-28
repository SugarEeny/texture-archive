import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublisherSelect, PUBLISHER_SEARCH_LIMIT } from './PublisherSelect';

const options = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 100,
    name: `みかん${String(i).padStart(3, '0')}`,
    nameReading: null,
    aliases: [] as string[]
  }));

const candidate = { id: 1, name: 'サークルみかん', via: 'name' as const };

function setup(over: Partial<React.ComponentProps<typeof PublisherSelect>> = {}) {
  const onSelect = vi.fn();
  render(
    <PublisherSelect selected={null} candidate={null} options={[]} onSelect={onSelect} {...over} />
  );
  return { onSelect, user: userEvent.setup() };
}

describe('PublisherSelect', () => {
  it('選択中は名前を出す', () => {
    setup({ selected: { id: 1, name: 'サークルみかん' } });
    expect(screen.getByRole('combobox', { name: 'パブリッシャー' })).toHaveTextContent(
      'サークルみかん'
    );
  });

  it('別名で一致したときは「別名: <届いた名前>」を添える', () => {
    setup({ selected: { id: 1, name: 'サークルみかん' }, aliasHint: 'みかん屋' });
    expect(screen.getByRole('combobox')).toHaveTextContent('別名: みかん屋');
  });

  it('未選択は虫眼鏡とプレースホルダ、警告の枠', () => {
    setup();
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('パブリッシャーを名前で探す');
    expect(trigger.className).toContain('border-warning');
    expect(trigger.querySelector('svg')).not.toBeNull();
  });

  it('選択中は警告の枠にしない', () => {
    setup({ selected: { id: 1, name: 'a' } });
    expect(screen.getByRole('combobox').className).not.toContain('border-warning');
  });

  it('開くと候補（一致の種類のタグ付き）が検索欄より先で、押すと onSelect', async () => {
    const { onSelect, user } = setup({ candidate, options: options(3) });
    await user.click(screen.getByRole('combobox'));
    const opt = screen.getByRole('option', { name: /サークルみかん/ });
    expect(opt).toHaveTextContent('本名で一致');
    const search = screen.getByRole('textbox', { name: 'パブリッシャーを検索' });
    expect(opt.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(opt);
    expect(onSelect).toHaveBeenCalledWith({ id: 1, name: 'サークルみかん' });
  });

  it('別名の候補は「別名で一致」', async () => {
    const { user } = setup({ candidate: { ...candidate, via: 'alias' } });
    await user.click(screen.getByRole('combobox'));
    expect(screen.getByRole('option')).toHaveTextContent('別名で一致');
  });

  it('検索は名前・別名・読みに当たり、かなを区別しない', async () => {
    const { onSelect, user } = setup({
      options: [
        { id: 1, name: 'AAA', nameReading: 'みるく', aliases: [] },
        { id: 2, name: 'BBB', nameReading: null, aliases: ['ぞうさん'] },
        { id: 3, name: 'CCC', nameReading: null, aliases: [] }
      ]
    });
    await user.click(screen.getByRole('combobox'));
    const search = screen.getByRole('textbox', { name: 'パブリッシャーを検索' });
    await user.type(search, 'ミルク');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['AAA']);
    await user.clear(search);
    await user.type(search, 'ゾウサン');
    await user.click(screen.getByRole('option', { name: /BBB/ }));
    expect(onSelect).toHaveBeenCalledWith({ id: 2, name: 'BBB' });
  });

  it('検索結果は 50 件まで', async () => {
    const { user } = setup({ options: options(80) });
    await user.click(screen.getByRole('combobox'));
    await user.type(screen.getByRole('textbox', { name: 'パブリッシャーを検索' }), 'みかん');
    expect(screen.getAllByRole('option')).toHaveLength(PUBLISHER_SEARCH_LIMIT);
  });

  it('見つからなければ文言を出す', async () => {
    const { user } = setup({ options: options(2) });
    await user.click(screen.getByRole('combobox'));
    await user.type(screen.getByRole('textbox', { name: 'パブリッシャーを検索' }), 'zzz');
    expect(screen.getByText('見つかりません')).toBeInTheDocument();
  });

  it('選択肢を取れていないときはそう伝える', async () => {
    const { user } = setup({ unavailable: true });
    await user.click(screen.getByRole('combobox'));
    expect(screen.getByText('パブリッシャー一覧を読み込めませんでした')).toBeInTheDocument();
  });

  it('disabled のときは開かない', async () => {
    const { user } = setup({ disabled: true, candidate });
    await user.click(screen.getByRole('combobox'));
    expect(screen.queryByRole('option')).toBeNull();
  });
});
