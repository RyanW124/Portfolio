/**
 * The résumé in Vercel Blob (store "portfolio-files", public). Server only.
 *
 * The site serves Ryan_Wong_Resume.pdf from the store (rewrite in next.config.ts). Before it is
 * replaced, the current copy is kept under resume-archive/, so /admin can restore it.
 */
import { copy, head, list, BlobNotFoundError } from "@vercel/blob";

/** Must match the rewrite in next.config.ts and scripts/upload-resume.mjs. */
export const RESUME_PATH = "Ryan_Wong_Resume.pdf";
export const ARCHIVE_PREFIX = "resume-archive/";
/** Seconds browsers and the CDN may cache the résumé, as scripts/upload-resume.mjs sets it. */
export const RESUME_MAX_AGE = 300;
export const RESUME_MAX_BYTES = 10 * 1024 * 1024;

const token = () => process.env.BLOB_READ_WRITE_TOKEN;
export const blobConfigured = () => !!token();

export type ResumeInfo = { url: string; size: number; uploadedAt: Date };

export async function currentResume(): Promise<ResumeInfo | null> {
  try {
    const h = await head(RESUME_PATH, { token: token() });
    return { url: h.url, size: h.size, uploadedAt: h.uploadedAt };
  } catch (err) {
    if (err instanceof BlobNotFoundError) return null;
    throw err;
  }
}

/** Archived résumés, newest first. */
export async function archivedResumes(limit = 10): Promise<ResumeInfo[]> {
  const { blobs } = await list({ prefix: ARCHIVE_PREFIX, token: token(), limit: 100 });
  return blobs
    .map((b) => ({ url: b.url, size: b.size, uploadedAt: b.uploadedAt }))
    .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
    .slice(0, limit);
}

/** Copies the live résumé into the archive. Does nothing if there is none. */
export async function archiveCurrent(): Promise<void> {
  const cur = await currentResume();
  if (!cur) return;
  const stamp = cur.uploadedAt.toISOString().replace(/[:.]/g, "-");
  await copy(cur.url, `${ARCHIVE_PREFIX}Ryan_Wong_Resume-${stamp}.pdf`, {
    access: "public",
    token: token(),
    contentType: "application/pdf",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

/** Makes an archived copy the live résumé again (archiving the live one first). */
export async function restoreResume(archiveUrl: string): Promise<void> {
  await archiveCurrent();
  await copy(archiveUrl, RESUME_PATH, {
    access: "public",
    token: token(),
    contentType: "application/pdf",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: RESUME_MAX_AGE,
  });
}
