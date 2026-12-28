export interface VideoSeekStep {
  label: string;
  /** 現在位置からの差（秒）。コマ送りは 1/fps */
  deltaSec: number;
}

const DEFAULT_FPS = 30;

/** 動画のシークボタン（±60/10/1 秒と ±1 フレーム）。fps が無い・不正なら 30 とみなす */
export function videoSeekSteps(fps?: number | null): VideoSeekStep[] {
  const frame = 1 / (fps != null && Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_FPS);
  return [
    { label: '-60s', deltaSec: -60 },
    { label: '-10s', deltaSec: -10 },
    { label: '-1s', deltaSec: -1 },
    { label: '-1f', deltaSec: -frame },
    { label: '+1f', deltaSec: frame },
    { label: '+1s', deltaSec: 1 },
    { label: '+10s', deltaSec: 10 },
    { label: '+60s', deltaSec: 60 }
  ];
}
