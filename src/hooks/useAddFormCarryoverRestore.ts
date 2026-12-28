import { useEffect, useRef } from 'react';
import { useAddFormCarryover, type CarryoverPayload } from '../contexts/AddFormCarryoverContext';

type FormSetters = {
  setTitle: (v: string) => void;
  setScore: (v: number | null) => void;
  setContentTypeId: (v: string) => void;
  setMaturityRatingId: (v: string) => void;
  setPlatformId: (v: number | '') => void;
  setReleaseDate: (v: string) => void;
  setDescription: (v: string) => void;
  setCreators: (v: CarryoverPayload['creators']) => void;
  setTags: (v: CarryoverPayload['tags']) => void;
  relations?: { restore: (v: NonNullable<CarryoverPayload['relations']>) => void };
};

type FilesSetters = {
  setFileSlots: (slots: CarryoverPayload['fileSlots']) => void;
};

export function useAddFormCarryoverRestore(form: FormSetters, files: FilesSetters) {
  const { consume } = useAddFormCarryover();
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const payload = consume();
    if (!payload) return;

    form.setTitle(payload.title);
    form.setScore(payload.score);
    form.setContentTypeId(payload.contentTypeId);
    form.setMaturityRatingId(payload.maturityRatingId);
    form.setPlatformId(payload.platformId);
    form.setReleaseDate(payload.releaseDate);
    form.setDescription(payload.description);
    form.setCreators(payload.creators);
    form.setTags(payload.tags);
    if (payload.relations) form.relations?.restore(payload.relations);
    // fileSlots にサムネ状態も含まれるため、スロットごと復元するだけでよい
    if (payload.fileSlots.length > 0) files.setFileSlots(payload.fileSlots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
