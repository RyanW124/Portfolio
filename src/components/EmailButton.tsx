"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

/**
 * Split pill: the left half opens the visitor's mail app, the right half copies
 * the address to the clipboard and confirms with a check mark for two seconds.
 */
export function EmailButton({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(email);
      ok = true;
    } catch {
      // Fallback for browsers or contexts without the async clipboard API.
      const ta = document.createElement("textarea");
      ta.value = email;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand("copy");
      ta.remove();
    }
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };

  return (
    <span className="inline-flex h-11 items-stretch overflow-hidden rounded-full border-[2.5px] border-ink bg-ink font-bold text-paper">
      <a href={`mailto:${email}`} className="flex items-center pr-4 pl-5 text-paper no-underline hover:bg-[#2b3760]">
        Email me
      </a>
      <button
        type="button"
        onClick={copy}
        title={state === "copied" ? "Copied" : `Copy ${email}`}
        aria-label={`Copy email address ${email}`}
        className={[
          "flex w-12 items-center justify-center border-l-[2px] border-paper/35 transition-colors",
          state === "copied" ? "bg-mint text-ink" : state === "failed" ? "bg-tomato text-ink" : "hover:bg-[#2b3760]",
        ].join(" ")}
      >
        <Icon name={state === "copied" ? "check" : "clipboard"} size={18} />
      </button>
      <span className="sr-only" aria-live="polite">
        {state === "copied" ? "Email address copied" : state === "failed" ? "Could not copy. The address is " + email : ""}
      </span>
    </span>
  );
}
