"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { CapabilityBrowser } from "@/components/inspector/capability-browser";
import { ConfigImportDialog } from "@/components/inspector/config-import-dialog";
import { ServerFormDialog } from "@/components/inspector/server-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { McpApiError, connectMcpSession, disconnectMcpSession } from "@/lib/mcp-inspector-api";
import {
  EMPTY_CATALOG,
  asDisconnected,
  emptyServerForm,
  exportConfig,
  formFromServer,
  importConfig,
  serverSummary,
  transportLabel,
  type InspectorServer,
  type McpConnectionStatus,
  type McpServerConfig,
} from "@/lib/mcp-inspector";
import { getMcpSnapshot, getServerMcpSnapshot, replaceMcpServers, subscribeMcpServers } from "@/lib/mcp-storage";

type FormState = { mode: "add" } | { mode: "edit"; serverId: string };

export function InspectorScreen() {
  const state = useSyncExternalStore(subscribeMcpServers, getMcpSnapshot, getServerMcpSnapshot);
  const [form, setForm] = useState<FormState | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const aborts = useRef(new Map<string, AbortController>());
  const selected = state.servers.find((server) => server.id === state.selectedId) ?? null;
  const storageBlocked = !state.ready || (state.error !== null && state.servers.length === 0);
  const editing = form?.mode === "edit" ? state.servers.find((server) => server.id === form.serverId) : undefined;

  useEffect(() => {
    const closeAll = () => {
      for (const controller of aborts.current.values()) controller.abort();
      aborts.current.clear();
      const current = getMcpSnapshot();
      const servers = current.servers.map((server) => {
        if (server.sessionId) disconnectMcpSession(server.sessionId);
        if (server.status === "disconnected" && !server.sessionId) return server;
        return { ...server, status: "disconnected" as const, sessionId: null, catalog: EMPTY_CATALOG, error: null };
      });
      if (servers.some((server, index) => server !== current.servers[index])) {
        replaceMcpServers(servers, current.selectedId);
      }
    };
    window.addEventListener("pagehide", closeAll);
    return () => window.removeEventListener("pagehide", closeAll);
  }, []);

  function save(config: McpServerConfig) {
    const current = getMcpSnapshot();
    const previous = current.servers.find((server) => server.id === config.id);
    if (previous) release(previous);
    const next = asDisconnected(config);
    const servers = previous
      ? current.servers.map((server) => (server.id === config.id ? next : server))
      : [...current.servers, next];
    replaceMcpServers(servers, config.id);
    setForm(null);
  }

  function remove(id: string) {
    const current = getMcpSnapshot();
    const previous = current.servers.find((server) => server.id === id);
    if (previous) release(previous);
    const servers = current.servers.filter((server) => server.id !== id);
    replaceMcpServers(servers, current.selectedId === id ? (servers[0]?.id ?? null) : current.selectedId);
  }

  function applyImport(text: string) {
    const result = importConfig(text);
    if (!result.ok) return result.error;
    for (const server of getMcpSnapshot().servers) release(server);
    const servers = result.servers.map(asDisconnected);
    replaceMcpServers(servers, servers[0]?.id ?? null);
    setImportOpen(false);
    return null;
  }

  function release(server: InspectorServer) {
    aborts.current.get(server.id)?.abort();
    aborts.current.delete(server.id);
    if (server.sessionId) disconnectMcpSession(server.sessionId);
  }

  function patch(id: string, next: Partial<InspectorServer>) {
    const current = getMcpSnapshot();
    replaceMcpServers(
      current.servers.map((server) => (server.id === id ? { ...server, ...next } : server)),
      current.selectedId,
    );
  }

  async function connect(server: InspectorServer) {
    if (server.status === "connecting") return;
    release(server);
    const controller = new AbortController();
    aborts.current.set(server.id, controller);
    patch(server.id, { status: "connecting", sessionId: null, catalog: EMPTY_CATALOG, error: null });
    try {
      const result = await connectMcpSession(server, controller.signal);
      if (controller.signal.aborted) return;
      patch(server.id, {
        status: "connected",
        sessionId: result.sessionId,
        catalog: { tools: result.tools, resources: result.resources, prompts: result.prompts },
        error: null,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof McpApiError ? error.message : "서버에 연결하지 못했습니다. 다시 시도하세요.";
      patch(server.id, { status: "error", sessionId: null, catalog: EMPTY_CATALOG, error: message });
    } finally {
      if (aborts.current.get(server.id) === controller) aborts.current.delete(server.id);
    }
  }

  function disconnect(server: InspectorServer) {
    release(server);
    patch(server.id, { status: "disconnected", sessionId: null, catalog: EMPTY_CATALOG, error: null });
  }

  function download() {
    const blob = new Blob([exportConfig(getMcpSnapshot().servers)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mcp.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="text-base font-semibold">MCP Inspector</h1>
            <p className="text-sm text-muted-foreground">서버를 추가하고 Tools, Resources, Prompts를 시험합니다.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={storageBlocked} onClick={() => setImportOpen(true)}>
              가져오기
            </Button>
            <Button type="button" variant="outline" onClick={download}>
              내보내기
            </Button>
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              채팅
            </Link>
            <SignOutButton />
          </div>
        </div>
      </header>
      <p className="border-b px-4 py-2 text-center text-xs text-muted-foreground">
        서버 이름, 명령, URL은 로그인한 계정에 저장됩니다. 환경 변수와 헤더는 저장되지 않습니다. 공유 PC에서는
        명령, URL, 환경 변수, 헤더를 입력하지 마세요.
      </p>
      {state.error ? (
        <p className="px-4 py-2 text-center text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="flex max-h-56 min-h-0 shrink-0 flex-col gap-3 overflow-auto border-b p-4 lg:max-h-none lg:w-72 lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium">서버</h2>
            <Button type="button" size="sm" disabled={storageBlocked} onClick={() => setForm({ mode: "add" })}>
              서버 추가
            </Button>
          </div>
          {!state.ready ? (
            <p className="text-sm text-muted-foreground">서버 목록을 불러오는 중입니다.</p>
          ) : state.error && state.servers.length === 0 ? (
            <p className="text-sm text-muted-foreground">서버 목록을 불러오지 못했습니다.</p>
          ) : state.servers.length === 0 ? (
            <p className="text-sm text-muted-foreground">아직 서버가 없습니다.</p>
          ) : (
            <ul className="flex flex-col gap-2 overflow-auto" aria-label="MCP 서버">
              {state.servers.map((server) => {
                const active = server.id === selected?.id;
                return (
                  <li key={server.id}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "flex w-full flex-col gap-1 rounded-lg border px-3 py-2 text-left",
                        active ? "border-foreground/30 bg-muted" : "hover:bg-muted/60",
                      )}
                      onClick={() => replaceMcpServers(getMcpSnapshot().servers, server.id)}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{server.name}</span>
                        <Badge variant={server.status === "connected" ? "default" : server.status === "error" ? "destructive" : "secondary"}>
                          {statusLabel(server.status)}
                        </Badge>
                      </span>
                      <span className="text-xs text-muted-foreground">{transportLabel(server.transport)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
        {selected ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">{selected.name}</h2>
                  <Badge variant="outline">{transportLabel(selected.transport)}</Badge>
                </div>
                <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{serverSummary(selected)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {selected.status === "connected" ? (
                  <Button type="button" variant="outline" onClick={() => disconnect(selected)}>
                    연결 해제
                  </Button>
                ) : (
                  <Button type="button" disabled={selected.status === "connecting"} onClick={() => void connect(selected)}>
                    {selected.status === "connecting" ? "연결 중" : "연결"}
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => setForm({ mode: "edit", serverId: selected.id })}>
                  수정
                </Button>
                <Button type="button" variant="destructive" onClick={() => remove(selected.id)}>
                  삭제
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="text-sm text-muted-foreground">{detailNotice(selected)}</p>
              {selected.status === "error" ? (
                <Button type="button" variant="outline" size="sm" onClick={() => void connect(selected)}>
                  <RotateCcw />
                  다시 시도
                </Button>
              ) : null}
            </div>
            {selected.error ? (
              <p className="px-4 pb-3 text-sm text-destructive" role="alert">
                {selected.error}
              </p>
            ) : null}
            <p className="sr-only" role="status">
              {selected.status === "connecting" ? "서버에 연결하는 중입니다." : ""}
            </p>
            <CapabilityBrowser
              key={`${selected.id}:${selected.sessionId ?? "off"}`}
              catalog={selected.catalog}
              connected={selected.status === "connected" && selected.sessionId !== null}
              sessionId={selected.sessionId}
            />
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-center">
            <div className="max-w-sm">
              <h2 className="text-base font-semibold">
                {!state.ready
                  ? "서버 목록을 불러오는 중입니다"
                  : state.error
                    ? "서버 목록을 불러오지 못했습니다"
                    : "서버를 선택하세요"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                왼쪽에서 서버를 고르거나 새로 추가하면 Tools, Resources, Prompts를 볼 수 있습니다.
              </p>
            </div>
          </div>
        )}
      </div>
      {form ? (
        <ServerFormDialog
          key={form.mode === "edit" ? form.serverId : "add"}
          mode={form.mode}
          initial={editing ? formFromServer(editing) : emptyServerForm()}
          servers={state.servers}
          editingId={editing?.id}
          onOpenChange={(open) => {
            if (!open) setForm(null);
          }}
          onSave={save}
        />
      ) : null}
      {importOpen ? (
        <ConfigImportDialog
          onOpenChange={(open) => {
            if (!open) setImportOpen(false);
          }}
          onImport={applyImport}
        />
      ) : null}
    </section>
  );
}

function statusLabel(status: McpConnectionStatus) {
  if (status === "connected") return "연결됨";
  if (status === "connecting") return "연결 중";
  if (status === "error") return "실패";
  return "연결 안 됨";
}

function detailNotice(server: InspectorServer) {
  if (server.status === "connecting") return "서버에 연결하는 중입니다.";
  if (server.status === "connected") return "연결되었습니다. 실행, 읽기, 가져오기는 이 서버에 요청합니다.";
  if (server.status === "error") return "연결하지 못했습니다.";
  return "연결하면 Tools, Resources, Prompts를 이 화면에서 시험할 수 있습니다.";
}
