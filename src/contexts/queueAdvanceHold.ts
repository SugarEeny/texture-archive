/**
 * 責務: 再生キューの自動前進（曲の終わりで次の曲へ）を一時的に止める門。
 * 利用元: BookmarkListPlaybackLayer（設定）/ usePlayQueueElementEvents（参照）
 * 依存: なし（モジュールレベルの真偽値）
 * 注意: 連続再生が次の手順へ移って前の曲を止めた後に、キューが続きを鳴らし始める競合を防ぐ。
 *       連続再生の終了（層のアンマウント）で必ず false に戻す。
 */
let held = false;

export function setQueueAdvanceHold(on: boolean): void {
  held = on;
}

export function isQueueAdvanceHeld(): boolean {
  return held;
}

export function resetQueueAdvanceHoldForTest(): void {
  held = false;
}
