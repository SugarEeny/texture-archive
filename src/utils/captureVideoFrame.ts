/** `<video>` の現在フレームを JPEG blob としてキャプチャし File + objectURL を返す。
 *  jsdom では canvas.toBlob が動作しないため、テスト側でこのモジュールをモックする。 */
export async function captureVideoFrame(
  video: HTMLVideoElement
): Promise<{ file: File; url: string } | null> {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth || 1280;
  canvas.height = video.videoHeight || 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        const file = new File([blob], 'thumbnail.jpg', { type: 'image/jpeg' });
        resolve({ file, url: URL.createObjectURL(blob) });
      },
      'image/jpeg',
      0.9
    );
  });
}
