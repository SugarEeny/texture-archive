import fs from 'fs/promises';
import { invalidateTitleIndexCache } from '../titleCarryover/titleIndexCache';
import { invalidateOwnedCollectedIndex } from '../inbox/ownedElsewhere/ownedCollectedIndex';
import { invalidateStatsCache } from '../stats/statsCache';
import { invalidateStorageUsageCache } from '../storage/usage/cache';
import { invalidateTagRedirectCache } from '../tagRedirect';
import { getPageCacheRoot } from '../pageCache';
import { clearApiKeyCache } from '../../middleware/apiKeyAuth';
import { invalidateBusyContents } from '../uploadTasks/busyContents';
import { clearAccessScopeCache } from '../../middleware/accessScope';

/**
 * DB を丸ごと差し替えた後に、プロセス内に残っている「DB の写し」を全部捨てる。
 *
 * どれも個別の書き込み経路では正しく無効化されているが、復元はその経路を一切通らずに
 * 中身が変わる。TTL の無いもの（ストレージ走査・タグ統合フラグ・視聴制限）は再起動まで
 * 古い値を返し続け、視聴制限は**制限の穴**になる。ページ画像はディスク上のキャッシュだが
 * contentId で引くため、id の意味が変わると別作品のページを返す。
 *
 * ここに列挙し忘れたキャッシュは復元後に古い値を返す。新しいモジュールレベルキャッシュを
 * 足すときは（`.claude/rules/server-performance.md` の 3 点セットに加えて）ここにも 1 行足す。
 */
export async function afterRestore(dataDir: string): Promise<void> {
  invalidateTitleIndexCache();
  invalidateOwnedCollectedIndex();
  invalidateStatsCache();
  invalidateStorageUsageCache();
  invalidateTagRedirectCache();
  clearApiKeyCache();
  clearAccessScopeCache();
  invalidateBusyContents();
  await fs.rm(getPageCacheRoot(dataDir), { recursive: true, force: true });
}
