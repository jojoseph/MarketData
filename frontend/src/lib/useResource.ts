import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "./api";

export interface Resource<T> {
  data: T | null;
  error: string | null;
  reload: () => Promise<void>;
}

/** Loads data on mount. `fetcher` must be a stable function. Only the latest request is applied. */
export function useResource<T>(fetcher: () => Promise<T>): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const result = await fetcher();
      if (id !== latest.current) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (id === latest.current) setError(errorMessage(e));
    }
  }, [fetcher]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch, not synchronously
    void reload();
  }, [reload]);

  return { data, error, reload };
}
