import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CollectedFooterSection } from './CollectedFooterSection';
import type {
  CollectedDialogContext,
  CollectedImportExtras,
  RoleAliasChange
} from '../../../utils/collected/collectedTypes';
import type { TermAliasChange } from '../../../utils/collected/buildTermAliasChanges';

const CONTEXT: CollectedDialogContext = {
  collectedId: 12,
  platformId: 3,
  platformName: 'サイトA',
  externalId: 'RJ01',
  linkedContent: null,
  purchase: null,
  hasDescription: false,
  hasListPrice: false,
  hasPaidPrice: false,
  existingKey: null
};

const CREATOR_TYPES = [
  { id: 'author', name: '作者' },
  { id: 'illust', name: 'イラスト' }
];

const CONTENT_TYPES = [
  { id: 'manga', name: '漫画' },
  { id: 'voice', name: '音声作品' }
];

const MATURITY_RATINGS = [
  { id: 'all', name: '全年齢' },
  { id: 'r18', name: 'R18' }
];

const EXTRAS: CollectedImportExtras = { rememberAliases: true };

function renderSection(
  overrides: {
    context?: Partial<CollectedDialogContext>;
    aliasChanges?: RoleAliasChange[];
    termAliasChanges?: TermAliasChange[];
    extras?: CollectedImportExtras;
  } = {}
) {
  const onExtrasChange = vi.fn();
  render(
    <MemoryRouter>
      <CollectedFooterSection
        context={{ ...CONTEXT, ...overrides.context }}
        aliasChanges={overrides.aliasChanges ?? []}
        creatorTypes={CREATOR_TYPES}
        termAliasChanges={overrides.termAliasChanges ?? []}
        contentTypes={CONTENT_TYPES}
        maturityRatings={MATURITY_RATINGS}
        extras={overrides.extras ?? EXTRAS}
        onExtrasChange={onExtrasChange}
      />
    </MemoryRouter>
  );
  return { onExtrasChange, user: userEvent.setup() };
}

describe('CollectedFooterSection', () => {
  it('編集中の作品がこの採録の鍵を既に持っていれば、警告ではなく紐付け済みの案内にする', () => {
    renderSection({
      context: {
        linkedContent: { id: 5, title: '自分', deletedAt: null },
        existingKey: { platformId: 3, externalId: 'RJ01' }
      }
    });
    expect(screen.getByText('この作品に紐付け済みです（鍵は変わりません）')).toBeInTheDocument();
    expect(screen.queryByText(/既に作品「自分」/)).not.toBeInTheDocument();
    expect(screen.queryByText(/別の作品 ID/)).not.toBeInTheDocument();
  });

  it('鍵は保存後に紐付ける旨を、鍵の値と一緒に案内する', () => {
    renderSection();
    expect(screen.getByText(/プラットフォーム \/ 商品 ID/)).toHaveTextContent(
      /サイトA \/ RJ01.*保存後に紐付けます/
    );
  });

  it('既に紐付いた作品があれば警告し、作品へのリンクを出す', () => {
    renderSection({
      context: { linkedContent: { id: 9, title: '既存の作品', deletedAt: null } }
    });
    expect(screen.getByText(/既に作品「既存の作品」に紐付いています/)).toHaveClass(
      'border-warning'
    );
    expect(screen.getByRole('link', { name: '作品を開く' })).toHaveAttribute('href', '/contents/9');
  });

  // ゴミ箱の作品も鍵を握っている（attach は 409 になる）。隠さずに伝える
  it('紐付いた作品がゴミ箱にあればそう添える', () => {
    renderSection({
      context: {
        linkedContent: { id: 9, title: '既存の作品', deletedAt: '2026-09-01T00:00:00.000Z' }
      }
    });
    expect(
      screen.getByText(/既に作品「既存の作品」（ゴミ箱）に紐付いています/)
    ).toBeInTheDocument();
  });

  it('作品の鍵が採録と違えば置き換わる旨を警告する', () => {
    renderSection({ context: { existingKey: { platformId: 3, externalId: 'OLD' } } });
    expect(
      screen.getByText('この作品には別の作品 ID（OLD）が入っています。取り込むと置き換わります')
    ).toHaveClass('border-warning');
  });

  it('作品の鍵が採録と同じなら警告しない', () => {
    renderSection({ context: { existingKey: { platformId: 3, externalId: 'RJ01' } } });
    expect(screen.queryByText(/別の作品 ID/)).not.toBeInTheDocument();
  });

  it('「選んだ対応を覚える」は既定 ON で、外すと伝える', async () => {
    const { onExtrasChange, user } = renderSection();
    const box = screen.getByRole('checkbox', { name: '選んだ対応を覚える' });
    expect(box).toBeChecked();

    await user.click(box);

    expect(onExtrasChange).toHaveBeenCalledWith({
      rememberAliases: false
    });
  });

  it('覚える対応の一覧は新規と変更を書き分け、役割名はマスタから引く', () => {
    renderSection({
      aliasChanges: [
        { sourceRole: '作画', from: null, to: 'illust' },
        { sourceRole: '原作', from: 'illust', to: 'author' }
      ]
    });
    expect(screen.getByText('新しく覚える対応: 作画 → イラスト')).toBeInTheDocument();
    expect(screen.getByText('変更: 原作 イラスト → 作者')).toBeInTheDocument();
  });

  it('対応が無ければ一覧を出さない', () => {
    renderSection();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  // 作品形式・レーティングの対応も、役割と同じ一覧に新規/変更を書き分けて出す
  it('作品形式・レーティングの覚える対応も一覧に出し、名前はマスタから引く', () => {
    renderSection({
      termAliasChanges: [
        { kind: 'workFormat', sourceTerm: 'ボイス・ASMR', from: null, to: 'voice' },
        { kind: 'ageRating', sourceTerm: '全年齢', from: 'r18', to: 'all' }
      ]
    });
    expect(screen.getByText('新しく覚える対応: ボイス・ASMR → 音声作品')).toBeInTheDocument();
    expect(screen.getByText('変更: 全年齢 R18 → 全年齢')).toBeInTheDocument();
  });

  // チェックは役割・用語で分けない。役割の対応が無くても用語だけで一覧が出る
  it('役割の対応が無くても作品形式・レーティングだけで一覧を出す', () => {
    renderSection({
      termAliasChanges: [{ kind: 'workFormat', sourceTerm: 'コミック', from: null, to: 'manga' }]
    });
    expect(screen.getByRole('list')).toBeInTheDocument();
  });

  it('覚えるを外すと一覧を薄くする', () => {
    renderSection({
      aliasChanges: [{ sourceRole: '作画', from: null, to: 'illust' }],
      extras: { rememberAliases: false }
    });
    expect(screen.getByRole('list')).toHaveClass('text-muted-foreground');
  });
});
