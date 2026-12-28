import { describe, it, expect } from 'vitest';
import type { CollectedFilesDetail } from '../../../server/helpers/inbox/collectedDtoTypes';
import { withCollectedFilesDetail } from './withCollectedFilesDetail';
import type { CollectedExtraction } from './toExtractedMetadata';
import type { CollectedDialogContext } from './collectedTypes';

const summarySet = {
  collectedId: 12,
  setId: 10,
  kind: 'images' as const,
  fileCount: 2,
  totalBytes: 20,
  status: 'ready' as const
};

function extraction(
  thumbnailUrl: string | undefined,
  fileSets: CollectedDialogContext['fileSets'] | null = [summarySet]
): CollectedExtraction {
  return {
    metadata: { thumbnailUrl } as CollectedExtraction['metadata'],
    context: { collectedId: 12, fileSets: fileSets ?? undefined } as CollectedDialogContext
  };
}

function detailOf(names: string[]): CollectedFilesDetail {
  return {
    groups: [
      {
        kind: 'images',
        complete: {
          setId: 10,
          kind: 'images',
          fileCount: names.length,
          totalBytes: 20,
          completedAt: 'x',
          imported: null,
          files: names.map((name, index) => ({ index, name, bytes: 10 })),
          missing: []
        },
        pending: null
      }
    ]
  };
}

const URL0 = '/api/inbox/collected/12/files/0?kind=images';

describe('withCollectedFilesDetail', () => {
  it('束をファイル名入りで作り直し、既定のサムネは表示できる画像の先頭へ決め直す', () => {
    const next = withCollectedFilesDetail(extraction(URL0), detailOf(['0001.psd', '0002.png']));
    expect(next.context.fileSets?.[0].fileNames).toEqual(['0001.psd', '0002.png']);
    expect(next.metadata.thumbnailUrl).toBe('/api/inbox/collected/12/files/1?kind=images');
  });

  it('表示できる画像が無ければ既定のサムネは無し', () => {
    const next = withCollectedFilesDetail(extraction(URL0), detailOf(['0001.psd']));
    expect(next.metadata.thumbnailUrl).toBeUndefined();
  });

  it('拡張のサムネイル（既定でない値）は触らない', () => {
    const ext = '/api/inbox/collected/12/thumbnail';
    const next = withCollectedFilesDetail(extraction(ext), detailOf(['0001.psd']));
    expect(next.metadata.thumbnailUrl).toBe(ext);
  });

  it('束を扱わないページ（fileSets 無し）はそのまま', () => {
    const base = extraction(undefined, null);
    expect(withCollectedFilesDetail(base, detailOf(['0001.png']))).toBe(base);
  });
});
