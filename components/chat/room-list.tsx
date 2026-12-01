"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatRoom } from "@/lib/chat-storage";
import { cn } from "cn";

type RoomListProps = {
  rooms: ChatRoom[];
  activeId: string;
  disabled: boolean;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
};

export function RoomList({ rooms, activeId, disabled, onCreate, onSelect, onDelete }: RoomListProps) {
  return (
    <aside className="flex max-h-48 shrink-0 flex-col gap-3 border-b p-3 md:max-h-none md:w-64 md:border-r md:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">채팅방</h2>
        <Button type="button" size="sm" disabled={disabled} onClick={onCreate}>
          새 대화
        </Button>
      </div>
      {rooms.length === 0 ? (
        <p className="text-sm text-muted-foreground">채팅방이 없습니다.</p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-auto" aria-label="채팅방 목록">
          {rooms.map((room) => {
            const active = room.id === activeId;
            return (
              <li key={room.id} className={cn("flex items-center gap-1 rounded-lg", active && "bg-muted")}>
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-sm"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(room.id)}
                >
                  {room.title}
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`${room.title} 삭제`}
                  onClick={() => onDelete(room.id)}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
