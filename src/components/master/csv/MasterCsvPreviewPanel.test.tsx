import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MasterCsvPreviewPanel } from './MasterCsvPreviewPanel';
import type { MasterCsvPlanDto } from '@/types/masterCsv';

function planOf(over: Partial<MasterCsvPlanDto> = {}): MasterCsvPlanDto {
  return {
    summary: { created: 1, updated: 2, unchanged: 30, untouched: 4 },
    diffs: [
      {
        line: 2,
        id: 1,
        label: 'SF',
        fields: [
          { column: 'title', before: 'SF', after: 'サイエンス' },
          { column: 'aliases', before: '', after: 'えすえふ' }
        ]
      }
    ],
    diffTruncated: 0,
    changedColumnCounts: { title: 1, aliases: 1 },
    errors: [],
    warnings: [],
    skipped: [],
    ignoredColumns: [],
    baseline: 'base',
    backupFile: null,
    ...over
  };
}

describe('MasterCsvPreviewPanel', () => {
  it('4つの件数を出し、CSV に無い行が変更されないことを明示する', () => {
    render(<MasterCsvPreviewPanel plan={planOf()} />);
    expect(screen.getByText('新規').parentElement).toHaveTextContent('新規 1');
    expect(screen.getByText('更新').parentElement).toHaveTextContent('更新 2');
    expect(screen.getByText('変更なし 30')).toBeInTheDocument();
    expect(screen.getByText('CSV に無い既存 4 件は変更しません')).toBeInTheDocument();
  });

  it('変更を旧→新で並べる', () => {
    render(<MasterCsvPreviewPanel plan={planOf()} />);
    const table = screen.getByRole('table');
    // SF は「対象」列と title の旧値の 2 か所に出る
    expect(within(table).getAllByText('SF')).toHaveLength(2);
    expect(within(table).getByText('サイエンス')).toBeInTheDocument();
    // 空欄からの変更は「（空）」と見せる（何も書かれていないと消えたのか分からない）
    expect(within(table).getByText('（空）')).toBeInTheDocument();
  });

  it('新規行は対象名の代わりに（新規）と出す', () => {
    const plan = planOf({
      diffs: [
        {
          line: 3,
          id: null,
          label: '新タグ',
          fields: [{ column: 'title', before: '', after: '新タグ' }]
        }
      ]
    });
    render(<MasterCsvPreviewPanel plan={plan} />);
    expect(screen.getByText('（新規）')).toBeInTheDocument();
  });

  it('ID で他のタグを指す列は、名前と ID を並べて出す', () => {
    const plan = planOf({
      diffs: [
        {
          line: 5,
          id: 40,
          label: '制服',
          fields: [
            {
              column: 'parent_ids',
              before: '12',
              after: '12|34',
              refs: {
                before: [{ id: 12, name: '衣装' }],
                after: [
                  { id: 12, name: '衣装' },
                  { id: 34, name: '学校' }
                ]
              }
            },
            {
              column: 'primary_parent_id',
              before: '',
              after: '12',
              refs: { before: [], after: [{ id: 12, name: '衣装' }] }
            }
          ]
        }
      ]
    });
    render(<MasterCsvPreviewPanel plan={plan} />);
    const [, parents, primary] = screen.getAllByRole('row');
    expect(parents).toHaveTextContent('衣装 (ID 12)→衣装 (ID 12)、学校 (ID 34)');
    expect(primary).toHaveTextContent('（空）→衣装 (ID 12)');
  });

  it('対象の列にも ID を添える（同名のタグを見分けるため）', () => {
    render(<MasterCsvPreviewPanel plan={planOf()} />);
    expect(screen.getByText('(ID 1)').closest('td')).toHaveTextContent('SF (ID 1)');
  });

  it('飛ばす行の件数と、登録済みの相手を出す', () => {
    const plan = planOf({
      skipped: [
        { line: 5, label: '制服', reason: 'same', existing: { id: 40, name: '制服' } },
        { line: 8, label: 'みずぎ', reason: 'alias', existing: { id: 12, name: '水着' } }
      ]
    });
    render(<MasterCsvPreviewPanel plan={plan} />);
    expect(screen.getByText('スキップ').parentElement).toHaveTextContent('スキップ 2');
    const items = within(screen.getByRole('list', { name: 'スキップする行' })).getAllByRole(
      'listitem'
    );
    expect(items[0]).toHaveTextContent('5行目制服 → 登録済みの 制服 (ID 40)');
    expect(items[1]).toHaveTextContent('8行目みずぎ → 水着 (ID 12) の別名として登録済み');
  });

  it('飛ばす行が無ければスキップの欄を出さない', () => {
    render(<MasterCsvPreviewPanel plan={planOf()} />);
    expect(screen.queryByText(/スキップ/)).not.toBeInTheDocument();
  });

  it('差分が無いときは表の代わりにその旨を出す', () => {
    render(<MasterCsvPreviewPanel plan={planOf({ diffs: [], changedColumnCounts: {} })} />);
    expect(screen.getByText('変更はありません。')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('エラーを全件出す（all-or-nothing なので先頭数件では足りない）', () => {
    const errors = Array.from({ length: 12 }, (_, i) => ({
      line: i + 2,
      column: 'id',
      message: `id ${i} のタグは存在しません`
    }));
    render(<MasterCsvPreviewPanel plan={planOf({ errors })} />);
    expect(screen.getByText('エラー 12件')).toBeInTheDocument();
    expect(screen.getByText('id 11 のタグは存在しません')).toBeInTheDocument();
  });

  it('行に帰せない指摘は「ファイル全体」と出す', () => {
    // 無理に行番号を付けると嘘になる
    const warnings = [{ line: null, column: null, message: '同じ名前のタグが複数あります' }];
    render(<MasterCsvPreviewPanel plan={planOf({ warnings })} />);
    expect(screen.getByText('ファイル全体')).toBeInTheDocument();
    expect(screen.getByText('注意 1件')).toBeInTheDocument();
  });

  it('列ごとの変更件数を出す', () => {
    render(<MasterCsvPreviewPanel plan={planOf()} />);
    expect(screen.getByText(/title 1件/)).toBeInTheDocument();
  });

  it('1列が大きく変わったら確かめるよう促す', () => {
    // 文字化けや書式の変換は差分を全部読まないと気づけないので、比率で気づかせる
    const plan = planOf({
      summary: { created: 0, updated: 100, unchanged: 0, untouched: 0 },
      changedColumnCounts: { title: 100 }
    });
    render(<MasterCsvPreviewPanel plan={plan} />);
    expect(screen.getByText(/文字化けや書式の変換が/)).toBeInTheDocument();
  });

  it('変更が一部の行だけなら促さない', () => {
    const plan = planOf({
      summary: { created: 0, updated: 100, unchanged: 0, untouched: 0 },
      changedColumnCounts: { title: 5 }
    });
    render(<MasterCsvPreviewPanel plan={plan} />);
    expect(screen.queryByText(/文字化けや書式の変換が/)).not.toBeInTheDocument();
  });

  it('丸めた差分の件数を隠さない', () => {
    render(<MasterCsvPreviewPanel plan={planOf({ diffTruncated: 42 })} />);
    expect(screen.getByText('ほか 42 行の変更があります。')).toBeInTheDocument();
  });

  it('無視した列を一覧で出す', () => {
    render(<MasterCsvPreviewPanel plan={planOf({ ignoredColumns: ['memo', 'note'] })} />);
    expect(screen.getByText('無視した列: memo・note')).toBeInTheDocument();
  });
});
