// Must run before any schema is used.
import "./zod-config";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Router } from "wouter";
import { App } from "./App";
import { ApiFailure } from "./lib/api";
import "./styles.css";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { quiet401?: boolean };
  }
}

// An ended session (401) on any request returns the app to the sign-in screen.
const ended = (error: unknown) => error instanceof ApiFailure && error.status === 401;
const client: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (ended(error) && query.queryKey[0] !== "me") client.setQueryData(["me"], null);
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _v, _c, mutation) => {
      if (ended(error) && !mutation.meta?.quiet401) client.setQueryData(["me"], null);
    },
  }),
  defaultOptions: {
    queries: {
      retry: (n, error) => !(error instanceof ApiFailure && error.status >= 400 && error.status < 500) && n < 2,
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <Router base="/admin">
      <App />
    </Router>
  </QueryClientProvider>,
);
