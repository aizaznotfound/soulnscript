// Staff-only, streamed video upload to Cloudflare R2. The video bytes stay
// out of GitHub; only the small content JSON reference is committed there.

import { requireAdmin, jsonResponse as json, audit } from "../_lib/admin.js";
import { isValidSlug } from "../_lib/sanitize.js";
import { isValidVideoFilename, sniffVideoExt, videoContentType } from "../_lib/video.js";

const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

export async function onRequestPost(context) {
  const { request, env } = context;
  const gate = await requireAdmin(context, ["application/octet-stream"]);
  if (gate instanceof Response) return gate;
  if (!env.VIDEO_BUCKET) {
    return json({ ok: false, error: "Video storage is not enabled yet. Bind a Cloudflare R2 bucket as VIDEO_BUCKET, then redeploy the site." }, 503);
  }

  const slug = new URL(request.url).searchParams.get("slug") || "";
  if (!isValidSlug(slug)) return json({ ok: false, error: "Add a valid video title and URL slug first." }, 400);

  const size = Number(request.headers.get("X-Video-Size"));
  if (!Number.isSafeInteger(size) || size < 12) return json({ ok: false, error: "Could not read the video file size." }, 400);
  if (size > MAX_VIDEO_BYTES) return json({ ok: false, error: "Videos must be 80 MB or smaller. Compress the film and try again." }, 413);
  const contentLength = Number(request.headers.get("Content-Length"));
  if (contentLength && contentLength !== size) return json({ ok: false, error: "The video upload size did not match the selected file." }, 400);
  if (!request.body) return json({ ok: false, error: "Choose a video file to upload." }, 400);

  const reader = request.body.getReader();
  const prefix = [];
  let prefixBytes = 0;
  let streamDone = false;
  try {
    while (prefixBytes < 12) {
      const part = await reader.read();
      if (part.done) { streamDone = true; break; }
      prefix.push(part.value);
      prefixBytes += part.value.byteLength;
      if (prefixBytes > size) throw new Error("The video upload exceeded its declared size.");
    }
  } catch (e) {
    try { await reader.cancel(e); } catch (ignored) {}
    return json({ ok: false, error: "Could not read the selected video file." }, 400);
  }

  const header = new Uint8Array(prefixBytes);
  let offset = 0;
  for (const part of prefix) { header.set(part, offset); offset += part.byteLength; }
  const ext = sniffVideoExt(header);
  if (!ext) {
    try { await reader.cancel(); } catch (e) {}
    return json({ ok: false, error: "Use a valid MP4 or WebM video file." }, 400);
  }
  if (streamDone && prefixBytes !== size) return json({ ok: false, error: "The video file ended before the upload was complete." }, 400);

  const filename = `${slug}-${crypto.randomUUID()}.${ext}`;
  const key = `videos/${filename}`;
  const fixed = new FixedLengthStream(size);
  const storePromise = env.VIDEO_BUCKET.put(key, fixed.readable, {
    httpMetadata: {
      contentType: videoContentType(ext),
      cacheControl: "public, max-age=31536000, immutable"
    },
    customMetadata: { slug, uploadedBy: String(gate.user || "staff").slice(0, 80) }
  });
  const writer = fixed.writable.getWriter();
  let written = 0;
  try {
    for (const part of prefix) {
      written += part.byteLength;
      await writer.write(part);
    }
    while (!streamDone) {
      const part = await reader.read();
      streamDone = part.done;
      if (streamDone) break;
      written += part.value.byteLength;
      if (written > size) throw new Error("The video upload exceeded its declared size.");
      await writer.write(part.value);
    }
    if (written !== size) throw new Error("The video upload ended before all bytes arrived.");
    await writer.close();
    await storePromise;
  } catch (e) {
    try { await writer.abort(e); } catch (ignored) {}
    try { await reader.cancel(e); } catch (ignored) {}
    try { await storePromise; } catch (ignored) {}
    try { await env.VIDEO_BUCKET.delete(key); } catch (ignored) {}
    return json({ ok: false, error: "The video could not be stored. Please try again." }, 500);
  }

  await audit(env, request, "video_upload", { slug, bytes: size, format: ext });
  return json({ ok: true, videoUrl: `/media/videos/${filename}`, filename, bytes: size });
}

export async function onRequestDelete(context) {
  const { request, env } = context;
  const gate = await requireAdmin(context);
  if (gate instanceof Response) return gate;
  if (!env.VIDEO_BUCKET) return json({ ok: false, error: "Video storage is not enabled." }, 503);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Bad request body." }, 400); }
  if (!isValidVideoFilename(body && body.filename)) return json({ ok: false, error: "Invalid uploaded video." }, 400);
  try {
    await env.VIDEO_BUCKET.delete(`videos/${body.filename}`);
    return json({ ok: true });
  } catch (e) {
    return json({ ok: false, error: "Could not remove the unused video upload." }, 500);
  }
}

