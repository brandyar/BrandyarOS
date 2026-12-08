import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaginatedResource } from '../lib/api';
import { useWorkspace, type RecordQueryParams } from '../store/useWorkspaceStore';

export interface UsePaginatedQueryOptions<T> {
  resource: PaginatedResource;
  page: number;
  pageSize: number;
  q?: string;
  filters?: Omit<RecordQueryParams, 'page' | 'pageSize' | 'q'>;
  enabled?: boolean;
  initialItems?: T[];
  initialTotal?: number;
}

export interface UsePaginatedQueryResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function usePaginatedQuery<T>({
  resource,
  page,
  pageSize,
  q = '',
  filters,
  enabled = true,
  initialItems,
  initialTotal,
}: UsePaginatedQueryOptions<T>): UsePaginatedQueryResult<T> {
  const { queryRecords, stateVersion, state, authenticated } = useWorkspace();
  const [debouncedQ, setDebouncedQ] = useState(q);
  const [items, setItems] = useState<T[]>(() => initialItems ?? []);
  const [meta, setMeta] = useState(() => ({
    page,
    pageSize,
    total: initialTotal ?? initialItems?.length ?? 0,
    totalPages: Math.max(
      1,
      Math.ceil((initialTotal ?? initialItems?.length ?? 0) / pageSize),
    ),
  }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(q);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [q]);

  const filterKey = JSON.stringify(filters ?? {});
  const workspaceId = state.config.id;
  const abortRef = useRef<AbortController | null>(null);

  const refetch = useCallback(() => {
    setManualTick((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !authenticated) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let active = true;
    setLoading(true);
    setError(null);

    const parsedFilters: Omit<RecordQueryParams, 'page' | 'pageSize' | 'q'> =
      filterKey ? JSON.parse(filterKey) : {};

    queryRecords<T>(
      resource,
      {
        page,
        pageSize,
        q: debouncedQ,
        ...parsedFilters,
      },
      controller.signal,
    )
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setMeta({
          page: res.page,
          pageSize: res.pageSize,
          total: res.total,
          totalPages: res.totalPages,
        });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load records.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    enabled,
    authenticated,
    queryRecords,
    resource,
    page,
    pageSize,
    debouncedQ,
    filterKey,
    stateVersion,
    workspaceId,
    manualTick,
  ]);

  return {
    items,
    page: meta.page,
    pageSize: meta.pageSize,
    total: meta.total,
    totalPages: meta.totalPages,
    loading,
    error,
    refetch,
  };
}
