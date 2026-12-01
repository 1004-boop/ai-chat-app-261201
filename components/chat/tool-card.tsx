import { Badge } from "@/components/ui/badge";
import type { ChatToolUse } from "@/lib/chat";

export function ToolCard({ tool }: { tool: ChatToolUse }) {
  const status = tool.status === "running" ? "실행 중" : tool.status === "error" ? "실패" : "완료";
  return (
    <div className="mb-2 rounded-lg border bg-background/70 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate font-medium">{tool.name}</p>
        <Badge variant={tool.status === "error" ? "destructive" : tool.status === "running" ? "secondary" : "outline"}>
          {status}
        </Badge>
      </div>
      <p className="mt-2 text-muted-foreground">매개변수</p>
      <pre className="mt-1 max-h-32 overflow-auto font-mono text-xs whitespace-pre-wrap">
        {JSON.stringify(tool.arguments, null, 2)}
      </pre>
    </div>
  );
}
