import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportReviewSection, type ImportReviewHandlers } from './ImportReviewSection';
import type { ReviewRow } from '../../../utils/fileMetadata/buildReviewRows';
import {
  EntitySuggestionsTestProvider,
  makeEntitySuggestion
} from '../../../test-utils/entitySuggestions';

const CREATOR_TYPES = [
  { id: 'author', name: '原作' },
  { id: 'illustrator', name: 'イラスト' }
];

function renderSection(
  rows: ReviewRow[],
  overrides: Partial<{
    handlers: Partial<ImportReviewHandlers>;
    publishers: ReturnType<typeof makeEntitySuggestion>[];
    isLoaded: boolean;
  }> = {}
) {
  const handlers: ImportReviewHandlers = {
    onContentTypeChange: vi.fn(),
    onRoleChange: vi.fn(),
    onCreateTag: vi.fn(),
    onDismissTag: vi.fn(),
    onTermChange: vi.fn(),
    onRequiredChange: vi.fn(),
    ...overrides.handlers
  };
  render(
    <EntitySuggestionsTestProvider
      publishers={overrides.publishers ?? []}
      isLoaded={overrides.isLoaded ?? true}
    >
      <ImportReviewSection
        rows={rows}
        creatorTypes={CREATOR_TYPES}
        primaryEntityKind='publisher'
        contentTypeId='manga'
        handlers={handlers}
      />
    </EntitySuggestionsTestProvider>
  );
  return { handlers, user: userEvent.setup() };
}

