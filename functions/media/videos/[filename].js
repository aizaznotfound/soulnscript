// Public video delivery from R2, including byte ranges for seeking in players.

import { isValidVideoFilename } from "../../_lib/video.js";

function baseHeaders(object) {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Accept-Ranges", "bytes");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return headers;
}

export async function onRequestGet({ params, env, request }) {
  if (!env.VIDEO_BUCKET) return new Response("Video storage is not enabled.", { status: 503 });
  const filename = String(params.filename || "");
  if (!isValidVideoFilename(filename)) return new Response("Not found.", { status: 404 });

  const rangeHeaders = request.headers.has("If-Range") ? undefined : request.headers;
  let object;
  try {
    object = await env.VIDEO_BUCKET.get(`videos/${filename}`, { range: rangeHeaders });
  } catch (e) {
    if (String(e && e.message || e).endsWith("(10039)")) {
      const meta = await env.VIDEO_BUCKET.head(`videos/${filename}`);
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${meta ? meta.size : 0}`, "Accept-Ranges": "bytes" } });
    }
    throw e;
  }
  if (!object) return new Response("Not found.", { status: 404, headers: { "Cache-Control": "no-store" } });

  const headers = baseHeaders(object);
  const range = object.range;
  if (range && typeof range.offset === "number" && typeof range.length === "number" && range.length > 0 && range.length < object.size) {
    headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    headers.set("Content-Length", String(range.length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("Content-Length", String(object.size));
  return new Response(object.body, { headers });
}

export async function onRequestHead({ params, env }) {
  if (!env.VIDEO_BUCKET) return new Response(null, { status: 503 });
  const filename = String(params.filename || "");
  if (!isValidVideoFilename(filename)) return new Response(null, { status: 404 });
  const object = await env.VIDEO_BUCKET.head(`videos/${filename}`);
  if (!object) return new Response(null, { status: 404 });
  const headers = baseHeaders(object);
  headers.set("Content-Length", String(object.size));
  return new Response(null, { headers });
}

