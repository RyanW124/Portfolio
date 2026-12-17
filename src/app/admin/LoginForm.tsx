"use client";
import { useActionState } from "react";
import { login, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="mt-10 max-w-[420px]">
      <label htmlFor="admin-key" className="block font-bold">Admin key</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="admin-key"
          name="key"
          type="password"
          required
          autoComplete="current-password"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "admin-key-error" : undefined}
          className="h-11 min-w-0 flex-1 rounded-full border-[2.5px] border-ink bg-paper px-4 font-mono text-[0.95rem] outline-offset-2"
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center rounded-full border-[2.5px] border-ink bg-tomato px-5 font-bold hover:bg-[#ff7363] disabled:opacity-60"
        >
          {pending ? "Checking…" : "Sign in"}
        </button>
      </div>
      <p id="admin-key-error" role="alert" className="mt-3 min-h-[1.5em] font-bold text-[#b3261e]">
        {state.error}
      </p>
    </form>
  );
}
