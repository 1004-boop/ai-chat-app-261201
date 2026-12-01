# AGENTS.md

## Operational Commands

패키지 매니저는 pnpm이다. npm, yarn, bun으로 설치하거나 스크립트를 실행하지 않는다.

- 설치: `pnpm install`
- 개발 서버: `pnpm dev` (http://localhost:3000)
- 빌드: `pnpm build`
- 프로덕션 실행: `pnpm start`
- 린트: `pnpm lint`
- 타입 체크: `pnpm exec tsc --noEmit`
- UI 프리미티브 추가: `pnpm dlx shadcn@latest add <component>`

`pnpm test`, `pnpm format`, `pnpm typecheck` 스크립트는 없다. 정의되지 않은 명령은 실행하지 않는다.

## Golden Rules

### Immutable

- LLM(Gemini)과 MCP 호출은 서버에서만 한다. 클라이언트에서 직접 호출하지 않는다.
- API 키는 `.env.local`에만 둔다. 코드, 로그, localStorage에 키를 넣지 않는다. `.env*`는 커밋하지 않는다. `NEXT_PUBLIC_`으로 노출하는 값은 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`뿐이다.
- 로그인한 사용자의 채팅방과 MCP 서버 메타데이터는 Supabase Postgres에 둔다. 브라우저 클라이언트는 `@supabase/supabase-js`와 publishable key만 사용한다. 서비스 롤 키는 쓰지 않는다. ORM은 추가하지 않는다. 스키마 변경은 Supabase 마이그레이션으로 한다.
- 요청된 범위만 구현한다. 소스 파일은 500줄을 넘기지 않는다.

### Do

- import 별칭은 `@/*`만 사용한다.
- 새 UI 프리미티브는 shadcn CLI로 추가한다. 상세는 `components/AGENTS.md`.
- 채팅 스트리밍은 Route Handler의 SSE로 구현하고 취소를 지원한다. 상세는 `app/AGENTS.md`.
- 규칙과 코드가 어긋나면 해당 `AGENTS.md` 수정을 제안한다. 규칙을 무시하고 진행하지 않는다.

### Don't

- Radix UI를 설치하거나, shadcn 컴포넌트를 Radix 예제 기준으로 다시 쓰지 않는다. 프리미티브 기반은 `@base-ui/react`다.
- `cn`을 새로 구현하지 않는다. 패키지 `cn`을 사용한다.
- 전역 상태 라이브러리는 로컬 state로 불가능할 때만 제안하고, 요청 없이 추가하지 않는다.
- `next.config.ts`의 `cacheComponents`, `partialPrefetching`, Tailwind용 turbopack CSS loader를 요청 없이 제거하지 않는다.
- `app/layout.tsx`의 폰트 변수 `--font-sans`, `--font-geist-mono`를 바꾸지 않는다. `app/globals.css`가 이 이름에 의존한다.

## Project Context

브라우저에서 MCP 서버를 연결하고 Gemini로 대화하는 AI 채팅 앱이다. 대화와 MCP 서버 메타데이터는 Supabase에 두고, Gemini와 MCP 호출은 서버 프록시만 사용한다.

Tech stack: Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, shadcn/ui base-nova (`@base-ui/react`), Lucide, Supabase, pnpm.

## Standards & References

- TypeScript `strict`를 유지한다. 새 코드는 주변 파일의 스타일을 따른다.
- 다크 모드는 `.dark` 클래스다. `prefers-color-scheme` 분기로 되돌리지 않는다.
- 커밋은 하나의 목적만 담는다. 메시지는 명령형으로 이유를 적는다.
- 설치와 스크립트 안내는 README가 아니라 이 파일의 명령을 따른다. README는 npm, yarn, bun을 함께 적고 있다.
- Maintenance: 규칙을 깨야 구현이 되면 구현 전에 해당 `AGENTS.md` 갱신을 제안한다.

## Context Map

- **[Route Handler, LLM, 스트리밍](./app/AGENTS.md)** — 서버 전용 API, SSE, 환경 변수, 캐시와 충돌하는 동적 데이터를 다룰 때.
- **[UI 컴포넌트](./components/AGENTS.md)** — shadcn/ui 추가, 스타일 토큰, 채팅 화면 구성 시.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
