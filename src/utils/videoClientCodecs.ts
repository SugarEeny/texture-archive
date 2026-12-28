export interface ClientCodecSupport {
  hevc: boolean;
  av1: boolean;
}

function supported(type: string): boolean {
  return (
    typeof MediaSource !== 'undefined' &&
    typeof MediaSource.isTypeSupported === 'function' &&
    MediaSource.isTypeSupported(type)
  );
}

/** ブラウザ（MSE）の HEVC / AV1 デコード可否を判定する。h264 は常に再生可能なため返さない */
export function detectClientCodecs(): ClientCodecSupport {
  return {
    hevc: supported('video/mp4; codecs="hvc1.1.6.L93.B0"'),
    av1: supported('video/mp4; codecs="av01.0.08M.08"')
  };
}
