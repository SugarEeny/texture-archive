/**
 * 再生キュー／プレイリストの件数上限。
 *
 * 実体は境界を跨ぐ型と同じ server/helpers/playlist/schema.ts に置いてある
 * （フロントの playQueueBuild も同じ値を使うため）。**作品数ではなくトラック数**の
 * 上限であることに注意する。1作品が30トラック持つ音声作品を20件並べれば600トラックに
 * なるので、作品側に take を掛けるだけでは上限を守れない。
 */
export { MAX_QUEUE_TRACKS } from './playlist/schema';
