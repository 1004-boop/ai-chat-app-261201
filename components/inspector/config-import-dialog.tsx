"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const PLACEHOLDER = `{
  "mcpServers": {
    "filesystem": {
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]
    },
    "remote": {
      "transport": "streamable-http",
      "url": "https://example.com/mcp"
    }
  }
}`;

type ConfigImportDialogProps = {
  onOpenChange: (open: boolean) => void;
  onImport: (text: string) => string | null;
};

export function ConfigImportDialog({ onOpenChange, onImport }: ConfigImportDialogProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setText(await file.text());
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = onImport(text);
    if (message) setError(message);
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>설정 가져오기</DialogTitle>
          <DialogDescription>
            mcpServers 객체가 있는 JSON을 붙여 넣거나 파일을 고르세요. 가져오면 현재 목록이 그 내용으로 바뀝니다.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mcp-config-file">JSON 파일</Label>
            <Input id="mcp-config-file" type="file" accept="application/json,.json" onChange={loadFile} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mcp-config-json">설정 JSON</Label>
            <Textarea
              id="mcp-config-json"
              value={text}
              rows={12}
              spellCheck={false}
              className="min-h-48 font-mono"
              placeholder={PLACEHOLDER}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit">가져오기</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
