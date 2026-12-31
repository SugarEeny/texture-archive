import type { FolderImportWaitingId } from '../../types/folderImport';

/** 採録しに行くための一覧。1 行に「ID、タブ、作品ページの URL」。URL が分からなければ ID だけ */
export function waitingIdsText(rows: readonly FolderImportWaitingId[]): string {
  return rows
    .map(({ externalId, url }) => (url === null ? externalId : `${externalId}\t${url}`))
    .join('\n')
    .concat(rows.length === 0 ? '' : '\n');
}
