import { describe, it, expect } from 'vitest';
import { COLLECTED_FILE_KIND_LIMITS } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { COLLECTED_FILE_KIND_ICONS } from './collectedFileKindIcons';

describe('COLLECTED_FILE_KIND_ICONS', () => {
  it('全 kind にアイコンがある', () => {
    expect(Object.keys(COLLECTED_FILE_KIND_ICONS).sort()).toEqual(
      Object.keys(COLLECTED_FILE_KIND_LIMITS).sort()
    );
  });
});
