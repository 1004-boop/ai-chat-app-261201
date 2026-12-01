"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authErrorMessage, signOut } from "@/lib/auth";

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex items-center gap-2">
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => {
          setPending(true);
          setError(null);
          void signOut()
            .catch((caught: unknown) => setError(authErrorMessage(caught)))
            .finally(() => setPending(false));
        }}
      >
        로그아웃
      </Button>
    </div>
  );
}
