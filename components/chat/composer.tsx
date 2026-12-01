"use client";

import { SendHorizontal, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type ComposerProps = {
  value: string;
  streaming: boolean;
  disabled?: boolean;
  placeholder?: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
};

export function Composer({
  value,
  streaming,
  disabled = false,
  placeholder = "메시지를 입력하세요",
  onChange,
  onSubmit,
  onStop,
}: ComposerProps) {
  return (
    <form
      className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!streaming && !disabled) onSubmit();
      }}
    >
      <label className="sr-only" htmlFor="chat-message">
        메시지
      </label>
      <div className="flex items-end gap-2">
        <Textarea
          id="chat-message"
          name="message"
          value={value}
          placeholder={placeholder}
          rows={2}
          disabled={streaming || disabled}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (!streaming && !disabled) onSubmit();
            }
          }}
        />
        {streaming ? (
          <Button type="button" variant="outline" size="icon" aria-label="응답 중지" onClick={onStop}>
            <Square />
          </Button>
        ) : (
          <Button type="submit" size="icon" aria-label="메시지 보내기" disabled={disabled || value.trim().length === 0}>
            <SendHorizontal />
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        / 는 프롬프트 힌트입니다. Enter로 보내고 Shift+Enter로 줄을 바꿉니다.
      </p>
    </form>
  );
}
