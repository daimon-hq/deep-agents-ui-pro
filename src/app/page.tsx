"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useQueryState } from "nuqs";
import { Assistant } from "@langchain/langgraph-sdk";
import { Settings2, SquarePen } from "lucide-react";
import { getConfig, saveConfig, StandaloneConfig } from "@/lib/config";
import { ConfigDialog } from "@/app/components/ConfigDialog";
import { Button } from "@/components/ui/button";
import { ClientProvider, useClient } from "@/providers/ClientProvider";
import { ThreadList } from "@/app/components/ThreadList";
import { ChatProvider } from "@/providers/ChatProvider";
import { ChatInterface } from "@/app/components/ChatInterface";
import {
  Sidebar,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

interface HomePageInnerProps {
  config: StandaloneConfig;
  configDialogOpen: boolean;
  setConfigDialogOpen: (open: boolean) => void;
  handleSaveConfig: (config: StandaloneConfig) => void;
}

function HomePageInner({
  config,
  configDialogOpen,
  setConfigDialogOpen,
  handleSaveConfig,
}: HomePageInnerProps) {
  const client = useClient();
  const [threadId, setThreadId] = useQueryState("threadId");
  const [sidebar, setSidebar] = useQueryState("sidebar");
  const [mutateThreads, setMutateThreads] = useState<(() => void) | null>(null);
  const [interruptCount, setInterruptCount] = useState(0);
  const [assistant, setAssistant] = useState<Assistant | null>(null);

  const sidebarOpen = sidebar !== "0";

  const fetchAssistant = useCallback(async () => {
    const isUUID =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        config.assistantId
      );

    if (isUUID) {
      try {
        const data = await client.assistants.get(config.assistantId);
        setAssistant(data);
      } catch (error) {
        console.error("Failed to fetch assistant:", error);
        setAssistant({
          assistant_id: config.assistantId,
          graph_id: config.assistantId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          config: {},
          metadata: {},
          version: 1,
          name: "Assistant",
          context: {},
        });
      }
      return;
    }

    try {
      const assistants = await client.assistants.search({
        graphId: config.assistantId,
        limit: 100,
      });
      const defaultAssistant = assistants.find(
        (item) => item.metadata?.["created_by"] === "system"
      );
      if (!defaultAssistant) {
        throw new Error("No default assistant found");
      }
      setAssistant(defaultAssistant);
    } catch (error) {
      console.error(
        "Failed to find default assistant from graph_id: try setting the assistant_id directly:",
        error
      );
      setAssistant({
        assistant_id: config.assistantId,
        graph_id: config.assistantId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        config: {},
        metadata: {},
        version: 1,
        name: config.assistantId,
        context: {},
      });
    }
  }, [client, config.assistantId]);

  useEffect(() => {
    fetchAssistant();
  }, [fetchAssistant]);

  useEffect(() => {
    if (sidebar == null) {
      setSidebar("1");
    }
  }, [setSidebar, sidebar]);

  return (
    <>
      <ConfigDialog
        open={configDialogOpen}
        onOpenChange={setConfigDialogOpen}
        onSave={handleSaveConfig}
        initialConfig={config}
      />

      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={(open) => setSidebar(open ? "1" : "0")}
      >
        <Sidebar
          className="text-[#0d0d0d]"
          collapsible="offcanvas"
        >
          <ThreadList
            onThreadSelect={async (id) => {
              await setThreadId(id);
            }}
            onMutateReady={(fn) => setMutateThreads(() => fn)}
            onInterruptCountChange={setInterruptCount}
          />
        </Sidebar>

        <SidebarInset>
          <header className="flex h-14 flex-shrink-0 items-center justify-between border-b border-[#f0f0ee] px-4 md:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-[#0d0d0d]">
                  {assistant?.name || "DeepAgent"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="hidden rounded-full px-3 text-[#5d5d57] hover:bg-[#f0f0ef] md:inline-flex"
                onClick={() => setConfigDialogOpen(true)}
              >
                <Settings2 className="h-4 w-4" />
                Settings
              </Button>
              <Button
                size="sm"
                className="rounded-full bg-[#0d0d0d] px-4 text-white shadow-none hover:bg-[#2a2a2a]"
                onClick={() => setThreadId(null)}
                disabled={!threadId}
              >
                <SquarePen className="h-4 w-4" />
                New chat
              </Button>
              {interruptCount > 0 && (
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#ef4444] px-1.5 text-xs font-semibold text-white">
                  {interruptCount}
                </span>
              )}
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-hidden">
            <ChatProvider
              activeAssistant={assistant}
              onHistoryRevalidate={() => mutateThreads?.()}
            >
              <ChatInterface assistant={assistant} />
            </ChatProvider>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </>
  );
}

function HomePageContent() {
  const [config, setConfig] = useState<StandaloneConfig | null>(null);
  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [assistantId, setAssistantId] = useQueryState("assistantId");

  useEffect(() => {
    const savedConfig = getConfig();
    if (savedConfig) {
      setConfig(savedConfig);
      if (!assistantId) {
        setAssistantId(savedConfig.assistantId);
      }
    } else {
      setConfigDialogOpen(true);
    }
  }, [assistantId, setAssistantId]);

  useEffect(() => {
    if (config && !assistantId) {
      setAssistantId(config.assistantId);
    }
  }, [config, assistantId, setAssistantId]);

  const handleSaveConfig = useCallback((newConfig: StandaloneConfig) => {
    saveConfig(newConfig);
    setConfig(newConfig);
  }, []);

  const langsmithApiKey =
    config?.langsmithApiKey || process.env.NEXT_PUBLIC_LANGSMITH_API_KEY || "";

  if (!config) {
    return (
      <>
        <ConfigDialog
          open={configDialogOpen}
          onOpenChange={setConfigDialogOpen}
          onSave={handleSaveConfig}
        />
        <div className="flex h-screen items-center justify-center bg-[#ffffff] px-6">
          <div className="w-full max-w-md rounded-[28px] border border-[#e9e9e7] bg-[#fafaf9] p-8 text-center shadow-[0_12px_40px_rgba(0,0,0,0.06)]">
            <h1 className="text-3xl font-semibold tracking-tight text-[#0d0d0d]">
              Welcome back
            </h1>
            <p className="mt-3 text-sm text-[#6e6e68]">
              Configure your deployment to start chatting.
            </p>
            <Button
              onClick={() => setConfigDialogOpen(true)}
              className="mt-6 h-11 rounded-full bg-[#0d0d0d] px-5 text-white hover:bg-[#2a2a2a]"
            >
              Open configuration
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <ClientProvider
      deploymentUrl={config.deploymentUrl}
      apiKey={langsmithApiKey}
    >
      <HomePageInner
        config={config}
        configDialogOpen={configDialogOpen}
        setConfigDialogOpen={setConfigDialogOpen}
        handleSaveConfig={handleSaveConfig}
      />
    </ClientProvider>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#ffffff]">
          <p className="text-sm text-[#6e6e68]">Loading...</p>
        </div>
      }
    >
      <HomePageContent />
    </Suspense>
  );
}
