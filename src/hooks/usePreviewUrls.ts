import { useState, useEffect, useCallback } from 'react';
import { FileSlot, isImageFile, isVideoFile, generateVideoThumbnail } from '../utils/fileUtils';

export function usePreviewUrls(fileSlots: FileSlot[]) {
  const [previewUrls, setPreviewUrls] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    const newUrls = new Map<string, string>();
    const pendingVideos: { key: string; file: File }[] = [];

    for (const slot of fileSlots) {
      for (const file of slot.files) {
        const key = `${slot.id}_${file.name}_${file.size}`;
        if (isImageFile(file.name)) {
          newUrls.set(key, previewUrls.get(key) ?? URL.createObjectURL(file));
        } else if (isVideoFile(file.name)) {
          const existing = previewUrls.get(key);
          if (existing) {
            newUrls.set(key, existing);
          } else {
            pendingVideos.push({ key, file });
          }
        }
      }
    }

    for (const [key, url] of previewUrls) {
      if (!newUrls.has(key) && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    }
    setPreviewUrls(newUrls);

    for (const { key, file } of pendingVideos) {
      generateVideoThumbnail(file)
        .then((dataUrl) => setPreviewUrls((prev) => new Map(prev).set(key, dataUrl)))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileSlots]);

  // cleanup on unmount
  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetPreviewUrls = useCallback(() => {
    setPreviewUrls((prev) => {
      prev.forEach((url) => URL.revokeObjectURL(url));
      return new Map();
    });
  }, []);

  return { previewUrls, resetPreviewUrls };
}
