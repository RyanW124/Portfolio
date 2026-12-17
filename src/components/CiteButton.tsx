"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

/** Copies a paper's BibTeX entry to the clipboard and confirms for two seconds. */
export function CiteButton({ bibtex, title }: { bibtex: string; title: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(bibtex);
      ok = true;
    } catch {
      // Fallback for browsers or contexts without the async clipboard API.
      const ta = document.createElement("textarea");
      ta.value = bibtex;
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
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy BibTeX for ${title}`}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border-[2.5px] border-ink bg-paper px-3.5 text-[0.92rem] font-bold text-ink transition-colors hover:bg-sun-tint"
    >
      <Icon name={state === "copied" ? "check" : "clipboard"} size={16} />
      {state === "copied" ? "Copied BibTeX" : state === "failed" ? "Copy failed" : "Cite"}
      <span aria-live="polite" className="sr-only">{state === "copied" ? "BibTeX copied to clipboard" : ""}</span>
    </button>
  );
}
