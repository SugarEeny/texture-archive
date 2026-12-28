import type { PageQuality } from '../../types/pageQuality';

export function resolveAutoQuality(viewportWidth: number): PageQuality {
  return viewportWidth < 1024 ? 'light' : 'original';
}
