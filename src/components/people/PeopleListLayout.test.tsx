import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleListLayout } from './PeopleListLayout';

describe('PeopleListLayout', () => {
  it('タイトルと children を表示する', () => {
    render(
      <PeopleListLayout title='クリエイター' searchValue='' onSearchChange={vi.fn()}>
        <div>grid</div>
      </PeopleListLayout>
    );
    expect(screen.getByText('クリエイター')).toBeInTheDocument();
    expect(screen.getByText('grid')).toBeInTheDocument();
  });

  it('検索欄の入力で onSearchChange が呼ばれる', async () => {
    const onSearchChange = vi.fn();
    render(
      <PeopleListLayout title='クリエイター' searchValue='' onSearchChange={onSearchChange}>
        <div>grid</div>
      </PeopleListLayout>
    );
    await userEvent.type(screen.getByPlaceholderText('キーワードで絞り込み'), 'ゆ');
    expect(onSearchChange).toHaveBeenCalledWith('ゆ');
  });

  it('sortControl スロットを表示する', () => {
    render(
      <PeopleListLayout
        title='クリエイター'
        searchValue=''
        onSearchChange={vi.fn()}
        sortControl={<div>並び替え</div>}
      >
        <div>grid</div>
      </PeopleListLayout>
    );
    expect(screen.getByText('並び替え')).toBeInTheDocument();
  });

  it('viewControl スロットを表示する', () => {
    render(
      <PeopleListLayout
        title='クリエイター'
        searchValue=''
        onSearchChange={vi.fn()}
        viewControl={<div>表示切替</div>}
      >
        <div>grid</div>
      </PeopleListLayout>
    );
    expect(screen.getByText('表示切替')).toBeInTheDocument();
  });

  it('viewControl はスマホ幅で非表示にするラッパー（hidden sm:block）に包まれる', () => {
    render(
      <PeopleListLayout
        title='クリエイター'
        searchValue=''
        onSearchChange={vi.fn()}
        viewControl={<div>表示切替</div>}
      >
        <div>grid</div>
      </PeopleListLayout>
    );
    const wrapper = screen.getByText('表示切替').parentElement;
    expect(wrapper).toHaveClass('hidden', 'sm:block');
  });

  it('検索語ありのときクリアボタンで onSearchChange("") が呼ばれる', async () => {
    const onSearchChange = vi.fn();
    render(
      <PeopleListLayout title='クリエイター' searchValue='ゆうき' onSearchChange={onSearchChange}>
        <div>grid</div>
      </PeopleListLayout>
    );
    await userEvent.click(screen.getByLabelText('クリア'));
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  it('filterControl スロットを描画する（viewControl と違い狭い画面でも隠さない）', () => {
    render(
      <PeopleListLayout
        title='クリエイター'
        searchValue=''
        onSearchChange={vi.fn()}
        filterControl={<div>絞り込み</div>}
      >
        <div>grid</div>
      </PeopleListLayout>
    );
    const el = screen.getByText('絞り込み');
    expect(el).toBeInTheDocument();
    expect(el.parentElement).not.toHaveClass('hidden');
  });

  it('countLabel を渡すとタイトルの横に件数を出し、渡さなければ出さない', () => {
    const { rerender } = render(
      <PeopleListLayout
        title='クリエイター'
        countLabel='38人'
        searchValue=''
        onSearchChange={vi.fn()}
      >
        <div>grid</div>
      </PeopleListLayout>
    );
    expect(screen.getByText('38人')).toBeInTheDocument();
    rerender(
      <PeopleListLayout title='クリエイター' searchValue='' onSearchChange={vi.fn()}>
        <div>grid</div>
      </PeopleListLayout>
    );
    expect(screen.queryByText('38人')).toBeNull();
  });

  it('searchPlaceholder で検索欄の文言を差し替えられる（既定は「キーワードで絞り込み」）', () => {
    render(
      <PeopleListLayout
        title='クリエイター'
        searchPlaceholder='名前で絞り込み'
        searchValue=''
        onSearchChange={vi.fn()}
      >
        <div>grid</div>
      </PeopleListLayout>
    );
    expect(screen.getByPlaceholderText('名前で絞り込み')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('キーワードで絞り込み')).toBeNull();
  });
});

describe('PeopleListLayout（パンくずが出る幅）', () => {
  function stubNarrow(matches: boolean) {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    );
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderWithCount() {
    render(
      <PeopleListLayout
        title='クリエイター'
        countLabel='38人'
        searchValue=''
        onSearchChange={vi.fn()}
        sortControl={<button type='button'>並び替え</button>}
      >
        <div />
      </PeopleListLayout>
    );
  }

  it('狭い幅ではタイトルを読み上げ用だけにし、件数を検索欄の中へ移す', () => {
    stubNarrow(true);
    renderWithCount();
    expect(screen.getByText('クリエイター')).toHaveClass('sr-only');
    const search = screen.getByText('38人').closest('[data-list-search]');
    expect(search).not.toBeNull();
    expect(search).toContainElement(screen.getByRole('textbox'));
  });

  it('広い幅ではタイトルの横に件数を出す', () => {
    stubNarrow(false);
    renderWithCount();
    expect(screen.getByText('クリエイター')).not.toHaveClass('sr-only');
    expect(screen.getByText('38人').closest('[data-list-search]')).toBeNull();
  });
});
