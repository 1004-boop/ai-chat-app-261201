"use client";

import { useState, type FormEvent } from "react";
import { KeyValueFields } from "@/components/inspector/key-value-fields";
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
import { cn } from "cn";
import {
  configFromForm,
  transportLabel,
  validateServerForm,
  type InspectorServer,
  type McpServerConfig,
  type McpTransport,
  type ServerFormValues,
} from "@/lib/mcp-inspector";

type ServerFormDialogProps = {
  mode: "add" | "edit";
  initial: ServerFormValues;
  servers: InspectorServer[];
  editingId?: string;
  onOpenChange: (open: boolean) => void;
  onSave: (config: McpServerConfig) => void;
};

const TRANSPORTS: McpTransport[] = ["stdio", "streamable-http"];

export function ServerFormDialog({
  mode,
  initial,
  servers,
  editingId,
  onOpenChange,
  onSave,
}: ServerFormDialogProps) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = validateServerForm(values, servers, editingId);
    if (message) {
      setError(message);
      return;
    }
    onSave(configFromForm(values, editingId ?? crypto.randomUUID()));
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>{mode === "add" ? "서버 추가" : "서버 수정"}</DialogTitle>
          <DialogDescription>
            STDIO는 로컬 명령, Streamable HTTP는 URL로 연결합니다. 비밀 값은 넣지 마세요.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mcp-server-name">이름</Label>
            <Input
              id="mcp-server-name"
              value={values.name}
              placeholder="filesystem"
              onChange={(event) => setValues({ ...values, name: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium" id="mcp-transport-label">
              Transport
            </span>
            <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-labelledby="mcp-transport-label">
              {TRANSPORTS.map((transport) => (
                <Button
                  key={transport}
                  type="button"
                  variant="ghost"
                  className={cn("flex-1", values.transport === transport && "bg-background shadow-sm")}
                  aria-pressed={values.transport === transport}
                  onClick={() => setValues({ ...values, transport })}
                >
                  {transportLabel(transport)}
                </Button>
              ))}
            </div>
          </div>
          {values.transport === "stdio" ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mcp-command">명령</Label>
                <Input
                  id="mcp-command"
                  value={values.command}
                  placeholder="npx"
                  spellCheck={false}
                  onChange={(event) => setValues({ ...values, command: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mcp-args">인수</Label>
                <Textarea
                  id="mcp-args"
                  value={values.argsText}
                  rows={4}
                  spellCheck={false}
                  className="font-mono"
                  placeholder={"-y\n@modelcontextprotocol/server-filesystem\n."}
                  onChange={(event) => setValues({ ...values, argsText: event.target.value })}
                />
                <p className="text-xs text-muted-foreground">한 줄에 인수 하나를 적습니다.</p>
              </div>
              <KeyValueFields
                legend="환경 변수"
                pairs={values.env}
                keyPlaceholder="LOG_LEVEL"
                valuePlaceholder="info"
                onChange={(env) => setValues({ ...values, env })}
              />
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="mcp-url">URL</Label>
                <Input
                  id="mcp-url"
                  type="url"
                  value={values.url}
                  placeholder="https://example.com/mcp"
                  spellCheck={false}
                  onChange={(event) => setValues({ ...values, url: event.target.value })}
                />
              </div>
              <KeyValueFields
                legend="헤더"
                pairs={values.headers}
                keyPlaceholder="X-Workspace"
                valuePlaceholder="demo"
                onChange={(headers) => setValues({ ...values, headers })}
              />
            </>
          )}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit">{mode === "add" ? "추가" : "저장"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
