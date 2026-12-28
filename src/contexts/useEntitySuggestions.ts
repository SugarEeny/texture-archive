import { useContext } from 'react';
import { EntitySuggestionsContext } from './EntitySuggestionsContext';

export const useEntitySuggestions = () => useContext(EntitySuggestionsContext);
