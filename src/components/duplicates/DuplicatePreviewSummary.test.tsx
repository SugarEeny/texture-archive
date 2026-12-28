import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMockMergePreview } from '@/test-utils/mockDuplicates';
import { DuplicatePreviewSummary } from './DuplicatePreviewSummary';

describe('DuplicatePreviewSummary（統合の下見）', () => {
  it('引き継ぐ関連付けの件数を出す', () => {
    const preview = createMockMergePreview();
    preview.counts.relations = 3;
    render(<DuplicatePreviewSummary linkPreview={null} mergePreview={preview} />);
    expect(screen.getByTestId('duplicate-preview-summary')).toHaveTextContent('関連付け 3 件');
  });
});
