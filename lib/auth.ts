import type { Session } from "@supabase/supabase-js";
import { resetChatStorage } from "@/lib/chat-storage";
import { resetMcpStorage } from "@/lib/mcp-storage";
import { getSupabase } from "@/lib/supabase";

export type AuthSnapshot = {
  ready: boolean;
  email: string | null;
  error: string | null;
};

const INITIAL: AuthSnapshot = { ready: false, email: null, error: null };

let store = INITIAL;
let started = false;
let signingOutAnonymous = false;
const listeners = new Set<() => void>();

export function subscribeAuth(listener: () => void) {
  listeners.add(listener);
  ensureStarted();
  return () => listeners.delete(listener);
}

export function getAuthSnapshot() {
  return store;
}

export function getServerAuthSnapshot(): AuthSnapshot {
  return INITIAL;
}

export async function signUpWithEmail(email: string, password: string) {
  const { data, error } = await getSupabase().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/` },
  });
  if (error) throw error;
  return { needsConfirmation: data.session == null };
}

export async function signInWithEmail(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await getSupabase().auth.signOut();
  if (error) throw error;
}

export function authErrorMessage(error: unknown) {
  const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "";
  const message = error instanceof Error ? error.message : "";
  const lower = `${code} ${message}`.toLowerCase();
  if (lower.includes("over_email_send_rate_limit") || lower.includes("email rate limit")) {
    return "인증 메일을 너무 많이 보냈습니다. 잠시 후 다시 시도하세요.";
  }
  const signupDisabled =
    (lower.includes("signup") && (lower.includes("disabled") || lower.includes("not allowed"))) ||
    (lower.includes("provider") && lower.includes("disabled")) ||
    lower.includes("email logins are disabled");
  if (signupDisabled) return "이메일 가입이 꺼져 있습니다. Supabase 대시보드에서 Email 제공자를 켜세요.";
  if (lower.includes("invalid login") || lower.includes("invalid credentials")) {
    return "이메일 또는 비밀번호가 올바르지 않습니다.";
  }
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "이미 가입된 이메일입니다. 로그인해 주세요.";
  }
  if (lower.includes("password") && (lower.includes("6") || lower.includes("least") || lower.includes("short"))) {
    return "비밀번호는 6자 이상이어야 합니다.";
  }
  if (lower.includes("invalid") && lower.includes("email")) return "올바른 이메일을 입력하세요.";
  return "인증에 실패했습니다. 다시 시도하세요.";
}

function ensureStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  getSupabase().auth.onAuthStateChange((_event, session) => {
    queueMicrotask(() => applySession(session));
  });
}

function applySession(session: Session | null) {
  const anonymous = session?.user.is_anonymous === true;
  const email = session && !anonymous ? (session.user.email ?? null) : null;
  store = { ready: true, email, error: null };
  emit();
  if (!email) {
    resetChatStorage();
    resetMcpStorage();
  }
  if (anonymous && !signingOutAnonymous) {
    signingOutAnonymous = true;
    void getSupabase()
      .auth.signOut()
      .finally(() => {
        signingOutAnonymous = false;
      });
  }
}

function emit() {
  for (const listener of listeners) listener();
}
