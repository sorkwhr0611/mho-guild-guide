// ⚠️ 자동 생성: netlify/functions/gwshot.mjs 에서 tools/port-functions.mjs 로 만들었어요. 직접 고치지 마세요.
import { kvStore } from "../_lib/store.js";
import { createHash, b64bytes } from "../_lib/hash.js";

// 길드전 「도전 상세」 스크린숏 올리기 (누구나 올리기 · 자동 업데이트가 읽어서 사이트에 반영)
// GET            → 올라온 목록 [{id, at, nick, n}]
// GET ?img=id:i  → 사진 파일
// POST {action:"upload", nick, images:[dataURL…]} → 최대 4장
// POST {action:"delete", id} (길마 x-admin-key) → 지우기
const ADMIN_HASH = "af7f1a19a732de19eaae3eff4946ddad736ab5d5f64fdb7a965212a11972e1da";
const MAX_KEEP = 20, MAX_IMG = 4, MAX_IMG_LEN = 600000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (code, status = 400) => json({ error: code }, status);
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const uid = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export async function onRequest({ request: req, env }) {
  const store = kvStore(env, "gwar-shots");
  const key = req.headers.get("x-admin-key") || "";
  const envKey = env.GUILD_ADMIN_KEY || "";
  const isAdmin = key.length > 0 && (envKey ? key === envKey : sha(key) === ADMIN_HASH);
  const url = new URL(req.url);

  if (req.method === "GET") {
    const img = url.searchParams.get("img");
    if (img) {
      if (!/^g[a-z0-9]+:\d$/.test(img)) return err("img");
      const d = await store.get("img:" + img);
      if (!d) return err("not_found", 404);
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(d);
      if (!m) return err("img");
      return new Response(b64bytes(m[2]), { headers: { "content-type": m[1], "cache-control": "public, max-age=31536000, immutable" } });
    }
    const idx = (await store.get("index", { type: "json" })) || [];
    return json({ admin: isAdmin, shots: idx });
  }
  if (req.method !== "POST") return err("method", 405);
  let b;
  try { b = await req.json(); } catch { return err("bad_json"); }
  const act = String(b.action || "");
  const idx = (await store.get("index", { type: "json" })) || [];

  if (act === "upload") {
    const nick = clip(b.nick, 24) || "길드원";
    const imgs = (Array.isArray(b.images) ? b.images : []).filter((s) => typeof s === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(s) && s.length <= MAX_IMG_LEN).slice(0, MAX_IMG);
    if (!imgs.length) return err("img");
    const p = { id: uid(), at: Date.now(), nick, n: imgs.length };
    await Promise.all(imgs.map((s, i) => store.set(`img:${p.id}:${i}`, s)));
    idx.unshift(p);
    const drop = idx.splice(MAX_KEEP);
    await Promise.all(drop.flatMap((x) => Array.from({ length: x.n || 0 }, (_, i) => store.delete(`img:${x.id}:${i}`))));
    await store.setJSON("index", idx);
    return json({ ok: true, shot: p });
  }

  if (act === "delete") {
    if (!isAdmin) return err("forbidden", 403);
    const id = clip(b.id, 40);
    const p = idx.find((x) => x.id === id);
    if (!p) return err("not_found", 404);
    await Promise.all(Array.from({ length: p.n || 0 }, (_, i) => store.delete(`img:${p.id}:${i}`)));
    await store.setJSON("index", idx.filter((x) => x.id !== id));
    return json({ ok: true });
  }
  return err("action");
}
