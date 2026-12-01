import { ApiError, GoogleGenAI, type Content } from "@google/genai";
import { answerWithMcp } from "@/lib/chat-mcp";
import {
  ChatRequestError,
  parseChatTurns,
  parseMcpSessionIds,
  type ChatErrorCode,
  type ChatTurn,
} from "@/lib/chat";

export const maxDuration = 60;

const encoder = new TextEncoder();

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim();
  if (!apiKey || !model) {
    return jsonError(
      new ChatRequestError("unavailable", "Gemini 설정이 서버에 없습니다."),
      500,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(new ChatRequestError("invalid_request", "요청 형식이 올바르지 않습니다."), 400);
  }

  const turns = parseChatTurns(body);
  if (!turns) {
    return jsonError(new ChatRequestError("invalid_request", "대화 내용이 올바르지 않습니다."), 400);
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        if (request.signal.aborted) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      try {
        const ai = new GoogleGenAI({ apiKey });
        const contents = toGeminiContents(turns);
        const sessionIds = parseMcpSessionIds(body);
        const withTools = sessionIds.length > 0 ? await answerWithMcp({
          ai,
          model,
          contents,
          sessionIds,
          signal: request.signal,
          send,
        }) : null;

        let wroteText = withTools === true;
        if (withTools === null) {
          const response = await ai.models.generateContentStream({
            model,
            contents,
            config: { abortSignal: request.signal },
          });
          for await (const chunk of response) {
            if (request.signal.aborted) break;
            const text = chunk.text;
            if (!text) continue;
            wroteText = true;
            send({ type: "delta", text });
          }
        }

        if (request.signal.aborted) return;
        if (!wroteText) {
          send({
            type: "error",
            code: "upstream",
            message: "응답이 비어 있습니다. 다시 시도하세요.",
          } satisfies { type: "error"; code: ChatErrorCode; message: string });
          return;
        }

        send({ type: "done" });
      } catch (error) {
        if (request.signal.aborted || isAbortError(error)) return;
        const status = error instanceof ApiError ? error.status : undefined;
        console.error("gemini stream failed", status ?? "unknown");
        const mapped = mapGeminiStatus(status);
        send({ type: "error", code: mapped.code, message: mapped.message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

function toGeminiContents(turns: ChatTurn[]) {
  const contents: Content[] = [];

  for (const turn of turns) {
    const role = turn.role === "assistant" ? "model" : "user";
    const last = contents.at(-1);
    const lastText = last?.parts?.[0];
    if (last?.role === role && lastText && "text" in lastText && typeof lastText.text === "string") {
      lastText.text = `${lastText.text}\n\n${turn.content}`;
      continue;
    }
    contents.push({ role, parts: [{ text: turn.content }] });
  }

  return contents;
}

function jsonError(error: ChatRequestError, status: number) {
  return Response.json({ code: error.code, message: error.message }, { status });
}

function mapGeminiStatus(status: number | undefined): { code: ChatErrorCode; message: string } {
  if (status === 401) {
    return { code: "unauthorized", message: "API 키를 확인하지 못했습니다." };
  }
  if (status === 403) {
    return { code: "forbidden", message: "이 키로는 모델을 사용할 수 없습니다." };
  }
  if (status === 429) {
    return { code: "rate_limited", message: "요청이 너무 많습니다. 잠시 후 다시 시도하세요." };
  }
  if (status === 503) {
    return { code: "upstream", message: "모델이 혼잡합니다. 잠시 후 다시 시도하세요." };
  }
  if (status === 404) {
    return { code: "invalid_request", message: "모델 이름을 확인한 뒤 다시 시도하세요." };
  }
  if (status !== undefined && status >= 500) {
    return { code: "upstream", message: "Gemini 응답을 받지 못했습니다. 다시 시도하세요." };
  }
  return { code: "invalid_request", message: "요청을 처리하지 못했습니다." };
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}
