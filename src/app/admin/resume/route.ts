/**
 * POST /admin/resume: hands the signed-in admin's browser a short-lived token to upload a new
 * résumé straight to Vercel Blob (so the PDF never passes through this function, which caps
 * request bodies). The token only allows a PDF of at most 10 MB, written to Ryan_Wong_Resume.pdf.
 * The live copy is archived first, so /admin can restore it.
 */
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/adminSession";
import { RESUME_MAX_AGE, RESUME_MAX_BYTES, RESUME_PATH, archiveCurrent } from "@/lib/resumeBlob";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  // Only token requests from the admin's browser; no upload-completed callback is registered.
  if (body?.type !== "blob.generate-client-token") return NextResponse.json({ error: "Bad request." }, { status: 400 });
  if (!(await isAdmin())) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  try {
    const json = await handleUpload({
      body,
      request,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname) => {
        if (pathname !== RESUME_PATH) throw new Error(`Uploads must be named ${RESUME_PATH}.`);
        await archiveCurrent();
        return {
          allowedContentTypes: ["application/pdf"],
          maximumSizeInBytes: RESUME_MAX_BYTES,
          addRandomSuffix: false,
          allowOverwrite: true,
          cacheControlMaxAge: RESUME_MAX_AGE,
          validUntil: Date.now() + 5 * 60_000,
        };
      },
    });
    return NextResponse.json(json);
  } catch (err) {
    console.error("admin/resume: token request failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Upload refused." }, { status: 400 });
  }
}
