import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PageAttributeSection } from './PageAttributeSection';

const defaultProps = {
  type: null,
  onTypeChange: vi.fn(),
  doublePage: null,
  onDoublePageChange: vi.fn(),
  bookmark: '',
  onBookmarkChange: vi.fn()
};

describe('PageAttributeSection', () => {
  it('カレント値（未指定・自動・空欄）を表示する', () => {
    render(<PageAttributeSection {...defaultProps} />);
    expect(screen.getByRole('combobox', { name: 'ページ種別' })).toHaveTextContent('未指定');
    expect(screen.getByPlaceholderText('章のタイトル（目次に出ます）')).toHaveValue('');
  });

  it('種別を選ぶと onTypeChange が呼ばれる', async () => {
    const onTypeChange = vi.fn();
    const user = userEvent.setup();
    render(<PageAttributeSection {...defaultProps} onTypeChange={onTypeChange} />);
    await user.click(screen.getByRole('combobox', { name: 'ページ種別' }));
    await user.click(screen.getByRole('option', { name: '表紙' }));
    expect(onTypeChange).toHaveBeenCalledWith('FrontCover');
  });

  // 表紙の裏（表2）の白ページに「表紙」を付けてペアを崩す事故を防ぐための注記
  it('種別の下に「表紙だけがペアをずらす」注記を出す', () => {
    render(<PageAttributeSection {...defaultProps} />);
    expect(
      screen.getByText('「表紙」だけがペアをずらします。他の種別は表示に影響しません。')
    ).toBeInTheDocument();
  });

  it('種別・単独表示・章題の eyebrow 見出しを表示する', () => {
    render(<PageAttributeSection {...defaultProps} />);
    expect(screen.getByText('種別')).toBeInTheDocument();
    expect(screen.getByText('章題')).toBeInTheDocument();
    // 「単独表示」は eyebrow 見出しと選択肢ラベルの2箇所に出る（ChoiceCardGroup 自身の
    // label は渡さないため、重複はこの2箇所のみ）
    expect(screen.getAllByText('単独表示')).toHaveLength(2);
  });

  it('種別に既存値があれば選択済み表示になる', () => {
    render(<PageAttributeSection {...defaultProps} type='Story' />);
    expect(screen.getByRole('combobox', { name: 'ページ種別' })).toHaveTextContent('本編');
  });

  it('「単独表示」を選ぶと onDoublePageChange(true) が呼ばれる', async () => {
    const onDoublePageChange = vi.fn();
    const user = userEvent.setup();
    render(<PageAttributeSection {...defaultProps} onDoublePageChange={onDoublePageChange} />);
    // グループ見出しにも同名の文言があるため radiogroup 内に絞って選択肢を拾う
    const group = within(screen.getByRole('radiogroup'));
    await user.click(group.getByText('単独表示'));
    expect(onDoublePageChange).toHaveBeenCalledWith(true);
  });

  it('「見開き可」を選ぶと onDoublePageChange(false) が呼ばれる', async () => {
    const onDoublePageChange = vi.fn();
    const user = userEvent.setup();
    render(<PageAttributeSection {...defaultProps} onDoublePageChange={onDoublePageChange} />);
    const group = within(screen.getByRole('radiogroup'));
    await user.click(group.getByText('見開き可'));
    expect(onDoublePageChange).toHaveBeenCalledWith(false);
  });

  it('「自動」を選ぶと onDoublePageChange(null) が呼ばれる（既定値は true から）', async () => {
    const onDoublePageChange = vi.fn();
    const user = userEvent.setup();
    // Radix の RadioGroup は「現在選択中の項目」の再クリックでは onValueChange を発火しないため、
    // null（自動）以外を初期値にしてクリック対象と区別する
    render(
      <PageAttributeSection
        {...defaultProps}
        doublePage={true}
        onDoublePageChange={onDoublePageChange}
      />
    );
    const group = within(screen.getByRole('radiogroup'));
    await user.click(group.getByText('自動'));
    expect(onDoublePageChange).toHaveBeenCalledWith(null);
  });

  it('章題を入力すると onBookmarkChange が呼ばれる', async () => {
    const onBookmarkChange = vi.fn();
    const user = userEvent.setup();
    render(<PageAttributeSection {...defaultProps} onBookmarkChange={onBookmarkChange} />);
    await user.type(screen.getByPlaceholderText('章のタイトル（目次に出ます）'), '第1話');
    expect(onBookmarkChange).toHaveBeenCalled();
  });

  it('cbzHint があれば注記を表示する', () => {
    render(
      <PageAttributeSection
        {...defaultProps}
        cbzHint='cbz の ComicInfo にある値: 表紙（DB に保存すると上書きされます）'
      />
    );
    expect(
      screen.getByText('cbz の ComicInfo にある値: 表紙（DB に保存すると上書きされます）')
    ).toBeInTheDocument();
  });

  it('cbzHint が無ければ注記を表示しない', () => {
    render(<PageAttributeSection {...defaultProps} cbzHint={null} />);
    expect(screen.queryByText(/cbz の ComicInfo にある値/)).not.toBeInTheDocument();
  });
});
