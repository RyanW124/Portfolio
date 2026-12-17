"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SlidingWindowLimiter } from "@/lib/animerec/malImport";
import { endSession, isAdmin, keyMatches, startSession } from "@/lib/adminSession";
import { archivedResumes, restoreResume } from "@/lib/resumeBlob";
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
  if (typeof key !== "string" || !keyMatches(key.trim())) return { error: "That key is not right." };
  await startSession();
  redirect("/admin");
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/admin");
}

/** Makes an archived résumé live again. Takes the archive URL from the form; only archive URLs in this store are accepted. */
export async function restore(form: FormData): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
  const url = form.get("url");
  if (typeof url !== "string") return;
  const known = (await archivedResumes(100)).some((a) => a.url === url);
  if (!known) return;
  await restoreResume(url);
  revalidatePath("/admin");
}
