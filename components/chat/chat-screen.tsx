"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Composer } from "@/components/chat/composer";
import { MessageList } from "@/components/chat/message-list";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChatRequestError, type ChatErrorBody, type ChatMessage, type ChatToolUse } from "@/lib/chat";
import {
  getChatSessionSnapshot,
  getChatStorageSnapshot,
  getServerChatStorageSnapshot,
  replaceChatSession,
  subscribeChatSession,
} from "@/lib/chat-storage";
import { streamChat } from "@/lib/chat-stream";
import { getMcpSnapshot, getServerMcpSnapshot, subscribeMcpServers } from "@/lib/mcp-storage";

type ChatScreenProps = {
  model: string;
};

export function ChatScreen({ model }: ChatScreenProps) {
  const storage = useSyncExternalStore(
    subscribeChatSession,
    getChatStorageSnapshot,
    getServerChatStorageSnapshot,
  );
  const session = storage.session;
  const storageBlocked = !storage.ready || (storage.error !== null && session.messages.length === 0);
  const mcp = useSyncExternalStore(subscribeMcpServers, getMcpSnapshot, getServerMcpSnapshot);
  const connected = mcp.servers.filter((server) => server.status === "connected" && server.sessionId);
  const sessionIds = connected.flatMap((server) => (server.sessionId ? [server.sessionId] : []));
  const toolCount = connected.reduce((sum, server) => sum + server.catalog.tools.length, 0);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<ChatErrorBody | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  async function run(history: ChatMessage[]) {
    const runId = ++runRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const assistantId = crypto.randomUUID();

    setError(null);
    setStreaming(true);
    replaceChatSession({
      id: getChatSessionSnapshot().id,
      messages: [...history, { id: assistantId, role: "assistant", content: "" }],
    });

    try {
      await streamChat(
        history.map(({ role, content }) => ({ role, content })),
        {
          signal: controller.signal,
          sessionIds,
          onDelta: (text) => {
            if (runRef.current !== runId) return;
            updateAssistant(assistantId, (message) => ({ ...message, content: message.content + text }));
          },
          onTool: (tool) => {
            if (runRef.current !== runId) return;
            updateAssistant(assistantId, (message) => ({ ...message, tools: upsertTool(message.tools, tool) }));
          },
        },
      );
    } catch (caught) {
      if (runRef.current !== runId || controller.signal.aborted) return;
      const chatError =
        caught instanceof ChatRequestError
          ? caught
          : new ChatRequestError("upstream", "응답을 가져오지 못했습니다. 다시 시도하세요.");
      setError({ code: chatError.code, message: chatError.message });
      const current = getChatSessionSnapshot();
      const last = current.messages.at(-1);
      if (last?.id === assistantId && last.content.length === 0 && !last.tools?.length) {
        replaceChatSession({ id: current.id, messages: current.messages.slice(0, -1) });
      }
    } finally {
      if (runRef.current === runId) setStreaming(false);
    }
  }

  function submit() {
    const text = draft.trim();
    if (!text || streaming || storageBlocked) return;
    const history = [
      ...session.messages,
      { id: crypto.randomUUID(), role: "user" as const, content: text },
    ];
    setDraft("");
    replaceChatSession({ id: session.id || crypto.randomUUID(), messages: history });
    void run(history);
  }

  function stop() {
    runRef.current += 1;
    abortRef.current?.abort();
    setStreaming(false);
    const current = getChatSessionSnapshot();
    const last = current.messages.at(-1);
    if (last?.role === "assistant" && last.content.length === 0 && !last.tools?.length) {
      replaceChatSession({ id: current.id, messages: current.messages.slice(0, -1) });
    }
  }

  function retry() {
    if (streaming) return;
    const history =
      session.messages.at(-1)?.role === "assistant" ? session.messages.slice(0, -1) : session.messages;
    if (history.at(-1)?.role !== "user") return;
    replaceChatSession({ id: session.id, messages: history });
    void run(history);
  }

  function deleteMessage(id: string) {
    const current = getChatSessionSnapshot();
    const last = current.messages.at(-1);
    if (streaming && last?.id === id) {
      runRef.current += 1;
      abortRef.current?.abort();
      setStreaming(false);
    }
    const messages = current.messages.filter((message) => message.id !== id);
    replaceChatSession({ id: current.id, messages });
    if (messages.at(-1)?.role !== "user") setError(null);
  }

  function startNewChat() {
    if (storageBlocked) return;
    runRef.current += 1;
    abortRef.current?.abort();
    setStreaming(false);
    setError(null);
    setDraft("");
    replaceChatSession({ id: crypto.randomUUID(), messages: [] });
  }

  return (
    <section className="flex h-dvh flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="text-base font-semibold">채팅</h1>
            <p className="truncate text-sm text-muted-foreground">
              모델 {model}
              {toolCount > 0 ? ` · MCP 도구 ${toolCount}개` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Link href="/inspector" className={buttonVariants({ variant: "outline" })}>
              인스펙터
            </Link>
            <Button type="button" variant="outline" disabled={storageBlocked} onClick={startNewChat}>
              새 대화
            </Button>
          </div>
        </div>
      </header>
      <p className="border-b px-4 py-2 text-center text-xs text-muted-foreground">
        대화는 이 브라우저의 Supabase 계정에 저장됩니다. 공유 PC에서는 민감한 내용을 남기지 마세요.
      </p>
      {storage.error ? (
        <p className="px-4 py-2 text-center text-sm text-destructive" role="alert">
          {storage.error}
        </p>
      ) : null}
      <MessageList
        messages={session.messages}
        streaming={streaming}
        emptyLabel={storage.ready ? undefined : "대화를 불러오는 중입니다."}
        onDelete={deleteMessage}
      />
      {error ? (
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 pb-2" role="alert">
          <p className="text-sm text-destructive">{error.message}</p>
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            <RotateCcw />
            다시 시도
          </Button>
        </div>
      ) : null}
      <p className="sr-only" role="status">
        {streaming ? "응답을 생성하는 중입니다." : ""}
      </p>
      <div className="border-t">
        <Composer
          value={draft}
          streaming={streaming}
          disabled={storageBlocked}
          onChange={setDraft}
          onSubmit={submit}
          onStop={stop}
        />
      </div>
    </section>
  );
}

function updateAssistant(id: string, map: (message: ChatMessage) => ChatMessage) {
  const current = getChatSessionSnapshot();
  replaceChatSession({
    id: current.id,
    messages: current.messages.map((message) => (message.id === id ? map(message) : message)),
  });
}

function upsertTool(tools: ChatToolUse[] | undefined, tool: ChatToolUse) {
  const list = tools ?? [];
  const index = list.findIndex((item) => item.id === tool.id);
  if (index === -1) return [...list, tool];
  return list.map((item, itemIndex) => (itemIndex === index ? tool : item));
}