describe('ImportReviewSection', () => {
  it('役割の Select を選ぶと onRoleChange に index と roleId を渡す', async () => {
    const rows: ReviewRow[] = [
      { kind: 'role', index: 1, name: '声優A', sourceRole: 'CV', checked: false }
    ];
    const { handlers, user } = renderSection(rows);

    await user.click(screen.getByRole('combobox', { name: '声優A の役割' }));
    await user.click(await screen.findByText('イラスト'));

    expect(handlers.onRoleChange).toHaveBeenCalledWith(1, 'illustrator');
    expect(screen.getByText('CV')).toBeInTheDocument();
    expect(screen.getByText(/「CV」は対応表に無い表記です/)).toBeInTheDocument();
  });

  it('未登録タグは「作成して取り込む」「外す」の2ボタンを出す', async () => {
    const rows: ReviewRow[] = [{ kind: 'tag', name: 'ASMR' }];
    const { handlers, user } = renderSection(rows);

    await user.click(screen.getByRole('button', { name: '作成して取り込む' }));
    expect(handlers.onCreateTag).toHaveBeenCalledWith('ASMR');

    await user.click(screen.getByRole('button', { name: '外す' }));
    expect(handlers.onDismissTag).toHaveBeenCalledWith('ASMR');
  });

  it('未割当の用語は Select を選ぶと onTermChange に termKind と id を渡す', async () => {
    const rows: ReviewRow[] = [
      {
        kind: 'term',
        termKind: 'workFormat',
        sourceTerm: 'ボイス・ASMR',
        value: null,
        options: [{ id: 'voice', name: '音声作品' }]
      }
    ];
    const { handlers, user } = renderSection(rows);

    await user.click(screen.getByRole('combobox', { name: '作品形式 を選ぶ' }));
    await user.click(await screen.findByText('音声作品'));

    expect(handlers.onTermChange).toHaveBeenCalledWith('workFormat', 'voice');
  });

  it('必須欄はタイトルを Input、代表者を候補から入力できる', async () => {
    const rows: ReviewRow[] = [
      { kind: 'required', field: 'title', label: 'タイトル', value: '' },
      { kind: 'required', field: 'primaryEntity', label: 'サークル', value: '' }
    ];
    const { handlers, user } = renderSection(rows, {
      publishers: [makeEntitySuggestion(7, 'さんぷる社', { totalCount: 1 })]
    });

    await user.type(screen.getByLabelText(/タイトル/), 'あ');
    expect(handlers.onRequiredChange).toHaveBeenCalledWith('title', 'あ', null);

    await user.click(screen.getByLabelText(/サークル/));
    await user.click(await screen.findByText('さんぷる社'));
    expect(handlers.onRequiredChange).toHaveBeenLastCalledWith('primaryEntity', 'さんぷる社', 7);
  });

  // 名前だけ渡すと同名別人に化けるので、手入力では id を持たせない（候補から選ぶまで名前だけ）
  it('代表者を手入力すると entityId は null で伝える', async () => {
    const rows: ReviewRow[] = [
      { kind: 'required', field: 'primaryEntity', label: 'サークル', value: '' }
    ];
    const { handlers, user } = renderSection(rows, {
      publishers: [makeEntitySuggestion(7, 'さんぷる社', { totalCount: 1 })]
    });

    await user.type(screen.getByLabelText(/サークル/), '新');

    expect(handlers.onRequiredChange).toHaveBeenLastCalledWith('primaryEntity', '新', null);
  });

  it('代表者名が既存出版社の別名と一致するなら (新規作成) を出さない（保存時は別名側で既存へ解決されるため）', () => {
    const rows: ReviewRow[] = [
      {
        kind: 'required',
        field: 'primaryEntity',
        label: 'サークル',
        value: '旧出版社名'
      }
    ];
    renderSection(rows, {
      publishers: [makeEntitySuggestion(7, 'さんぷる社', { aliases: ['旧出版社名'] })]
    });

    expect(screen.getByText('(新規作成)')).toHaveClass('invisible');
  });

  // 読み込み前に候補だけを見ると「全件が新規」に化けるので、読み込むまでは出さない（SeriesSelectField と同じ）
  it('候補の読み込み前は (新規作成) を出さない', () => {
    const rows: ReviewRow[] = [
      {
        kind: 'required',
        field: 'primaryEntity',
        label: 'サークル',
        value: '未登録社'
      }
    ];
    renderSection(rows, { isLoaded: false });

    expect(screen.getByText('(新規作成)')).toHaveClass('invisible');
  });

  it('候補を読み込めていて、どこにも無い名前なら (新規作成) を出す', () => {
    const rows: ReviewRow[] = [
      {
        kind: 'required',
        field: 'primaryEntity',
        label: 'サークル',
        value: '未登録社'
      }
    ];
    renderSection(rows, { publishers: [makeEntitySuggestion(7, 'さんぷる社')] });

    expect(screen.getByText('(新規作成)')).not.toHaveClass('invisible');
  });

  it('contentType の Select を選ぶと onContentTypeChange に id を渡す', async () => {
    const rows: ReviewRow[] = [
      {
        kind: 'contentType',
        choices: [
          { id: 'manga', name: 'マンガ' },
          { id: 'cg', name: 'CG' }
        ],
        value: 'manga'
      }
    ];
    const { handlers, user } = renderSection(rows);

    await user.click(screen.getByRole('combobox', { name: '作品形式を選ぶ' }));
    await user.click(await screen.findByText('CG'));

    expect(handlers.onContentTypeChange).toHaveBeenCalledWith('cg');
  });

  it('見出しの件数バッジは行数と一致する', () => {
    const rows: ReviewRow[] = [
      { kind: 'tag', name: 'ASMR' },
      { kind: 'tag', name: 'メイド' }
    ];
    renderSection(rows);

    expect(screen.getByTestId('review-count-badge')).toHaveTextContent('2');
  });

  it('行が0件でも見出しと件数 0 を出し、一覧の代わりに空状態の1行を出す', () => {
    renderSection([]);

    expect(screen.getByText('要確認')).toBeInTheDocument();
    expect(screen.getByTestId('review-count-badge')).toHaveTextContent('0');
    expect(screen.getByText('確認が必要な項目はありません')).toBeInTheDocument();
  });
});
