import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterTableLayout } from './MasterTableLayout';

describe('MasterTableLayout', () => {
  it('追加ボタンがレンダリングされ、クリックで onAdd が呼ばれる', async () => {
    const onAdd = vi.fn();
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()} onAdd={onAdd}>
        <div>テーブル内容</div>
      </MasterTableLayout>
    );
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('onAdd を渡さないと追加ボタンが表示されない', () => {
    // 追加操作を持たないマスタ画面（タグ棚卸し）がヘッダーを流用するため
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    expect(screen.queryByRole('button', { name: '追加' })).not.toBeInTheDocument();
  });

  it('addLabel を指定するとボタンラベルが変わる', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        addLabel='新規登録'
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByRole('button', { name: '新規登録' })).toBeInTheDocument();
  });

  it('検索入力が onChange を呼ぶ', async () => {
    const onSearchChange = vi.fn();
    render(
      <MasterTableLayout searchValue='' onSearchChange={onSearchChange} onAdd={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    const input = screen.getByPlaceholderText('キーワードで絞り込み');
    await userEvent.type(input, 'a');
    expect(onSearchChange).toHaveBeenCalled();
  });

  it('searchValue がある場合クリアボタンが表示され、クリックで onSearchChange("") が呼ばれる', async () => {
    const onSearchChange = vi.fn();
    render(
      <MasterTableLayout searchValue='DL' onSearchChange={onSearchChange} onAdd={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    await userEvent.click(screen.getByRole('button', { name: 'クリア' }));
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  it('searchValue が空のときクリアボタンが表示されない', () => {
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()} onAdd={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    expect(screen.queryByRole('button', { name: 'クリア' })).not.toBeInTheDocument();
  });

  it('children がレンダリングされる', () => {
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()} onAdd={vi.fn()}>
        <div data-testid='table-content'>テーブル</div>
      </MasterTableLayout>
    );
    expect(screen.getByTestId('table-content')).toBeInTheDocument();
  });

  it('title を渡すとヘッダー左側に表示される', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        title='クリエイター情報'
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByText('クリエイター情報')).toBeInTheDocument();
  });

  it('title を渡さない場合はタイトルが表示されない', () => {
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()} onAdd={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    // title が指定されていない場合、検索入力と追加ボタンのみ表示
    expect(screen.getByPlaceholderText('キーワードで絞り込み')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '追加' })).toBeInTheDocument();
  });

  it('sortControl を渡すとレンダリングされる', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        sortControl={<div data-testid='sort-ctrl'>ソート</div>}
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByTestId('sort-ctrl')).toBeInTheDocument();
  });

  it('onFilter を渡すとフィルターボタンが表示される', () => {
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()} onAdd={vi.fn()} onFilter={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByRole('button', { name: '絞り込み' })).toBeInTheDocument();
  });

  it('activeFilterLabel がある場合フィルターボタンにラベルが表示される', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        onFilter={vi.fn()}
        activeFilterLabel='ジャンル'
        onFilterClear={vi.fn()}
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByText('ジャンル')).toBeInTheDocument();
  });

  it('activeFilterLabel があるとき × ボタンで onFilterClear が呼ばれる', async () => {
    const onFilterClear = vi.fn();
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        onFilter={vi.fn()}
        activeFilterLabel='ジャンル'
        onFilterClear={onFilterClear}
      >
        <div />
      </MasterTableLayout>
    );
    await userEvent.click(screen.getByRole('button', { name: 'フィルター解除' }));
    expect(onFilterClear).toHaveBeenCalledOnce();
  });

  it('actions スロットを絞り込みと追加の間に描く', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        actions={<button type='button'>CSV</button>}
      >
        <div />
      </MasterTableLayout>
    );
    const buttons = screen.getAllByRole('button').map((b) => b.textContent);
    expect(buttons).toContain('CSV');
    expect(buttons.indexOf('CSV')).toBeLessThan(buttons.indexOf('追加'));
  });

  it('actions を渡さなければ何も足さない', () => {
    render(
      <MasterTableLayout searchValue='' onSearchChange={vi.fn()} onAdd={vi.fn()}>
        <div />
      </MasterTableLayout>
    );
    expect(screen.queryByRole('button', { name: 'CSV' })).not.toBeInTheDocument();
  });

  it('count を渡すと絞っていない場合は "348件" と表示する', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        title='クリエイター情報'
        count={{ shown: 348, total: 348 }}
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByText('348件')).toBeInTheDocument();
  });

  it('count を渡すと絞っている場合は "12 / 348件" と表示する', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        title='クリエイター情報'
        count={{ shown: 12, total: 348 }}
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByText('12 / 348件')).toBeInTheDocument();
  });

  it('title が無くても count だけ表示できる', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        count={{ shown: 3, total: 3 }}
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByText('3件')).toBeInTheDocument();
  });

  it('count を渡さなければ件数は表示されない', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        title='クリエイター情報'
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.queryByText(/件$/)).not.toBeInTheDocument();
  });

  it('filterControl を渡すとレンダリングされる', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        filterControl={<div data-testid='filter-ctrl'>絞込み</div>}
      >
        <div />
      </MasterTableLayout>
    );
    expect(screen.getByTestId('filter-ctrl')).toBeInTheDocument();
  });

  it('filterControl を sortControl の後・actions の前に描く', () => {
    render(
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        sortControl={<button type='button'>ソート</button>}
        filterControl={<button type='button'>絞り込みボタン</button>}
        actions={<button type='button'>CSV</button>}
      >
        <div />
      </MasterTableLayout>
    );
    const buttons = screen.getAllByRole('button').map((b) => b.textContent);
    expect(buttons.indexOf('ソート')).toBeLessThan(buttons.indexOf('絞り込みボタン'));
    expect(buttons.indexOf('絞り込みボタン')).toBeLessThan(buttons.indexOf('CSV'));
  });
});

describe('MasterTableLayout（パンくずが出る幅）', () => {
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
      <MasterTableLayout
        searchValue=''
        onSearchChange={vi.fn()}
        onAdd={vi.fn()}
        title='タグ情報'
        count={{ shown: 348, total: 348 }}
      >
        <div />
      </MasterTableLayout>
    );
  }

  it('狭い幅ではタイトルを読み上げ用だけにし、件数を検索欄の中へ移す', () => {
    stubNarrow(true);
    renderWithCount();
    expect(screen.getByText('タグ情報')).toHaveClass('sr-only');
    const search = screen.getByText('348件').closest('[data-list-search]');
    expect(search).not.toBeNull();
    expect(search).toContainElement(screen.getByRole('textbox'));
  });

  it('狭い幅で検索欄の無い画面では、件数を操作の行に出す', () => {
    stubNarrow(true);
    render(
      <MasterTableLayout onAdd={vi.fn()} title='タグ情報' count={{ shown: 5, total: 5 }}>
        <div />
      </MasterTableLayout>
    );
    const actions = screen.getByText('5件').closest('[data-list-actions]');
    expect(actions).toContainElement(screen.getByRole('button', { name: '追加' }));
  });

  it('広い幅ではタイトルの横に件数を出す', () => {
    stubNarrow(false);
    renderWithCount();
    expect(screen.getByText('タグ情報')).not.toHaveClass('sr-only');
    expect(screen.getByText('348件').closest('[data-list-search]')).toBeNull();
  });
});
