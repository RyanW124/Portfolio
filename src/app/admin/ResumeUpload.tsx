"use client";
import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { recordResumeUpload } from "./actions";

const PATH = "Ryan_Wong_Resume.pdf"; // RESUME_PATH in src/lib/resumeBlob.ts
const MAX_BYTES = 10 * 1024 * 1024;

async function isPdf(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === "%PDF-";
}

/** Picks a PDF and uploads it from the browser straight to Blob, replacing the live résumé. */
export function ResumeUpload() {
  const id = useId();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setMsg(null);
    if (file.size > MAX_BYTES) return setMsg({ ok: false, text: "That file is over 10 MB." });
    if (!(await isPdf(file))) return setMsg({ ok: false, text: "That file is not a PDF." });
    setBusy(true);
    setProgress(0);
    try {
      await upload(PATH, file, {
        access: "public",
        handleUploadUrl: "/admin/resume",
        contentType: "application/pdf",
        onUploadProgress: (p) => setProgress(Math.round(p.percentage)),
      });
      await recordResumeUpload().catch(() => {});
      setMsg({ ok: true, text: "Uploaded. The site serves the new résumé within about 5 minutes." });
      setFile(null);
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "The upload failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-5">
      <label htmlFor={id} className="block font-bold">New résumé (PDF, up to 10 MB)</label>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <input
          ref={input}
          id={id}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setMsg(null);
          }}
          className="max-w-full text-[0.95rem] file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border-[2.5px] file:border-ink file:bg-paper file:px-4 file:font-bold hover:file:bg-sun-tint"
        />
        <button
          type="submit"
          disabled={!file || busy}
          className="inline-flex h-10 items-center rounded-full border-[2.5px] border-ink bg-tomato px-5 font-bold hover:bg-[#ff7363] disabled:cursor-not-allowed disabled:border-ink-faint disabled:bg-paper disabled:text-ink-soft"
        >
          {busy ? `Uploading… ${progress}%` : "Replace résumé"}
        </button>
      </div>
      <p role="status" className={`mt-3 min-h-[1.5em] font-bold ${msg && !msg.ok ? "text-[#b3261e]" : ""}`}>
        {msg?.text}
      </p>
    </form>
  );
}
