"use client";

import { createContext, useContext, useMemo, ReactNode } from "react";
import { Client } from "@langchain/langgraph-sdk";
import { sanitizeRunStreamOptions } from "@/lib/stream-mode";

interface ClientContextValue {
  client: Client;
}

const ClientContext = createContext<ClientContextValue | null>(null);

interface ClientProviderProps {
  children: ReactNode;
  deploymentUrl: string;
  apiKey: string;
}

export function ClientProvider({
  children,
  deploymentUrl,
  apiKey,
}: ClientProviderProps) {
  const client = useMemo(() => {
    const client = new Client({
      apiUrl: deploymentUrl,
      defaultHeaders: {
        "Content-Type": "application/json",
        "X-Api-Key": apiKey,
      },
    });

    const stream = client.runs.stream.bind(client.runs);
    client.runs.stream = ((threadId: any, assistantId: string, payload: any) =>
      stream(
        threadId,
        assistantId,
        sanitizeRunStreamOptions(payload)
      )) as typeof client.runs.stream;

    const joinStream = client.runs.joinStream.bind(client.runs);
    client.runs.joinStream = ((threadId: any, runId: string, options: any) =>
      joinStream(
        threadId,
        runId,
        sanitizeRunStreamOptions(options)
      )) as typeof client.runs.joinStream;

    return client;
  }, [deploymentUrl, apiKey]);

  const value = useMemo(() => ({ client }), [client]);

  return (
    <ClientContext.Provider value={value}>{children}</ClientContext.Provider>
  );
}

export function useClient(): Client {
  const context = useContext(ClientContext);

  if (!context) {
    throw new Error("useClient must be used within a ClientProvider");
  }
  return context.client;
}
