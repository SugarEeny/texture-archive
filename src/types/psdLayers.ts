// psd レイヤー表示の API の型と、表示状態（反転集合）の URL 用符号化。
//
// 型はサーバの DTO を唯一の正とし、type-only で再 export する（`src/types/diffGroups.ts` と同じ取り決め）。
// 符号化は値ごと再 export する（`src/types/playlist.ts` の MAX_QUEUE_TRACKS と同じ）。
// `server/helpers/psd/layerFlips.ts` は Buffer / atob に依存しない純関数なので境界を越えて安全。
// サーバは正規形でない f を 400 にするので、URL は必ずこの encodeLayerFlips で作ること。
export type {
  PsdLayerNodeKind,
  PsdLayerNodeDto,
  PsdPageLayersThumbsInfo,
  PsdPageLayersResponse
} from '../../server/routes/contents/pageLayersDto';
export { encodeLayerFlips, decodeLayerFlips } from '../../server/helpers/psd/layerFlips';
