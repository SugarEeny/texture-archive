import React, { useCallback, useRef, useState } from 'react';

interface UseContainerDropZoneArgs {
  hasFiles: boolean;
  hasArchive: boolean;
  slotId: string;
  onFileDrop: (slotId: string, files: FileList | File[]) => void;
}

export function useContainerDropZone({
  hasFiles,
  hasArchive,
  slotId,
  onFileDrop
}: UseContainerDropZoneArgs) {
  const [isDroppingFiles, setIsDroppingFiles] = useState(false);
  const dropZoneDragCountRef = useRef(0);

  const handleContainerDragEnter = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (!hasFiles) {
        dropZoneDragCountRef.current++;
        setIsDroppingFiles(true);
      }
    },
    [hasFiles]
  );

  const handleContainerDragLeave = useCallback(() => {
    dropZoneDragCountRef.current = Math.max(0, dropZoneDragCountRef.current - 1);
    if (dropZoneDragCountRef.current === 0) setIsDroppingFiles(false);
  }, []);

  const handleContainerDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (!hasFiles) setIsDroppingFiles(true);
    },
    [hasFiles]
  );

  const handleContainerDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      dropZoneDragCountRef.current = 0;
      setIsDroppingFiles(false);
      if (hasArchive) return;
      if (e.dataTransfer.files.length > 0) onFileDrop(slotId, e.dataTransfer.files);
    },
    [hasArchive, onFileDrop, slotId]
  );

  return {
    isDroppingFiles,
    dragHandlers: {
      onDragEnter: handleContainerDragEnter,
      onDragOver: handleContainerDragOver,
      onDragLeave: handleContainerDragLeave,
      onDrop: handleContainerDrop
    }
  };
}
