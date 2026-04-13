"use client";

import React, {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Assistant, Message } from "@langchain/langgraph-sdk";
import {
  ArrowUp,
  CheckCircle,
  Circle,
  Clock,
  FileIcon,
  Mic,
  Plus,
  Square,
} from "lucide-react";
import { useStickToBottom } from "use-stick-to-bottom";
import { ChatMessage } from "@/app/components/ChatMessage";
import { FilesPopover } from "@/app/components/TasksFilesSidebar";
import type {
  ActionRequest,
  ReviewConfig,
  TodoItem,
  ToolCall,
} from "@/app/types/types";
import { extractStringFromMessageContent } from "@/app/utils/utils";
import { cn } from "@/lib/utils";
import { useChatContext } from "@/providers/ChatProvider";

interface ChatInterfaceProps {
  assistant: Assistant | null;
}

const STARTER_PROMPTS = [
  "Summarize the current project structure",
  "Audit the codebase for frontend risks",
  "Implement a new API integration",
  "Explain how the active graph is wired",
];

const getStatusIcon = (status: TodoItem["status"], className?: string) => {
  switch (status) {
    case "completed":
      return (
        <CheckCircle
          size={16}
          className={cn("text-emerald-600", className)}
        />
      );
    case "in_progress":
      return (
        <Clock
          size={16}
          className={cn("text-amber-500", className)}
        />
      );
    default:
      return (
        <Circle
          size={16}
          className={cn("text-[#9b9b95]", className)}
        />
      );
  }
};

