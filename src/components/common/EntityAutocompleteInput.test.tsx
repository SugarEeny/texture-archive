import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntitySuggestionItem } from '@/services/api/types';
import { EntityAutocompleteInput } from './EntityAutocompleteInput';

function makePerson(
  id: number,
  name: string,
  counts: Record<string, number>,
  iconPath: string | null = null
): EntitySuggestionItem {
  const totalCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return {
    id,
    name,
    distinguishingText: null,
    iconPath,
    imageUrl: null,
    totalCount,
    countsByContentType: counts,
    aliases: []
  };
}

const PEOPLE: EntitySuggestionItem[] = [
  makePerson(1, 'あかり', { manga: 5, novel: 1 }, 'creators/1.png'),
  makePerson(2, 'あおい', { manga: 1, novel: 9 }),
  makePerson(3, 'あさひ', {})
];

const PLACEHOLDER = '作者名を入力';

type Props = ComponentProps<typeof EntityAutocompleteInput>;

function renderInput(overrides: Partial<Props> = {}) {
  const props: Props = {
    kind: 'creator',
    value: '',
    onChange: vi.fn(),
    onSelectEntity: vi.fn(),
    entities: PEOPLE,
    contentTypeId: 'manga',
    placeholder: PLACEHOLDER,
    ...overrides
  };
  render(<EntityAutocompleteInput {...props} />);
  return props;
}

/** 候補行のテキスト。アバターの頭文字・件数バッジも含むので部分一致で照合する */
function optionTexts(): string[] {
  return screen.getAllByRole('option').map((o) => o.textContent ?? '');
}

describe('EntityAutocompleteInput', () => {
  it('作品形式の実績順に候補が並ぶ', async () => {
    const user = userEvent.setup();
    renderInput({ contentTypeId: 'manga' });

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));

    const texts = optionTexts();
    expect(texts).toHaveLength(3);
    expect(texts[0]).toContain('あかり');
    expect(texts[1]).toContain('あおい');
    expect(texts[2]).toContain('あさひ');
  });

  it('作品形式を変えると並びが変わる', async () => {
    const user = userEvent.setup();
    renderInput({ contentTypeId: 'novel' });

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));

    const texts = optionTexts();
    expect(texts[0]).toContain('あおい');
    expect(texts[1]).toContain('あかり');
  });

  it('アバターと件数バッジが出る', async () => {
    const user = userEvent.setup();
    renderInput();

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));

    expect(screen.getByRole('img', { name: 'あかり' })).toBeInTheDocument();
    expect(screen.getByText('5件')).toBeInTheDocument();
    // 実績0の候補にバッジは出ない
    expect(screen.queryByText('0件')).not.toBeInTheDocument();
  });

  it('実績なしの区切り見出しが出る', async () => {
    const user = userEvent.setup();
    renderInput({ boundaryLabel: '漫画での実績なし' });

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));

    expect(screen.getByText('漫画での実績なし')).toBeInTheDocument();
  });

  it('候補を選ぶと onSelectEntity に人物が渡る', async () => {
    const user = userEvent.setup();
    const { onSelectEntity } = renderInput();

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));
    await user.click(screen.getAllByRole('option')[1]);

    expect(onSelectEntity).toHaveBeenCalledWith(PEOPLE[1]);
  });

  it('ArrowDown → Enter で先頭の候補を選べる', async () => {
    const user = userEvent.setup();
    const { onSelectEntity } = renderInput();

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onSelectEntity).toHaveBeenCalledWith(PEOPLE[0]);
  });

  it('Escape で候補が閉じる', async () => {
    const user = userEvent.setup();
    renderInput();

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('手入力すると onChange が呼ばれる（呼び出し側が id を捨てる契機）', async () => {
    const user = userEvent.setup();
    const { onChange, onSelectEntity } = renderInput();

    await user.type(screen.getByPlaceholderText(PLACEHOLDER), 'あ');

    expect(onChange).toHaveBeenCalledWith('あ');
    expect(onSelectEntity).not.toHaveBeenCalled();
  });

  it('maxItems で切るのは絞り込みの後', async () => {
    const user = userEvent.setup();
    renderInput({ value: 'あお', maxItems: 1 });

    await user.click(screen.getByPlaceholderText(PLACEHOLDER));

    const texts = optionTexts();
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('あおい');
  });

  it('onKeyDown は候補が消費しなかったキーだけに届く', async () => {
    const user = userEvent.setup();
    const onKeyDown = vi.fn();
    renderInput({ onKeyDown });

    const input = screen.getByPlaceholderText(PLACEHOLDER);
    await user.click(input);
    await user.keyboard('{ArrowDown}');
    expect(onKeyDown).not.toHaveBeenCalled();

    await user.keyboard('a');
    expect(onKeyDown).toHaveBeenCalled();
  });
});
