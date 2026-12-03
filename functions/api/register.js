// Cloudflare Pages Function — POST /api/register
// Lets any reader create a contributor account: username, email, WhatsApp
// number, and a password. No admin approval needed to sign up — accounts
// are self-serve. Approval only happens per-article, not per-account.
//
// Requires a KV namespace bound as CONTRIBUTORS (Settings → Functions →
// KV namespace bindings) and a SESSION_SECRET environment variable.

import { hashPassword, isValidUsername, isValidEmail, json } from "../_lib/auth.js";
import { rateLimitCheck, rateLimitHit, clientIp } from "../_lib/admin.js";

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.CONTRIBUTORS) {
    return json({ ok: false, error: "Server isn't configured — the CONTRIBUTORS KV namespace isn't bound." }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ ok: false, error: "Bad request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Bad request body." }, 400);
  }

  // Stop bulk sign-ups: at most 8 new accounts per hour per IP.
  const ip = clientIp(request);
  if ((await rateLimitCheck(env, "register", ip, 8, 3600)).blocked) {
    return json({ ok: false, error: "Too many sign-ups from your connection. Please try again later." }, 429);
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const whatsapp = typeof body.whatsapp === "string" ? body.whatsapp.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!isValidUsername(username)) {
    return json({ ok: false, error: "Username must be 3-24 characters: letters, numbers, dots, dashes, underscores." }, 400);
  }
  if (!isValidEmail(email)) {
    return json({ ok: false, error: "Please enter a valid email address." }, 400);
  }
  if (!whatsapp || whatsapp.replace(/[^0-9]/g, "").length < 7) {
    return json({ ok: false, error: "Please enter a valid WhatsApp number, with country code." }, 400);
  }
  if (!password || password.length < 8) {
    return json({ ok: false, error: "Password must be at least 8 characters." }, 400);
  }

  const key = username.toLowerCase();

  try {
    const existing = await env.CONTRIBUTORS.get(key);
    if (existing) {
      return json({ ok: false, error: "That username is already taken. Please choose another." }, 409);
    }

    const { hash, salt } = await hashPassword(password);
    const record = {
      username,
      email,
      whatsapp,
      hash,
      salt,
      createdAt: new Date().toISOString()
    };
    await env.CONTRIBUTORS.put(key, JSON.stringify(record));
    await rateLimitHit(env, "register", ip, 3600);

    return json({ ok: true, username });
  } catch (e) {
    return json({ ok: false, error: "Couldn't save your account — the storage isn't set up correctly (" + (e.message || "unknown error") + ")." }, 500);
  }
}

