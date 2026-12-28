/**
 * 責務: 再生エラーになった音声トラックが「削除済み(404)」かをサーバへ確認する。
 * 利用元: PersistentAudioProvider（error ハンドラ）
 * 依存: apiFetch / buildAudioFileUrl
 * 注意: 404 のときだけ true を返す。通信断・5xx は 404 と区別できないため false
 *       （一時的な障害でユーザーの再生キューを消さないため）。
 *       Range 付き HEAD で問い合わせ、サーバにファイル本体を読ませない。
 *       contentId 単位で in-flight を dedup する（同一作品の連続エラーで多重確認しない）。
 *       確認中の重複呼び出しは false（＝まだ判定できない）を返す。
 *       **動画項目では問い合わせない**（playQueueDispatch.canProbeAudioAvailability）。
 *       音声エンドポイントには動画作品のファイルが無いので必ず 404 になり、
 *       実在する作品のトラックが dropContents でキューから消える。型は通るので
 *       typecheck では検出できない種類の事故。
 */
import { apiFetch } from '../services/apiFetch';
import { buildAudioFileUrl, type AudioQueueItem } from '../utils/audioQueue';
import { canProbeAudioAvailability } from './playQueueDispatch';

const probing = new Set<number>();

export async function isAudioTrackGone(item: AudioQueueItem): Promise<boolean> {
  if (!canProbeAudioAvailability(item)) return false;
  if (probing.has(item.contentId)) return false;
  probing.add(item.contentId);
  try {
    const res = await apiFetch(buildAudioFileUrl(item.contentId, item.fileIndex, item.version), {
      method: 'HEAD',
      headers: { Range: 'bytes=0-0' }
    });
    return res.status === 404;
  } catch {
    return false;
  } finally {
    probing.delete(item.contentId);
  }
}

export function resetAudioAvailabilityForTest(): void {
  probing.clear();
}
