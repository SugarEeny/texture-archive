import { useState, useEffect, useCallback } from 'react';
import { api, PublisherWithUsage } from '../services/api';
import type { EntityLinkInput } from '../services/api';

interface UsePublishersReturn {
  publishers: PublisherWithUsage[];
  isLoading: boolean;
  createPublisher: (data: {
    name: string;
    iconPath?: string | null;
    /** 空・null で消す。省略すると変えない */
    nameReading?: string | null;
    links?: EntityLinkInput[];
    aliases?: string[];
  }) => Promise<PublisherWithUsage>;
  updatePublisher: (
    id: number,
    data: {
      name?: string;
      iconPath?: string | null;
      /** 空・null で消す。省略すると変えない */
      nameReading?: string | null;
      links?: EntityLinkInput[];
      aliases?: string[];
    }
  ) => Promise<void>;
  deletePublisher: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

export function usePublishers(): UsePublishersReturn {
  const [publishers, setPublishers] = useState<PublisherWithUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchPublishers = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getPublishers();
      setPublishers(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPublishers();
  }, [fetchPublishers]);

  const createPublisher = useCallback(
    async (data: {
      name: string;
      iconPath?: string | null;
      /** 空・null で消す。省略すると変えない */
      nameReading?: string | null;
      links?: EntityLinkInput[];
      aliases?: string[];
    }): Promise<PublisherWithUsage> => {
      const publisher = await api.createPublisher(data);
      await fetchPublishers();
      return publisher;
    },
    [fetchPublishers]
  );

  const updatePublisher = useCallback(
    async (
      id: number,
      data: {
        name?: string;
        iconPath?: string | null;
        /** 空・null で消す。省略すると変えない */
        nameReading?: string | null;
        links?: EntityLinkInput[];
        aliases?: string[];
      }
    ) => {
      await api.updatePublisher(id, data);
      await fetchPublishers();
    },
    [fetchPublishers]
  );

  const deletePublisher = useCallback(
    async (id: number) => {
      await api.deletePublisher(id);
      await fetchPublishers();
    },
    [fetchPublishers]
  );

  return {
    publishers,
    isLoading,
    createPublisher,
    updatePublisher,
    deletePublisher,
    refresh: fetchPublishers
  };
}
