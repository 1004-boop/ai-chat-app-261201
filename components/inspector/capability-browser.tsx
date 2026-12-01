"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { McpApiError, callMcpTool, getMcpPrompt, readMcpResource } from "@/lib/mcp-inspector-api";
import {
  exampleArguments,
  type McpCatalog,
  type McpPromptPreview,
  type McpResourcePreview,
  type McpToolPreview,
} from "@/lib/mcp-inspector";

type CapabilityBrowserProps = {
  catalog: McpCatalog;
  connected: boolean;
  sessionId: string | null;
};

export function CapabilityBrowser({ catalog, connected, sessionId }: CapabilityBrowserProps) {
  return (
    <Tabs defaultValue="tools" className="min-h-0 flex-1 px-4 pb-4">
      <TabsList>
        <TabsTrigger value="tools">Tools {catalog.tools.length}</TabsTrigger>
        <TabsTrigger value="resources">Resources {catalog.resources.length}</TabsTrigger>
        <TabsTrigger value="prompts">Prompts {catalog.prompts.length}</TabsTrigger>
      </TabsList>
      <TabsContent value="tools" className="min-h-0">
        <ToolPanel tools={catalog.tools} connected={connected} sessionId={sessionId} />
      </TabsContent>
      <TabsContent value="resources" className="min-h-0">
        <ResourcePanel resources={catalog.resources} connected={connected} sessionId={sessionId} />
      </TabsContent>
      <TabsContent value="prompts" className="min-h-0">
        <PromptPanel prompts={catalog.prompts} connected={connected} sessionId={sessionId} />
      </TabsContent>
    </Tabs>
  );
}

