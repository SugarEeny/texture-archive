import { useContext } from 'react';
import { TagDataContext } from './TagDataContext';

export const useTagData = () => useContext(TagDataContext);
