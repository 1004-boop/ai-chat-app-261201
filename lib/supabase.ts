import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let client: SupabaseClient | null = null;
let sessionPromise: Promise<void> | null = null;

export function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

export function getSupabase() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase 환경 변수가 없습니다.");
  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}

export function ensureAnonymousUser() {
  sessionPromise ??= signIn().catch((error: unknown) => {
    sessionPromise = null;
    throw error;
  });
  return sessionPromise;
}

export function storageErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message.toLowerCase().includes("anonymous")) return "Supabase 익명 로그인이 꺼져 있습니다.";
  return "저장소에 연결하지 못했습니다. 다시 시도하세요.";
}

async function signIn() {
  const supabase = getSupabase();
  const existing = await supabase.auth.getSession();
  if (existing.error) throw existing.error;
  if (existing.data.session) return;
  const signed = await supabase.auth.signInAnonymously();
  if (signed.error) throw signed.error;
}
