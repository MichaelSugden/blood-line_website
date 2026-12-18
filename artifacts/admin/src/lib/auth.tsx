import type { Me } from "@workspace/api-zod";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { ApiFailure, api } from "./api";

// The signed-in user, or null when the session is missing or ended.
export function useMeQuery() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<Me>("GET", "/auth/me");
      } catch (error) {
        if (error instanceof ApiFailure && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });
}

export const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe outside a signed-in screen");
  return me;
}

export const isAdmin = (me: Me | null) => me?.role === "admin";
