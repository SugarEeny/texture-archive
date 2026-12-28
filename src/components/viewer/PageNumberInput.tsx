import { useState, useRef, useEffect } from 'react';
import { FLOATING_TEXT_STRONG, FLOATING_TEXT_MUTED } from './floatingMenuStyles';
import { formatPageLabel } from '../../hooks/viewer/pageGrouping';

interface Props {
  pageNumber: number;
  totalPages: number;
  onGoto: (page: number) => void;
  displayPages?: readonly number[];
}

export function PageNumberInput({ pageNumber, totalPages, onGoto, displayPages }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  function startEdit() {
    setDraft(String(pageNumber));
    setEditing(true);
  }

  function commit() {
    const num = parseInt(draft, 10);
    if (!Number.isNaN(num) && draft !== '') {
      onGoto(Math.min(Math.max(num, 1), totalPages));
    }
    setEditing(false);
  }

  function cancel() {
    setEditing(false);
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        role='spinbutton'
        type='number'
        min={1}
        max={totalPages}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') cancel();
        }}
        onBlur={commit}
        className={`w-12 p-0 m-0 border-0 bg-transparent ${FLOATING_TEXT_STRONG} font-extrabold text-2xl leading-none text-center outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
      />
    );
  }

  return (
    <button
      type='button'
      onClick={startEdit}
      className='w-fit flex shrink-0 items-baseline gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-70 transition-opacity'
      title='クリックしてページを指定'
    >
      <span className={`${FLOATING_TEXT_STRONG} font-extrabold text-2xl leading-none`}>
        {formatPageLabel(displayPages ?? [pageNumber])}
      </span>
      <span className={`${FLOATING_TEXT_MUTED} text-xs`}>/ {totalPages}</span>
    </button>
  );
}
