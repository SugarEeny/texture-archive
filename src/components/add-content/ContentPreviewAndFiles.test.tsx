import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { ContentPreviewAndFiles } from './ContentPreviewAndFiles';
import { createMockFileSlot } from '../../test-utils/mockFileSlot';

vi.mock('../common/ContentCardPreview', () => ({
  ContentCardPreview: () => <div>ContentCardPreview</div>
}));
vi.mock('../add-purchase/FileSlotTabs', () => ({ FileSlotTabs: () => <div>FileSlotTabs</div> }));

function setup(active: boolean | undefined) {
  const filesProps = {
    files: { fileSlots: [createMockFileSlot()] }
  } as unknown as ComponentProps<typeof ContentPreviewAndFiles>['filesProps'];
  render(
    <ContentPreviewAndFiles
      previewProps={
        { title: '題', thumbnailPreview: '' } as ComponentProps<
          typeof ContentPreviewAndFiles
        >['previewProps']
      }
      filesProps={filesProps}
      articleTab={
        active === undefined
          ? undefined
          : {
              count: 1,
              active,
              onSelect: vi.fn(),
              onLeave: vi.fn(),
              body: <div>挿入元の本文</div>
            }
      }
    />
  );
}

describe('ContentPreviewAndFiles', () => {
  it('記事タブ中だけカードプレビューを小さな行に差し替える', () => {
    setup(true);
    expect(screen.queryByText('ContentCardPreview')).toBeNull();
    expect(screen.getByText('題')).toBeInTheDocument();
  });

  it('記事タブが無い / 閉じているときは今のカードプレビュー', () => {
    setup(undefined);
    expect(screen.getByText('ContentCardPreview')).toBeInTheDocument();
  });

  it('記事タブ中は下を挿入元の本文に差し替え、ファイルの部品は出さない', () => {
    setup(true);
    expect(screen.getByText('挿入元の本文')).toBeInTheDocument();
    expect(screen.queryByText('FileSlotTabs')).toBeNull();
  });

  it('記事タブが閉じていればファイルの部品を出す', () => {
    setup(false);
    expect(screen.getByText('FileSlotTabs')).toBeInTheDocument();
    expect(screen.queryByText('挿入元の本文')).toBeNull();
  });
});