export const ChatInterface = React.memo<ChatInterfaceProps>(({ assistant }) => {
  const [metaOpen, setMetaOpen] = useState<"tasks" | "files" | null>(null);
  const [input, setInput] = useState("");
  const tasksContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { scrollRef, contentRef } = useStickToBottom();

  const {
    stream,
    messages,
    todos,
    files,
    ui,
    setFiles,
    isLoading,
    isThreadLoading,
    interrupt,
    sendMessage,
    stopStream,
    resumeInterrupt,
  } = useChatContext();

  const submitDisabled = isLoading || !assistant;

  const handleSubmit = useCallback(
    (e?: FormEvent) => {
      if (e) {
        e.preventDefault();
      }
      const messageText = input.trim();
      if (!messageText || submitDisabled) {
        return;
      }
      sendMessage(messageText);
      setInput("");
    },
    [input, sendMessage, submitDisabled]
  );

  const handlePromptClick = useCallback(
    (prompt: string) => {
      if (submitDisabled) {
        return;
      }
      sendMessage(prompt);
    },
    [sendMessage, submitDisabled]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (submitDisabled) {
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit, submitDisabled]
  );

  // Auto-resize textarea height
  const adjustTextareaHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 204)}px`;
  }, []);

  useEffect(() => {
    adjustTextareaHeight();
  }, [input, adjustTextareaHeight]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.addEventListener("input", adjustTextareaHeight);
    return () => textarea.removeEventListener("input", adjustTextareaHeight);
  }, [adjustTextareaHeight]);

  const processedMessages = useMemo(() => {
    const messageMap = new Map<
      string,
      { message: Message; toolCalls: ToolCall[] }
    >();

    messages.forEach((message: Message) => {
      if (message.type === "ai") {
        const toolCallsInMessage: Array<{
          id?: string;
          function?: { name?: string; arguments?: unknown };
          name?: string;
          type?: string;
          args?: unknown;
          input?: unknown;
        }> = [];

        if (
          message.additional_kwargs?.tool_calls &&
          Array.isArray(message.additional_kwargs.tool_calls)
        ) {
          toolCallsInMessage.push(...message.additional_kwargs.tool_calls);
        } else if (message.tool_calls && Array.isArray(message.tool_calls)) {
          toolCallsInMessage.push(
            ...message.tool_calls.filter(
              (toolCall: { name?: string }) => toolCall.name !== ""
            )
          );
        } else if (Array.isArray(message.content)) {
          const toolUseBlocks = message.content.filter(
            (block: { type?: string }) => block.type === "tool_use"
          );
          toolCallsInMessage.push(...toolUseBlocks);
        }

        const toolCallsWithStatus = toolCallsInMessage.map((toolCall) => {
          const name =
            toolCall.function?.name ||
            toolCall.name ||
            toolCall.type ||
            "unknown";
          const args =
            toolCall.function?.arguments ||
            toolCall.args ||
            toolCall.input ||
            {};

          return {
            id: toolCall.id || `tool-${Math.random()}`,
            name,
            args,
            status: interrupt ? "interrupted" : ("pending" as const),
          } as ToolCall;
        });

        messageMap.set(message.id!, {
          message,
          toolCalls: toolCallsWithStatus,
        });
        return;
      }

      if (message.type === "tool") {
        const toolCallId = message.tool_call_id;
        if (!toolCallId) {
          return;
        }

        for (const [, data] of messageMap.entries()) {
          const toolCallIndex = data.toolCalls.findIndex(
            (toolCall: ToolCall) => toolCall.id === toolCallId
          );
          if (toolCallIndex === -1) {
            continue;
          }
          data.toolCalls[toolCallIndex] = {
            ...data.toolCalls[toolCallIndex],
            status: "completed" as const,
            result: extractStringFromMessageContent(message),
          };
          break;
        }
        return;
      }

      if (message.type === "human") {
        messageMap.set(message.id!, {
          message,
          toolCalls: [],
        });
      }
    });

    const processedArray = Array.from(messageMap.values());
    return processedArray.map((data, index) => {
      const prevMessage = index > 0 ? processedArray[index - 1].message : null;
      return {
        ...data,
        showAvatar: data.message.type !== prevMessage?.type,
      };
    });
  }, [messages, interrupt]);

  const groupedTodos = {
    in_progress: todos.filter((todo) => todo.status === "in_progress"),
    pending: todos.filter((todo) => todo.status === "pending"),
    completed: todos.filter((todo) => todo.status === "completed"),
  };

  const hasTasks = todos.length > 0;
  const hasFiles = Object.keys(files).length > 0;
  const hasMessages = processedMessages.length > 0;

  const actionRequestsMap: Map<string, ActionRequest> | null = useMemo(() => {
    const actionRequests =
      interrupt?.value && (interrupt.value as any)["action_requests"];
    if (!actionRequests) {
      return new Map<string, ActionRequest>();
    }
    return new Map(
      actionRequests.map((item: ActionRequest) => [item.name, item])
    );
  }, [interrupt]);

  const reviewConfigsMap: Map<string, ReviewConfig> | null = useMemo(() => {
    const reviewConfigs =
      interrupt?.value && (interrupt.value as any)["review_configs"];
    if (!reviewConfigs) {
      return new Map<string, ReviewConfig>();
    }
    return new Map(
      reviewConfigs.map((item: ReviewConfig) => [item.actionName, item])
    );
  }, [interrupt]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#ffffff]">
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <div
          ref={contentRef}
          className="mx-auto flex min-h-full w-full max-w-[960px] flex-col px-5 pb-6 pt-4 md:px-8"
        >
          {isThreadLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm text-[#6e6e68]">Loading conversation...</p>
            </div>
          ) : !hasMessages ? (
            <div className="flex flex-1 flex-col items-center justify-center pb-16 pt-8 text-center">
              <div className="max-w-[640px]">
                <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0d0d0d] md:text-5xl">
                  What&apos;s on the agenda today?
                </h1>
                <p className="mt-4 text-sm leading-6 text-[#6e6e68] md:text-base">
                  Keep the existing DeepAgent workflow, but present it in a much
                  closer ChatGPT shell.
                </p>
              </div>

              <div className="mt-10 grid w-full max-w-[720px] grid-cols-1 gap-3 md:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handlePromptClick(prompt)}
                    className="rounded-[22px] border border-[#ececeb] bg-[#fafaf9] px-5 py-4 text-left text-base text-[#292927] transition hover:border-[#d8d8d4] hover:bg-[#f4f4f2]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {processedMessages.map((data, index) => {
                const messageUi = ui?.filter(
                  (item: any) => item.metadata?.message_id === data.message.id
                );
                const isLastMessage = index === processedMessages.length - 1;
                const lastAiMessage = processedMessages
                  .filter((d) => d.message.type === "ai")
                  .pop();
                const isLastAiMessage =
                  isLastMessage && lastAiMessage?.message.type === "ai";
                const lastAiHasContent =
                  lastAiMessage &&
                  extractStringFromMessageContent(lastAiMessage.message);
                const isStreaming =
                  isLoading &&
                  isLastAiMessage &&
                  !lastAiHasContent &&
                  !interrupt;

                return (
                  <ChatMessage
                    key={data.message.id}
                    message={data.message}
                    toolCalls={data.toolCalls}
                    isLoading={isLoading}
                    isStreaming={isStreaming}
                    actionRequestsMap={
                      isLastMessage ? actionRequestsMap : undefined
                    }
                    reviewConfigsMap={
                      isLastMessage ? reviewConfigsMap : undefined
                    }
                    ui={messageUi}
                    stream={stream}
                    onResumeInterrupt={resumeInterrupt}
                    graphId={assistant?.graph_id}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-transparent px-5 pb-4 md:px-8 md:pb-2">
        <div className="mx-auto w-full max-w-[960px]">
          {(hasTasks || hasFiles) && (
            <div className="mb-3 overflow-hidden rounded-[24px] border border-[#ececeb] bg-[#fafaf9]">
              {!metaOpen && (
                <div className="grid grid-cols-[1fr_auto] items-center gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setMetaOpen((prev) => (prev === "tasks" ? null : "tasks"))
                    }
                    className="flex min-w-0 items-center gap-3 text-left"
                  >
                    {getStatusIcon(
                      groupedTodos.in_progress[0]?.status ||
                        (groupedTodos.pending.length > 0
                          ? "pending"
                          : "completed")
                    )}
                    <span className="truncate text-sm text-[#292927]">
                      {hasTasks
                        ? `${groupedTodos.completed.length}/${todos.length} tasks completed`
                        : "No tasks"}
                    </span>
                  </button>
                  {hasFiles && (
                    <button
                      type="button"
                      onClick={() =>
                        setMetaOpen((prev) =>
                          prev === "files" ? null : "files"
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#292927] ring-1 ring-[#e7e7e3]"
                    >
                      <FileIcon className="h-3.5 w-3.5" />
                      Files
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0d0d0d] px-1 text-[11px] text-white">
                        {Object.keys(files).length}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {metaOpen && (
                <>
                  <div className="flex items-center gap-2 border-b border-[#ececeb] px-4 py-3 text-sm">
                    {hasTasks && (
                      <button
                        type="button"
                        className={cn(
                          "rounded-full px-3 py-1.5",
                          metaOpen === "tasks"
                            ? "bg-white text-[#0d0d0d] ring-1 ring-[#e7e7e3]"
                            : "text-[#6e6e68]"
                        )}
                        onClick={() => setMetaOpen("tasks")}
                      >
                        Tasks
                      </button>
                    )}
                    {hasFiles && (
                      <button
                        type="button"
                        className={cn(
                          "rounded-full px-3 py-1.5",
                          metaOpen === "files"
                            ? "bg-white text-[#0d0d0d] ring-1 ring-[#e7e7e3]"
                            : "text-[#6e6e68]"
                        )}
                        onClick={() => setMetaOpen("files")}
                      >
                        Files
                      </button>
                    )}
                    <button
                      type="button"
                      className="ml-auto text-xs text-[#6e6e68]"
                      onClick={() => setMetaOpen(null)}
                    >
                      Close
                    </button>
                  </div>

                  <div
                    ref={tasksContainerRef}
                    className="px-4 py-4"
                  >
                    {metaOpen === "tasks" &&
                      Object.entries(groupedTodos)
                        .filter(([_, items]) => items.length > 0)
                        .map(([status, items]) => (
                          <div
                            key={status}
                            className="mb-4"
                          >
                            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8a8a84]">
                              {
                                {
                                  pending: "Pending",
                                  in_progress: "In Progress",
                                  completed: "Completed",
                                }[status]
                              }
                            </h3>
                            <div className="space-y-2">
                              {items.map((todo, index) => (
                                <div
                                  key={`${status}_${todo.id}_${index}`}
                                  className="grid grid-cols-[auto_1fr] gap-3 rounded-2xl bg-white px-3 py-2 ring-1 ring-[#efefec]"
                                >
                                  {getStatusIcon(todo.status, "mt-0.5")}
                                  <span className="text-sm text-[#292927]">
                                    {todo.content}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}

                    {metaOpen === "files" && (
                      <FilesPopover
                        files={files}
                        setFiles={setFiles}
                        editDisabled={
                          isLoading === true || interrupt !== undefined
                        }
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="overflow-visible rounded-[24px] border border-[#e7e7e3] bg-[#fafaf9] shadow-none"
          >
            <div className="flex items-end gap-2 px-3 py-2">
              <div className="flex shrink-0 items-center text-[#6e6e68]">
                <button
                  type="button"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#1f1f1c] transition hover:bg-[#f3f3f1]"
                >
                  <Plus
                    className="h-5 w-5"
                    strokeWidth={2}
                  />
                </button>
              </div>

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  isLoading ? "DeepAgent is working..." : "有问题，尽管问"
                }
                className="field-sizing-content max-h-[204px] min-h-[1.5rem] flex-1 resize-none border-0 bg-transparent py-1 px-3 text-body leading-normal text-[#0d0d0d] outline-none placeholder:text-[#6e6e68] overflow-visible"
                rows={1}
              />

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#1f1f1c] transition hover:bg-[#f3f3f1]"
                >
                  <Mic
                    className="h-5 w-5"
                    strokeWidth={1.9}
                  />
                </button>

                <button
                  type={isLoading ? "button" : "submit"}
                  onClick={isLoading ? stopStream : undefined}
                  disabled={!isLoading && submitDisabled}
                  className={cn(
                    "inline-flex h-9 w-9 items-center justify-center rounded-full transition",
                    isLoading
                      ? "bg-[#ef4444] text-white hover:bg-[#dc2626]"
                      : "bg-transparent text-[#1f1f1c] hover:bg-[#f3f3f1] disabled:opacity-50"
                  )}
                >
                  {isLoading ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <ArrowUp
                      className="h-[18px] w-[18px]"
                      strokeWidth={2.5}
                    />
                  )}
                </button>
              </div>
            </div>
          </form>

          <p className="mt-2.5 text-center text-xs text-[#8a8a84]">
            DeepAgent can make mistakes. Check important info.
          </p>
        </div>
      </div>
    </div>
  );
});

ChatInterface.displayName = "ChatInterface";
