# AGENTS.md

## Module Context

App Router가 페이지와 서버 경계를 함께 둔다. Gemini와 MCP는 이 디렉터리의 Route Handler에서만 호출한다.

## Tech Stack & Constraints

- Next.js 16 App Router. `cacheComponents`와 `partialPrefetching`이 켜져 있다.
- 비밀 값은 `.env.local`의 `GEMINI_API_KEY`, `GEMINI_MODEL`만 사용한다. Supabase URL과 publishable key는 `lib/`의 브라우저 클라이언트가 읽고, 이 디렉터리에서는 쓰지 않는다.
- 이 디렉터리에 DB 클라이언트를 두지 않는다.

## Implementation Patterns

- 채팅 스트림 경로는 `app/api/chat/stream`이다. 응답은 SSE다.
- 업스트림 요청에 요청의 `AbortSignal`을 넘긴다. 클라이언트 취소가 공급자 호출까지 끊겨야 한다.
- 401, 403, 429, 5xx는 고정된 에러 코드와 메시지로 바꾼다. 키나 요청 본문이 섞인 공급자 원문은 반환하지 않는다.
- 기본 LLM은 Gemini다. 다른 공급자는 서버 어댑터로만 추가한다.
- 페이지는 Server Component를 기본으로 한다. 스트림 구독, 입력, 취소처럼 브라우저가 필요한 부분만 Client Component로 둔다.
- `app/layout.tsx`의 `<html>`에 Geist 변수 클래스를 유지한다. `--font-sans`와 `--font-geist-mono` 이름을 바꾸지 않는다.

## Testing Strategy

테스트 러너는 없다. Route Handler를 바꾸면 `pnpm exec tsc --noEmit`와 `pnpm lint`를 실행한다. 스트림은 `pnpm dev`로 시작과 중지를 확인한다.

## Local Golden Rules

### Do

- 이메일로 로그인한 사용자가 여러 채팅방과 MCP 서버 메타데이터(환경 변수와 헤더 제외)를 소유한다. 채팅과 인스펙터는 로그인 뒤에만 연다. 공유 PC에서 민감 정보를 저장하지 말라는 경고를 UI에 남긴다.
- 동적 데이터가 캐시와 충돌하면 해당 세그먼트만 조정한다. `next.config.ts`의 전역 플래그는 끄지 않는다.

### Don't

- 클라이언트 컴포넌트, `page.tsx`, 브라우저용 훅에서 Gemini 또는 MCP 엔드포인트를 호출하지 않는다.
- 서버 액션이나 Route Handler 응답에 API 키, 원본 인증 헤더, 전체 프로바이더 에러 본문을 넣지 않는다.
- 완성 응답만 기다리는 채팅 API를 스트림 대신 추가하지 않는다. MVP의 채팅 응답은 SSE다.
