"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";
import { getAuthSnapshot, getServerAuthSnapshot, subscribeAuth } from "@/lib/auth";

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useSyncExternalStore(subscribeAuth, getAuthSnapshot, getServerAuthSnapshot);
  if (!auth.ready) {
    return (
      <p className="grid h-dvh place-items-center text-sm text-muted-foreground">로그인 상태를 확인하는 중입니다.</p>
    );
  }
  if (!auth.email) return <AuthScreen />;
  return children;
}
