"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase-browser";

export function LoginForm() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  return (
    <form
      data-app-update-blocked={busy || dirty}
      className="mt-8 grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const username = login.trim().toLowerCase();
        const email = username === "line1" || username === "line2"
          ? username + "@themillwoodsystems.com"
          : login.trim();
        const supabase = createClient();
        const { data, error: signInError } =
          await supabase.auth.signInWithPassword({ email, password });

        if (signInError) {
          setBusy(false);
          setError(signInError.message);
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", data.user.id)
          .single();

        setBusy(false);

        if (profileError || !profile) {
          setError("Signed in, but no app profile was found for this user.");
          return;
        }

        router.push(profile.role === "shop_user"
          ? data.user.app_metadata?.app_access === "assembly" ? "/drawings" : "/shop"
          : "/admin");
        router.refresh();
      }}
    >
      <label className="grid gap-2 text-lg font-bold text-ink">
        Username or email
        <input
          className="touch-target rounded-md border border-slate-300 px-4 text-xl"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={login}
          onChange={(event) => {
            setDirty(true);
            setLogin(event.target.value);
          }}
        />
      </label>
      <label className="grid gap-2 text-lg font-bold text-ink">
        Password
        <input
          className="touch-target rounded-md border border-slate-300 px-4 text-xl"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setDirty(true);
            setPassword(event.target.value);
          }}
        />
      </label>
      {error ? (
        <p className="rounded-md bg-red-50 p-3 font-bold text-red-700">
          {error}
        </p>
      ) : null}
      <button
        className="touch-target rounded-md bg-shop px-6 py-4 text-xl font-black text-ink"
        disabled={busy}
      >
        {busy ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
