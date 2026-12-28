import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { ContentSizeRow } from './ContentSizeRow';
import type { ContentUsage, VariantUsage } from '../../services/api/storageApi';

function usage(over: Partial<ContentUsage> = {}): ContentUsage {
  return {
    id: 1,
    title: '作品A',
    label: null,
    contentTypeId: 'manga',
    bytes: 300,
    ownBytes: 100,
    variants: [],
    isVariant: false,
    ...over
  };
}

function variant(over: Partial<VariantUsage> & { id: number }): VariantUsage {
  return { title: '作品A', label: null, bytes: 100, ...over };
}

/** 行はリンクを含むので Router が要る */
function renderRow(over: Partial<ContentUsage> = {}) {
  return render(
    <MemoryRouter>
      <ContentSizeRow usage={usage(over)} maxBytes={over.bytes ?? 300} />
    </MemoryRouter>
  );
}

/** 展開状態のバリアント付き行を描画する */
async function renderExpanded(over: Partial<ContentUsage>) {
  const user = userEvent.setup();
  renderRow(over);
  await user.click(screen.getByRole('button'));
}

describe('ContentSizeRow', () => {
  it('タイトルと合計容量を表示する', () => {
    renderRow({ bytes: 1024 });

    expect(screen.getByText('作品A')).toBeInTheDocument();
    expect(screen.getByText('1.0 KB')).toBeInTheDocument();
  });

  it('バリアントが無ければ展開ボタンを出さない', () => {
    renderRow();

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('バリアントは折りたたみ、展開すると内訳を表示する', async () => {
    const user = userEvent.setup();
    renderRow({ variants: [variant({ id: 2, bytes: 200 })] });

    expect(screen.queryByText('main')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button'));

    expect(screen.getByText('main')).toBeInTheDocument();
    expect(screen.getByText('variant1')).toBeInTheDocument();
  });

  it('label があれば本体もバリアントもラベルを表示する', async () => {
    await renderExpanded({
      label: 'オリジナル',
      variants: [variant({ id: 2, label: '高画質版', bytes: 200 })]
    });

    expect(screen.getByText('オリジナル')).toBeInTheDocument();
    expect(screen.getByText('高画質版')).toBeInTheDocument();
  });

  it('label 無しのバリアントは並び順どおりの variantN になる', async () => {
    // ラベル有りを挟んでも番号は詰めない（ビューアー・カードの採番と合わせる）
    await renderExpanded({
      variants: [
        variant({ id: 2, label: '高画質版', bytes: 100 }),
        variant({ id: 3, bytes: 100 }),
        variant({ id: 4, bytes: 100 })
      ]
    });

    expect(screen.queryByText('variant1')).not.toBeInTheDocument();
    expect(screen.getByText('variant2')).toBeInTheDocument();
    expect(screen.getByText('variant3')).toBeInTheDocument();
  });

  it('内訳には作品内での割合を添える', async () => {
    await renderExpanded({
      bytes: 400,
      ownBytes: 300,
      variants: [variant({ id: 2, bytes: 100 })]
    });

    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('タイトルから作品ページへ飛べる', () => {
    renderRow({ id: 42 });

    expect(screen.getByRole('link', { name: '作品A' })).toHaveAttribute('href', '/contents/42');
  });

  it('内訳のバリアントはそのバリアントを選んだ状態の作品ページへ飛ぶ', async () => {
    // 詳細ページはバリアント ID 直行を親 + ?variant へ飛ばし直すので、最初からその形で行く
    await renderExpanded({ id: 42, variants: [variant({ id: 7, label: '高画質版' })] });

    expect(screen.getByRole('link', { name: 'main' })).toHaveAttribute('href', '/contents/42');
    expect(screen.getByRole('link', { name: '高画質版' })).toHaveAttribute(
      'href',
      '/contents/42?variant=7'
    );
  });

  it('親が見えないバリアントの行はリンクにしない', () => {
    // 飛んだ先で見えない親へリダイレクトされ、必ず 404 になるため
    renderRow({ id: 42, isVariant: true });

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('作品A')).toBeInTheDocument();
  });
});
