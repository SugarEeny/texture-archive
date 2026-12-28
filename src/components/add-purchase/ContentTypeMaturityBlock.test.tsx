import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContentTypeHintContext } from '../../contexts/ContentTypeHintContext';
import { ContentTypeMaturityBlock } from './ContentTypeMaturityBlock';

const NOTE = 'ファイルを入れると形式が決まります。記事は作品形式で「記事」を選びます';

function renderBlock(hint?: boolean) {
  const block = (
    <ContentTypeMaturityBlock
      form={{
        contentTypeId: '',
        setContentTypeId: vi.fn(),
        maturityRatingId: '',
        setMaturityRatingId: vi.fn(),
        formErrors: {},
        setFormErrors: vi.fn()
      }}
      masterData={{ maturityRatings: [] }}
      compatibleContentTypes={[{ id: 'article', name: '記事' }]}
    />
  );
  return render(
    hint === undefined ? (
      block
    ) : (
      <ContentTypeHintContext.Provider value={hint}>{block}</ContentTypeHintContext.Provider>
    )
  );
}

describe('ContentTypeMaturityBlock: 作品形式の下の注記', () => {
  it('Context が true の間だけ注記を出す', () => {
    renderBlock(true);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('false / Provider なし（編集ページ）では出さない', () => {
    const { unmount } = renderBlock(false);
    expect(screen.queryByText(NOTE)).toBeNull();
    unmount();
    renderBlock();
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
