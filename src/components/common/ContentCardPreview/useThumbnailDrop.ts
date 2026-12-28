import { useCallback, useRef, useState } from 'react';

export type DragHandlers = {
  onDragEnter: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
};

export function useThumbnailDrop(onSetThumbnail: (file: File, previewUrl: string) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragCountRef = useRef(0);

  const onDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCountRef.current++;
    setIsDragging(true);
  }, []);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const onDragLeave = useCallback(() => {
    dragCountRef.current = Math.max(0, dragCountRef.current - 1);
    if (dragCountRef.current === 0) setIsDragging(false);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      dragCountRef.current = 0;
      setIsDragging(false);
      const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
      if (!file) return;
      const previewUrl = URL.createObjectURL(file);
      onSetThumbnail(file, previewUrl);
    },
    [onSetThumbnail]
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const previewUrl = URL.createObjectURL(file);
      onSetThumbnail(file, previewUrl);
      e.target.value = '';
    },
    [onSetThumbnail]
  );

  const openFilePicker = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const dragHandlers: DragHandlers = { onDragEnter, onDragOver, onDragLeave, onDrop };

  return { isDragging, inputRef, dragHandlers, handleFileChange, openFilePicker };
}
