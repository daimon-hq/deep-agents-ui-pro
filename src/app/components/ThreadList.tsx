"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Loader2, MessageSquare, SquarePen } from "lucide-react";
import { useQueryState } from "nuqs";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import type { ThreadItem } from "@/app/hooks/useThreads";
import { useThreads } from "@/app/hooks/useThreads";

type StatusFilter = "all" | "idle" | "busy" | "interrupted" | "error";

const GROUP_LABELS = {
  interrupted: "Needs attention",
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 days",
  older: "Older",
} as const;

const STATUS_COLORS: Record<ThreadItem["status"], string> = {
  idle: "bg-emerald-500",
  busy: "bg-sky-500",
  interrupted: "bg-amber-500",
  error: "bg-rose-500",
};

function getThreadColor(status: ThreadItem["status"]): string {
  return STATUS_COLORS[status] ?? "bg-zinc-400";
}

function formatTime(date: Date, now = new Date()): string {
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return format(date, "HH:mm");
  if (days === 1) return "Yesterday";
  if (days < 7) return format(date, "EEE");
  return format(date, "MM/dd");
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="px-4 py-8 text-center">
      <p className="text-sm font-medium text-rose-600">Failed to load chats</p>
      <p className="mt-1 text-xs text-[#8a8a84]">{message}</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-2 px-2 py-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <Skeleton
          key={index}
          className="h-[72px] w-full rounded-2xl"
        />
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <div className="rounded-2xl bg-white p-4 ring-1 ring-[#ececeb]">
        <MessageSquare className="h-7 w-7 text-[#9b9b95]" />
      </div>
      <p className="mt-4 text-sm font-medium text-[#292927]">No chats yet</p>
      <p className="mt-1 text-xs text-[#8a8a84]">
        Start a new conversation to populate this sidebar.
      </p>
    </div>
  );
}

interface ThreadListProps {
  onThreadSelect: (id: string) => void;
  onMutateReady?: (mutate: () => void) => void;
  onClose?: () => void;
  onInterruptCountChange?: (count: number) => void;
}

