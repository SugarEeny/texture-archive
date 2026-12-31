import { api } from '../../services/api';
import type { OwnerKind, OwnerOption } from '../../utils/folderImport/newOwnerDraft';
import { useLoaded } from './useLoaded';

const LOADERS: Record<OwnerKind, () => Promise<OwnerOption[]>> = {
  publisher: () => api.getPublishers(),
  author: () => api.getCreators(),
  unknown: () => Promise.resolve([])
};

/** サークルか作者の一覧。「不明」のときは読まない */
export function useOwnerOptions(kind: OwnerKind) {
  return useLoaded<OwnerOption[]>(kind === 'unknown' ? null : `owners:${kind}`, LOADERS[kind]);
}
