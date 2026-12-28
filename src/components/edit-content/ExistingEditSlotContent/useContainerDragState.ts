import React, { useRef, useState } from 'react';

/**
 * 親コンテナレベルのドラッグイベント状態を管理するフック。
 * 多重カウンタでネストされた子要素への enter/leave 発火を正しく相殺する。
 */
export function useContainerDragState(onFiles: (files: File[]) => void) {
  const dragCountRef = useRef(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const handlers = {
    onDragEnter: (e: React.DragEvent) => {
      e.preventDefault();
      dragCountRef.current++;
      setIsDraggingOver(true);
    },
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDragLeave: () => {
      dragCountRef.current = Math.max(0, dragCountRef.current - 1);
      if (!dragCountRef.current) setIsDraggingOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      dragCountRef.current = 0;
      setIsDraggingOver(false);
      if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
    }
  };

  return { isDraggingOver, handlers };
}
