import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConfirmCreateDialog } from './ConfirmCreateDialog';

function renderDialog(hasFiles: boolean) {
  render(
    <ConfirmCreateDialog
      open
      onOpenChange={vi.fn()}
      title='魔女の旅'
      hasFiles={hasFiles}
      onConfirm={vi.fn()}
    />
  );
}

describe('ConfirmCreateDialog', () => {
  it('送るファイルがあれば「バックグラウンドでアップロード」の文を出す', () => {
    renderDialog(true);
    expect(screen.getByText(/「魔女の旅」を作成します。/)).toBeInTheDocument();
    expect(
      screen.getByText(/ファイルはバックグラウンドでアップロードされます。/)
    ).toBeInTheDocument();
  });

  it('送るファイルが無い（記事だけの採録など）ならその文を出さない', () => {
    renderDialog(false);
    expect(screen.getByText(/「魔女の旅」を作成します。/)).toBeInTheDocument();
    expect(screen.queryByText(/バックグラウンドでアップロード/)).not.toBeInTheDocument();
  });

  it('記事の追加 / 更新 / 削除を件数と見出しで出す。0 件の種類は出さず、本文は含まれない', () => {
    render(
      <ConfirmCreateDialog
        open
        onOpenChange={vi.fn()}
        title='t'
        hasFiles={false}
        onConfirm={vi.fn()}
        articleSummary={{
          added: ['新記事', 'もう一つ'],
          updated: [],
          removed: ['古い記事'],
          mainBody: false
        }}
      />
    );
    expect(screen.getByText('記事を追加（2 件）: 新記事、もう一つ')).toBeInTheDocument();
    expect(screen.getByText('記事を削除（1 件）: 古い記事')).toBeInTheDocument();
    expect(screen.queryByText(/記事を更新/)).toBeNull();
  });

  it('本体の本文は「記事の本文を保存」の 1 行で出し、記事の追加には数えない', () => {
    render(
      <ConfirmCreateDialog
        open
        onOpenChange={vi.fn()}
        title='t'
        hasFiles={false}
        onConfirm={vi.fn()}
        articleSummary={{ added: [], updated: [], removed: [], mainBody: true }}
      />
    );
    expect(screen.getByText('記事の本文を保存')).toBeInTheDocument();
    expect(screen.queryByText(/記事を追加/)).toBeNull();
  });

  it('記事の変更が無ければ記事の行を出さない', () => {
    render(
      <ConfirmCreateDialog
        open
        onOpenChange={vi.fn()}
        title='t'
        hasFiles={false}
        onConfirm={vi.fn()}
        articleSummary={{ added: [], updated: [], removed: [], mainBody: false }}
      />
    );
    expect(screen.queryByText(/記事を/)).toBeNull();
  });
});