function ToolPanel({
  tools,
  connected,
  sessionId,
}: {
  tools: McpToolPreview[];
  connected: boolean;
  sessionId: string | null;
}) {
  const [name, setName] = useState(tools[0]?.name ?? "");
  const selected = tools.find((tool) => tool.name === name) ?? tools[0];
  const [argsText, setArgsText] = useState(selected ? exampleArguments(selected.inputSchema) : "{}");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  if (!connected || !sessionId || !selected) return <EmptyCapability connected={connected} />;
  const activeId = sessionId;
  const current = selected;

  function select(tool: McpToolPreview) {
    setName(tool.name);
    setArgsText(exampleArguments(tool.inputSchema));
    setError(null);
    setResult(null);
    setFailed(false);
  }

  async function run() {
    const parsed = parseObject(argsText);
    if (!parsed.ok) {
      setError(parsed.error);
      setResult(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const response = await callMcpTool(activeId, current.name, parsed.value, controller.signal);
      if (controller.signal.aborted) return;
      setFailed(response.isError);
      setResult(JSON.stringify(response, null, 2));
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(messageFrom(caught, "도구를 실행하지 못했습니다. 다시 시도하세요."));
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="grid min-h-0 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ItemList label="도구">
        {tools.map((tool) => (
          <ItemButton key={tool.name} pressed={tool.name === selected.name} title={tool.name} detail={tool.description} onClick={() => select(tool)} />
        ))}
      </ItemList>
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h3 className="font-medium">{selected.name}</h3>
          <p className="text-sm text-muted-foreground">{selected.description}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">입력 스키마</span>
          <pre className="max-h-36 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap">
            {JSON.stringify(selected.inputSchema, null, 2)}
          </pre>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tool-arguments">인자 JSON</Label>
          <Textarea
            id="tool-arguments"
            value={argsText}
            rows={5}
            spellCheck={false}
            className="font-mono"
            disabled={pending}
            onChange={(event) => setArgsText(event.target.value)}
          />
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <Button type="button" className="self-start" disabled={pending} onClick={() => void run()}>
          {pending ? "실행 중" : "실행"}
        </Button>
        {result ? <ResultView title={failed ? "도구 오류" : "결과"} body={result} failed={failed} /> : null}
      </div>
    </div>
  );
}

function ResourcePanel({
  resources,
  connected,
  sessionId,
}: {
  resources: McpResourcePreview[];
  connected: boolean;
  sessionId: string | null;
}) {
  const [uri, setUri] = useState(resources[0]?.uri ?? "");
  const selected = resources.find((resource) => resource.uri === uri) ?? resources[0];
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  if (!connected || !sessionId || !selected) return <EmptyCapability connected={connected} />;
  const activeId = sessionId;
  const current = selected;

  async function read() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const response = await readMcpResource(activeId, current.uri, controller.signal);
      if (controller.signal.aborted) return;
      setResult(JSON.stringify(response, null, 2));
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(messageFrom(caught, "리소스를 읽지 못했습니다. 다시 시도하세요."));
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="grid min-h-0 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ItemList label="리소스">
        {resources.map((resource) => (
          <ItemButton
            key={resource.uri}
            pressed={resource.uri === selected.uri}
            title={resource.name}
            detail={resource.uri}
            onClick={() => {
              setUri(resource.uri);
              setError(null);
              setResult(null);
            }}
          />
        ))}
      </ItemList>
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h3 className="font-medium">{selected.name}</h3>
          <p className="text-sm text-muted-foreground">{selected.description}</p>
          <p className="mt-1 font-mono text-xs text-muted-foreground">{selected.mimeType}</p>
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <Button type="button" className="self-start" disabled={pending} onClick={() => void read()}>
          {pending ? "읽는 중" : "읽기"}
        </Button>
        {result ? <ResultView title="결과" body={result} /> : null}
      </div>
    </div>
  );
}

function PromptPanel({
  prompts,
  connected,
  sessionId,
}: {
  prompts: McpPromptPreview[];
  connected: boolean;
  sessionId: string | null;
}) {
  const [name, setName] = useState(prompts[0]?.name ?? "");
  const selected = prompts.find((prompt) => prompt.name === name) ?? prompts[0];
  const [fields, setFields] = useState<Record<string, string>>(() => fieldsFor(prompts[0]));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  if (!connected || !sessionId || !selected) return <EmptyCapability connected={connected} />;
  const activeId = sessionId;
  const current = selected;

  function select(prompt: McpPromptPreview) {
    setName(prompt.name);
    setFields(fieldsFor(prompt));
    setError(null);
    setResult(null);
  }

  async function load() {
    const missing = current.arguments.find((argument) => argument.required && !fields[argument.name]?.trim());
    if (missing) {
      setError(`${missing.name} 값을 입력하세요.`);
      setResult(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const response = await getMcpPrompt(activeId, current.name, fields, controller.signal);
      if (controller.signal.aborted) return;
      setResult(JSON.stringify(response, null, 2));
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(messageFrom(caught, "프롬프트를 가져오지 못했습니다. 다시 시도하세요."));
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="grid min-h-0 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ItemList label="프롬프트">
        {prompts.map((prompt) => (
          <ItemButton key={prompt.name} pressed={prompt.name === selected.name} title={prompt.name} detail={prompt.description} onClick={() => select(prompt)} />
        ))}
      </ItemList>
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h3 className="font-medium">{selected.name}</h3>
          <p className="text-sm text-muted-foreground">{selected.description}</p>
        </div>
        {selected.arguments.map((argument) => (
          <div key={argument.name} className="flex flex-col gap-1.5">
            <Label htmlFor={`prompt-${selected.name}-${argument.name}`}>
              {argument.name}
              {argument.required ? <span className="text-destructive"> *</span> : null}
            </Label>
            <Input
              id={`prompt-${selected.name}-${argument.name}`}
              value={fields[argument.name] ?? ""}
              placeholder={argument.description}
              disabled={pending}
              onChange={(event) => setFields({ ...fields, [argument.name]: event.target.value })}
            />
          </div>
        ))}
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <Button type="button" className="self-start" disabled={pending} onClick={() => void load()}>
          {pending ? "가져오는 중" : "가져오기"}
        </Button>
        {result ? <ResultView title="결과" body={result} /> : null}
      </div>
    </div>
  );
}

function EmptyCapability({ connected }: { connected: boolean }) {
  const message = connected
    ? "표시할 항목이 없습니다."
    : "연결하면 이 자리에서 항목을 고르고 시험할 수 있습니다.";
  return <p className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{message}</p>;
}

function ItemList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <h3 className="text-sm font-medium">{label}</h3>
      <div className="flex max-h-80 flex-col gap-2 overflow-auto lg:max-h-[calc(100dvh-18rem)]">{children}</div>
    </div>
  );
}

function ItemButton({
  pressed,
  title,
  detail,
  onClick,
}: {
  pressed: boolean;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn("rounded-lg border px-3 py-2 text-left", pressed ? "border-foreground/30 bg-muted" : "hover:bg-muted/60")}
      onClick={onClick}
    >
      <span className="block truncate text-sm font-medium">{title}</span>
      <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{detail}</span>
    </button>
  );
}

function ResultView({ title, body, failed = false }: { title: string; body: string; failed?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5" role="status">
      <p className={cn("text-sm font-medium", failed && "text-destructive")}>{title}</p>
      <pre className="max-h-48 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap">{body}</pre>
    </div>
  );
}

function fieldsFor(prompt: McpPromptPreview | undefined) {
  return Object.fromEntries((prompt?.arguments ?? []).map((argument) => [argument.name, ""]));
}

function parseObject(text: string): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const source = text.trim() || "{}";
  try {
    const value: unknown = JSON.parse(source);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "인자는 JSON 객체여야 합니다." };
    return { ok: true, value: value as Record<string, unknown> };
  } catch {
    return { ok: false, error: "JSON 형식이 아닙니다." };
  }
}

function messageFrom(error: unknown, fallback: string) {
  return error instanceof McpApiError ? error.message : fallback;
}
