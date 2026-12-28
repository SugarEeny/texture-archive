import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchableSelect } from './SearchableSelect';
import { resetImeGuardForTest } from '@/utils/imeGuard';

const OPTIONS = [
  { value: 'plan:1', label: 'プラン: 岡田玲奈 / アーリーアクセス' },
  { value: 'plan:2', label: 'プラン: 岡田玲奈 / スタンダード' },
  { value: 'plan:3', label: 'プラン: 佐藤太郎 / ベーシック' },
  { value: 'platform:7', label: 'プラットフォーム: Sample Unlimited' }
];

const defaultProps = {
  options: OPTIONS,
  value: '',
  onChange: vi.fn(),
  placeholder: '契約対象を選択'
};

beforeEach(() => {
  resetImeGuardForTest();
});

async function renderAndOpen(props: Partial<typeof defaultProps> = {}) {
  await act(async () => {
    render(<SearchableSelect {...defaultProps} {...props} />);
  });
  await userEvent.click(screen.getByRole('combobox'));
  return screen.getByRole('searchbox');
}

describe('SearchableSelect (トリガー)', () => {
  it('未選択ならプレースホルダを出す', async () => {
    await act(async () => {
      render(<SearchableSelect {...defaultProps} />);
    });
    expect(screen.getByRole('combobox')).toHaveTextContent('契約対象を選択');
  });

  it('選択中はそのラベルを出す', async () => {
    await act(async () => {
      render(<SearchableSelect {...defaultProps} value='plan:3' />);
    });
    expect(screen.getByRole('combobox')).toHaveTextContent('プラン: 佐藤太郎 / ベーシック');
  });

  it('開くと検索入力にフォーカスが当たる', async () => {
    const input = await renderAndOpen();
    expect(input).toHaveFocus();
  });
});

describe('SearchableSelect (絞り込み)', () => {
  it('打つと候補が絞り込まれる', async () => {
    const input = await renderAndOpen();
    await userEvent.type(input, 'アーリー');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveTextContent('アーリーアクセス');
  });

  it('ひらがなの入力でカタカナのラベルに当たる', async () => {
    const input = await renderAndOpen();
    await userEvent.type(input, 'あーりー');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveTextContent('アーリーアクセス');
  });

  it('大文字小文字を無視して絞り込む', async () => {
    const input = await renderAndOpen();
    await userEvent.type(input, 'sample');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveTextContent('Sample Unlimited');
  });

  // 要望そのもの: ラベルに作者名が入っているので「クリエイターで絞る」が1フィールドで済む
  it('作者名の一部でそのクリエイターのプランだけに絞れる', async () => {
    const input = await renderAndOpen();
    await userEvent.type(input, '岡田');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('岡田玲奈 / アーリーアクセス');
    expect(options[1]).toHaveTextContent('岡田玲奈 / スタンダード');
  });

  it('該当が無ければその旨を出す', async () => {
    const input = await renderAndOpen();
    await userEvent.type(input, '存在しない名前');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('該当する候補がありません')).toBeInTheDocument();
  });
});

/** IME の合成イベントは document で拾われるので、そこへ流す（imeGuard.ts と同じ作り） */
function fireComposition(type: 'compositionstart' | 'compositionend') {
  document.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
}

describe('SearchableSelect (キーボード操作)', () => {
  it('↑↓ で移動して Enter で確定する', async () => {
    const onChange = vi.fn();
    const input = await renderAndOpen({ onChange });

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('plan:2');
  });

  it('現在の候補を aria-activedescendant で指す', async () => {
    const input = await renderAndOpen();
    const first = screen.getAllByRole('option')[0];
    expect(input).toHaveAttribute('aria-activedescendant', first.id);

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[1].id);
  });

  it('先頭より上へは動かない', async () => {
    const onChange = vi.fn();
    const input = await renderAndOpen({ onChange });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('plan:1');
  });

  it('末尾より下へは動かない', async () => {
    const onChange = vi.fn();
    const input = await renderAndOpen({ onChange });
    for (let i = 0; i < 10; i++) fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('platform:7');
  });

  it('クリックで確定する', async () => {
    const onChange = vi.fn();
    await renderAndOpen({ onChange });
    await userEvent.click(screen.getByRole('option', { name: 'プラン: 佐藤太郎 / ベーシック' }));
    expect(onChange).toHaveBeenCalledWith('plan:3');
  });

  // Safari は compositionend → keydown(isComposing=false, keyCode=13) の順で配るので、
  // nativeEvent.isComposing だけを見ると変換確定の Enter で候補を確定してしまう
  it('IME 変換確定の Enter では確定しない（Safari の compositionend → keydown 順）', async () => {
    const onChange = vi.fn();
    const input = await renderAndOpen({ onChange });

    fireComposition('compositionstart');
    fireComposition('compositionend');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('変換中の Enter でも確定しない', async () => {
    const onChange = vi.fn();
    const input = await renderAndOpen({ onChange });

    fireComposition('compositionstart');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('変換と無関係な Enter は確定する', async () => {
    const onChange = vi.fn();
    const input = await renderAndOpen({ onChange });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('plan:1');
  });

  it('Esc で閉じる', async () => {
    const input = await renderAndOpen();
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('開き直すと前回の絞り込みが残らない', async () => {
    const input = await renderAndOpen();
    await userEvent.type(input, '岡田');
    expect(screen.getAllByRole('option')).toHaveLength(2);

    fireEvent.keyDown(input, { key: 'Escape' });
    await userEvent.click(screen.getByRole('combobox'));

    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);
  });
});

describe('SearchableSelect (表示件数の上限)', () => {
  // プランは年月が経てば 100 件を超える。無言で切ると「全部見えている」と読まれる
  const MANY = Array.from({ length: 60 }, (_, i) => ({
    value: `plan:${i}`,
    label: `プラン: 作者${i} / ベーシック`
  }));

  it('上限を超えたら先頭50件だけ出し、残り件数を明示する', async () => {
    await renderAndOpen({ options: MANY });
    expect(screen.getAllByRole('option')).toHaveLength(50);
    expect(screen.getByText('他 10 件。絞り込んでください')).toBeInTheDocument();
  });

  it('上限以下なら残り件数を出さない', async () => {
    await renderAndOpen();
    expect(screen.queryByText(/他 \d+ 件/)).not.toBeInTheDocument();
  });

  it('絞り込んで上限以下になれば残り件数の表示が消える', async () => {
    const input = await renderAndOpen({ options: MANY });
    await userEvent.type(input, '作者1 /');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.queryByText(/他 \d+ 件/)).not.toBeInTheDocument();
  });
});
