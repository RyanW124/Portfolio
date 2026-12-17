"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SlidingWindowLimiter } from "@/lib/animerec/malImport";
import { endSession, isAdmin, keyMatches, startSession } from "@/lib/adminSession";
import { archivedResumes, currentResume, restoreResume } from "@/lib/resumeBlob";
import { logAdmin } from "@/lib/adminLog";
import { clientKeyFromHeaders } from "@/lib/clientIp";

/** Sign-in attempts per address, per server instance (the key is 32 random characters; this only slows a script). */
const attempts = new SlidingWindowLimiter([
  { max: 5, windowMs: 60_000 },
  { max: 20, windowMs: 3_600_000 },
]);

export type LoginState = { error?: string };

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const who = clientKeyFromHeaders(await headers());
  const wait = attempts.take(who);
  if (wait > 0) return { error: `Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.` };
  const key = form.get("key");
  if (typeof key !== "string" || !keyMatches(key.trim())) {
    await logAdmin("sign-in-failed");
    return { error: "That key is not right." };
  }
  await startSession();
  await logAdmin("sign-in");
  redirect("/admin");
}

export async function logout(): Promise<void> {
  if (await isAdmin()) await logAdmin("sign-out");
  await endSession();
  redirect("/admin");
}

/** Makes an archived résumé live again. Takes the archive URL from the form; only archive URLs in this store are accepted. */
export async function restore(form: FormData): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
  const url = form.get("url");
  if (typeof url !== "string") return;
  const archived = (await archivedResumes(100)).find((a) => a.url === url);
  if (!archived) return;
  await restoreResume(url);
  await logAdmin("resume-restore", `version of ${archived.uploadedAt.toISOString()}, ${Math.round(archived.size / 1024)} KB`);
  revalidatePath("/admin");
}

/** Logs a finished résumé upload (the upload itself goes from the browser straight to Blob). */
export async function recordResumeUpload(): Promise<void> {
  if (!(await isAdmin())) return;
  const cur = await currentResume().catch(() => null);
  await logAdmin("resume-upload", cur ? `${Math.round(cur.size / 1024)} KB` : undefined);
}
