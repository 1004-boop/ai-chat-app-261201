# AGENTS.md

## Module Context

shadcn/ui 프리미티브(`components/ui`)와 화면용 컴포넌트를 구분한다. CLI가 프리미티브를 추가하고, 채팅 화면은 그 컴포넌트를 조합한다.

## Tech Stack & Constraints

- shadcn/ui `base-nova`. 헤드리스 기반은 `@base-ui/react`다.
- 아이콘은 `lucide-react`만 사용한다.
- 클래스 결합은 패키지 `cn`이다. `lib/utils.ts`는 같은 함수를 다시 export한다.
- variant는 `class-variance-authority`를 사용한다.
- Tailwind 설정 파일은 없다. 토큰은 `app/globals.css`의 CSS 변수다. 색은 neutral, oklch다.

## Implementation Patterns

- 프리미티브 추가 명령은 저장소 루트에서 `pnpm dlx shadcn@latest add <component>`다.
- `components/ui` 파일은 CLI로 추가한 뒤 필요한 부분만 수정한다. 채팅 타임라인, 입력창, MCP 카드처럼 화면 전용 컴포넌트는 `components/ui` 밖에 둔다.
- 생성된 컴포넌트의 `data-slot`과 Base UI props 타입을 유지한다. Radix의 `asChild` 패턴으로 바꾸지 않는다.
- 제품 UI 색은 `bg-background`, `text-foreground`, `border-border` 같은 시맨틱 토큰을 사용한다.
- 화면 구조는 위쪽이 모델과 MCP 서버 진입, 가운데가 유저/AI 버블과 MCP 결과 카드, 아래가 입력창이다. 입력창의 `/`는 프롬프트 힌트다.

## Testing Strategy

컴포넌트 테스트 러너는 없다. UI를 바꾸면 `pnpm lint`를 실행하고 `pnpm dev`의 http://localhost:3000에서 키보드 조작, 로딩, 에러, `.dark` 다크 모드를 확인한다.

## Local Golden Rules

### Do

- 스트리밍이 보이도록 첫 청크 전 로딩 상태를 둔다. 오류에는 짧은 문구와 재시도를 둔다.
- 버튼, 입력, 카드의 포커스와 이름이 키보드와 스크린 리더에서 드러나게 마크업한다.

### Don't

- `@radix-ui/*`를 설치하지 않는다.
- `cn`을 로컬 함수로 다시 만들지 않는다. 수정 중인 파일이 `cn`에서 import하면 그 방식을 유지한다.
- CLI가 만든 색, radius, sidebar 토큰을 화면 작업 중에 갈아엎지 않는다. 토큰이 없으면 CLI 또는 `app/globals.css`에 토큰을 추가한다.
- 프리미티브 파일에 채팅 데이터 fetch를 넣지 않는다.
