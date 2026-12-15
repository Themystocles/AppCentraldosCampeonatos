import { useCallback, useEffect, useState } from 'react';

import {
  createClub,
  deleteClub,
  listClubs,
  updateClub,
} from '@src/repositories/clubRepository';
import { Club } from '@src/types/club';

export function useClubs(ownerId: string) {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listClubs(ownerId)
      .then((data) => {
        if (active) {
          setClubs(data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar os clubes.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [ownerId]);

  const addClub = useCallback(
    async (name: string, rosterLimit: number, crestPath: string | null = null) => {
      const club = await createClub(ownerId, name, rosterLimit, crestPath);
      setClubs((current) => [...current, club].sort((a, b) => a.name.localeCompare(b.name)));
    },
    [ownerId]
  );

  const editClub = useCallback(
    async (
      clubId: string,
      name: string,
      rosterLimit: number,
      crestPath: string | null
    ) => {
      const club = await updateClub(ownerId, clubId, name, rosterLimit, crestPath);
      setClubs((current) =>
        current
          .map((item) => (item.id === clubId ? club : item))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    },
    [ownerId]
  );

  const removeClub = useCallback(
    async (clubId: string) => {
      await deleteClub(ownerId, clubId);
      setClubs((current) => current.filter((club) => club.id !== clubId));
    },
    [ownerId]
  );

  return { clubs, loading, error, addClub, editClub, removeClub };
}
