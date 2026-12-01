"use client";

import { useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import { MarkdownMessage } from "@/components/chat/markdown-message";
import { ToolCard } from "@/components/chat/tool-card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "cn";
import type { ChatMessage } from "@/lib/chat";

type MessageListProps = {
  messages: ChatMessage[];
  streaming: boolean;
  emptyLabel?: string;
  onDelete: (id: string) => void;
};

export function MessageList({
  messages,
  streaming,
  emptyLabel = "메시지를 보내면 이 자리에 대화가 쌓입니다.",
  onDelete,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming]);

  return (
    <ScrollArea className="min-h-0 flex-1 bg-linear-to-b from-chat-from via-chat-via to-chat-to">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-4 bg-linear-to-b from-chat-from via-chat-via to-chat-to px-4 py-6">
        {messages.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
        ) : (
          <ol className="flex flex-col gap-4" aria-label="대화" role="log">
            {messages.map((message, index) => {
              const pending =
                streaming && index === messages.length - 1 && message.role === "assistant";
              return (
                <li
                  key={message.id}
                  className={cn(
                    "flex items-start gap-1",
                    message.role === "user" ? "justify-end" : "justify-start",
                  )}
                >
                  {message.role === "user" ? (
                    <DeleteMessageButton label="내 메시지 삭제" onClick={() => onDelete(message.id)} />
                  ) : null}
                  <article
                    className={cn(
                      "max-w-[85%] rounded-lg px-3 py-2 text-sm break-words",
                      message.role === "user"
                        ? "bg-primary text-primary-foreground whitespace-pre-wrap"
                        : "bg-assistant text-assistant-foreground",
                    )}
                  >
                    <h2 className="sr-only">{message.role === "user" ? "나" : "AI"}</h2>
                    {message.tools?.map((tool) => <ToolCard key={tool.id} tool={tool} />)}
                    {message.role === "assistant" && message.content ? (
                      <MarkdownMessage content={message.content} />
                    ) : message.content ? (
                      message.content
                    ) : pending ? (
                      message.tools?.length ? "도구 결과를 바탕으로 답변을 작성하고 있습니다." : "응답을 준비하고 있습니다."
                    ) : null}
                  </article>
                  {message.role === "assistant" ? (
                    <DeleteMessageButton label="AI 메시지 삭제" onClick={() => onDelete(message.id)} />
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
        <div ref={endRef} />
      </div>
    </ScrollArea>
  );
}

function DeleteMessageButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="icon-xs" aria-label={label} onClick={onClick}>
      <Trash2 />
    </Button>
  );
}
