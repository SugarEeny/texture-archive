import { useState, useEffect, useCallback } from 'react';
import { api, SeriesWithUsage } from '../services/api';

interface UseSeriesReturn {
  series: SeriesWithUsage[];
  isLoading: boolean;
  createSeries: (data: { title: string; aliases?: string[] }) => Promise<void>;
  updateSeries: (id: number, data: { title: string; aliases?: string[] }) => Promise<void>;
  deleteSeries: (id: number) => Promise<void>;
  refresh: () => Promise<void>;
}

export function useSeries(): UseSeriesReturn {
  const [series, setSeries] = useState<SeriesWithUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchSeries = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getSeries();
      setSeries(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeries();
  }, [fetchSeries]);

  const createSeries = useCallback(
    async (data: { title: string; aliases?: string[] }) => {
      await api.createSeries(data);
      await fetchSeries();
    },
    [fetchSeries]
  );

  const updateSeries = useCallback(
    async (id: number, data: { title: string; aliases?: string[] }) => {
      await api.updateSeries(id, data);
      await fetchSeries();
    },
    [fetchSeries]
  );

  const deleteSeries = useCallback(
    async (id: number) => {
      await api.deleteSeries(id);
      await fetchSeries();
    },
    [fetchSeries]
  );

  return { series, isLoading, createSeries, updateSeries, deleteSeries, refresh: fetchSeries };
}
