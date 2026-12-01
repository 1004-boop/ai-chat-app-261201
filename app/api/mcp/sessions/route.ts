import { readSessionConfig } from "@/lib/mcp-inspector";
import { openMcpSession } from "@/lib/mcp-session";
import { isAbortError, mcpFailure, rejectRemote } from "@/lib/mcp-route";

export const maxDuration = 60;

export async function POST(request: Request) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ code: "invalid_request", message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const parsed = readSessionConfig(body);
  if (!parsed.ok) return Response.json({ code: "invalid_request", message: parsed.error }, { status: 400 });

  try {
    const session = await openMcpSession(parsed.config, request.signal);
    return Response.json(session);
  } catch (error) {
    if (request.signal.aborted || isAbortError(error)) return new Response(null, { status: 499 });
    return mcpFailure(error);
  }
}
