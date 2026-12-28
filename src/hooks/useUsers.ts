import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import type { ManagedUser, CreateUserInput, UpdateUserInput } from '../services/api';

interface UseUsersReturn {
  users: ManagedUser[];
  isLoading: boolean;
  createUser: (data: CreateUserInput) => Promise<void>;
  updateUser: (id: string, data: UpdateUserInput) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
}

export function useUsers(): UseUsersReturn {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.getUsers();
      setUsers(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const createUser = useCallback(
    async (data: CreateUserInput) => {
      await api.createUser(data);
      await fetchUsers();
    },
    [fetchUsers]
  );

  const updateUser = useCallback(
    async (id: string, data: UpdateUserInput) => {
      await api.updateUser(id, data);
      await fetchUsers();
    },
    [fetchUsers]
  );

  const deleteUser = useCallback(
    async (id: string) => {
      await api.deleteUser(id);
      await fetchUsers();
    },
    [fetchUsers]
  );

  return { users, isLoading, createUser, updateUser, deleteUser };
}