export function ThreadList({
  onThreadSelect,
  onMutateReady,
  onInterruptCountChange,
}: ThreadListProps) {
  const [currentThreadId, setCurrentThreadId] = useQueryState("threadId");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const { isMobile, setOpenMobile } = useSidebar();

  const threads = useThreads({
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: 20,
  });

  const flattened = useMemo(() => threads.data?.flat() ?? [], [threads.data]);

  const isLoadingMore =
    threads.size > 0 && threads.data?.[threads.size - 1] == null;
  const isEmpty = threads.data?.at(0)?.length === 0;
  const isReachingEnd = isEmpty || (threads.data?.at(-1)?.length ?? 0) < 20;

  const grouped = useMemo(() => {
    const now = new Date();
    const groups: Record<keyof typeof GROUP_LABELS, ThreadItem[]> = {
      interrupted: [],
      today: [],
      yesterday: [],
      week: [],
      older: [],
    };

    flattened.forEach((thread) => {
      if (thread.status === "interrupted") {
        groups.interrupted.push(thread);
        return;
      }

      const diff = now.getTime() - thread.updatedAt.getTime();
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));

      if (days === 0) {
        groups.today.push(thread);
      } else if (days === 1) {
        groups.yesterday.push(thread);
      } else if (days < 7) {
        groups.week.push(thread);
      } else {
        groups.older.push(thread);
      }
    });

    return groups;
  }, [flattened]);

  const interruptedCount = useMemo(
    () => flattened.filter((thread) => thread.status === "interrupted").length,
    [flattened]
  );

  const onMutateReadyRef = useRef(onMutateReady);
  const mutateRef = useRef(threads.mutate);

  useEffect(() => {
    onMutateReadyRef.current = onMutateReady;
  }, [onMutateReady]);

  useEffect(() => {
    mutateRef.current = threads.mutate;
  }, [threads.mutate]);

  const mutateFn = useCallback(() => {
    mutateRef.current();
  }, []);

  useEffect(() => {
    onMutateReadyRef.current?.(mutateFn);
  }, [mutateFn]);

  useEffect(() => {
    onInterruptCountChange?.(interruptedCount);
  }, [interruptedCount, onInterruptCountChange]);

  const handleThreadSelect = useCallback(
    async (id: string) => {
      await onThreadSelect(id);
      if (isMobile) {
        setOpenMobile(false);
      }
    },
    [isMobile, onThreadSelect, setOpenMobile]
  );

  const handleNewChat = useCallback(async () => {
    await setCurrentThreadId(null);
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [isMobile, setCurrentThreadId, setOpenMobile]);

  return (
    <>
      <SidebarHeader className="flex-col justify-center gap-1 px-3">
        <Button
          variant="ghost"
          size="sm"
          className="h-10 w-full justify-start rounded-[10px] px-3 text-[14px] font-normal text-[#0d0d0d] hover:bg-[#efefec]"
          onClick={handleNewChat}
        >
          <SquarePen className="h-4 w-4" />
          新对话
        </Button>
      </SidebarHeader>

      <div className="border-b border-[#f0f0ee]"></div>

      <SidebarContent>
        <ScrollArea className="h-0 flex-1 pb-3">
          <div className="px-3 pt-3">
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as StatusFilter)}
            >
              <SelectTrigger className="h-9 w-full rounded-[10px] border-0 bg-[#efefec] px-3 text-sm shadow-none hover:bg-[#e6e6e4] data-[placeholder]:text-[#5d5d57]">
                <SelectValue placeholder="All chats" />
              </SelectTrigger>
              <SelectContent align="start" className="bg-white">
                <SelectItem value="all">All chats</SelectItem>
                <SelectSeparator />
                <SelectGroup>
                  <SelectItem value="idle">Idle</SelectItem>
                  <SelectItem value="busy">Busy</SelectItem>
                  <SelectItem value="interrupted">
                    Interrupted ({interruptedCount})
                  </SelectItem>
                  <SelectItem value="error">Error</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {threads.error && <ErrorState message={threads.error.message} />}
          {!threads.error && !threads.data && threads.isLoading && (
            <LoadingState />
          )}
          {!threads.error && !threads.isLoading && isEmpty && <EmptyState />}

          {!threads.error && !isEmpty && (
            <div className="pb-4">
              {(
                Object.keys(GROUP_LABELS) as Array<keyof typeof GROUP_LABELS>
              ).map((group) => {
                const groupThreads = grouped[group];
                if (groupThreads.length === 0) {
                  return null;
                }

                return (
                  <SidebarGroup key={group}>
                    <SidebarGroupLabel>{GROUP_LABELS[group]}</SidebarGroupLabel>

                    <SidebarMenu>
                      {groupThreads.map((thread) => (
                        <SidebarMenuItem key={thread.id}>
                          <SidebarMenuButton
                            isActive={currentThreadId === thread.id}
                            onClick={() => handleThreadSelect(thread.id)}
                            aria-current={currentThreadId === thread.id}
                            className="grid grid-cols-[1fr_auto] gap-2 rounded-[10px] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "mt-0.5 h-2 w-2 flex-shrink-0 rounded-full",
                                    getThreadColor(thread.status)
                                  )}
                                />
                                <h4 className="truncate text-base font-normal text-[#0d0d0d]">
                                  {thread.title}
                                </h4>
                              </div>
                              <p className="mt-0.5 truncate pl-4 text-sm text-[#6e6e68]">
                                {thread.description}
                              </p>
                            </div>

                            <span className="text-xs text-[#6e6e68]">
                              {formatTime(thread.updatedAt)}
                            </span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </SidebarGroup>
                );
              })}

              {!isReachingEnd && (
                <div className="px-4 pt-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => threads.setSize(threads.size + 1)}
                    disabled={isLoadingMore}
                    className="h-10 w-full rounded-xl text-[#5d5d57] hover:bg-[#efefec]"
                  >
                    {isLoadingMore ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading
                      </>
                    ) : (
                      "Show more"
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      </SidebarContent>
    </>
  );
}
