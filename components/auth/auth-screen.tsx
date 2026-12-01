"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authErrorMessage, signInWithEmail, signUpWithEmail } from "@/lib/auth";

type Mode = "login" | "signup";

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 6) {
      setError("비밀번호는 6자 이상이어야 합니다.");
      return;
    }
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      if (mode === "signup") {
        const result = await signUpWithEmail(email.trim(), password);
        if (result.needsConfirmation) {
          setMessage("메일을 확인한 뒤 로그인하세요.");
          setMode("login");
        }
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  function switchMode() {
    setMode((current) => (current === "login" ? "signup" : "login"));
    setError(null);
    setMessage(null);
  }

  const signup = mode === "signup";

  return (
    <section className="grid h-dvh place-items-center bg-background px-4">
      <form className="flex w-full max-w-sm flex-col gap-4" onSubmit={submit}>
        <div>
          <h1 className="text-base font-semibold">{signup ? "회원가입" : "로그인"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">가입하고 로그인한 뒤에 채팅을 사용할 수 있습니다.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="auth-email">이메일</Label>
          <Input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            disabled={pending}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="auth-password">비밀번호</Label>
          <Input
            id="auth-password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            minLength={6}
            value={password}
            disabled={pending}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "처리 중입니다" : signup ? "회원가입" : "로그인"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={switchMode}>
          {signup ? "이미 계정이 있으신가요? 로그인" : "계정이 없으신가요? 회원가입"}
        </Button>
      </form>
    </section>
  );
}
