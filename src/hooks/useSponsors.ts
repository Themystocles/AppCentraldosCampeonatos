import { useCallback, useEffect, useState } from 'react';

import { listActiveSponsors, listSponsors } from '@src/repositories/sponsorRepository';
import type { Sponsor } from '@src/types/sponsor';

export function useSponsors(ownerId: string, activeOnly = false) {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSponsors(
        await (activeOnly ? listActiveSponsors(ownerId) : listSponsors(ownerId))
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Não foi possível carregar os patrocinadores.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeOnly, ownerId]);

  useEffect(() => {
    let active = true;
    async function loadSponsors() {
      try {
        const data = await (activeOnly ? listActiveSponsors(ownerId) : listSponsors(ownerId));
        if (active) {
          setSponsors(data);
          setError(null);
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar os patrocinadores.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSponsors();
    return () => {
      active = false;
    };
  }, [activeOnly, ownerId]);

  return { sponsors, loading, error, refresh };
}
