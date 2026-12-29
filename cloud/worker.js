const encoder = new TextEncoder();
const maxCatalog = 1_500_000;
const maxImage = 10 * 1024 * 1024;
const mediaPath = /^\/media\/[a-f0-9]{64}$/;
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (status, message) => json({ message }, status);

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function body(request, limit) {
  if (Number(request.headers.get("content-length")) > limit) throw error(413, "Слишком большой файл или каталог.");
  const reader = request.body?.getReader();
  if (!reader) throw error(400, "Нет данных.");
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw error(413, "Слишком большой файл или каталог.");
    }
    chunks.push(value);
  }
  return new Blob(chunks);
}

async function readJson(request, limit) {
  const data = await body(request, limit);
  try { return JSON.parse(await data.text()); }
  catch { throw error(400, "Неверный формат данных."); }
}

const text = v => typeof v === "string";
const list = (v, check) => Array.isArray(v) && v.every(check);
const metric = v => v && text(v.value) && text(v.label);
const media = (value, origin) => !value || (text(value) && (
  /^\/assets\/cases\/[a-z0-9-]+\.svg$/.test(value) ||
  (value.startsWith(origin + "/") && mediaPath.test(value.slice(origin.length)))
));

export function validCatalog(cases, origin) {
  if (!Array.isArray(cases) || cases.length > 500) return false;
  const ids = new Set();
  return cases.every(item => {
    if (!item || !text(item.id) || !/^[\p{L}\d_-]{1,200}$/u.test(item.id) || ids.has(item.id)) return false;
    ids.add(item.id);
    if (item.previousPaths != null && !list(item.previousPaths, path =>
      text(path) && /^\/works\/[a-z0-9-]+\/$/.test(path))) return false;
    if (!text(item.href) || (!/^\/?works\/[a-z0-9-]+\/$/.test(item.href) &&
      item.href !== "/works/generated-case.html?id=" + encodeURIComponent(item.id))) return false;
    if (![item.title, item.client, item.description].every(text) || !item.title.trim() ||
        !list(item.categories, text) || !list(item.tags, text) || !list(item.metrics, metric) ||
        !media(item.cover, origin) ||
        (item.overlayColor != null && !/^#[0-9a-f]{6}$/i.test(item.overlayColor))) return false;
    if (item.coverCrop && !["x","y","w","h"].every(k => Number.isFinite(item.coverCrop[k]) &&
        item.coverCrop[k] >= 0 && item.coverCrop[k] <= 1)) return false;
    return list(item.blocks, block => block &&
      ["problem","issues","tasks","image","results","metrics","heading","text","team"].includes(block.type) &&
      (block.type !== "issues" || list(block.issues, row => row && text(row.title) && text(row.description) && text(row.icon))) &&
      ["title","subtitle","content","label","problem","goal","problemTitle","goalTitle","chapter"].every(k => block[k] == null || text(block[k])) &&
      (block.imageWidth == null || ["wide", "column"].includes(block.imageWidth)) &&
      (!block.tasks || list(block.tasks, text)) && (!block.results || list(block.results, metric)) &&
      media(block.image, origin));
  });
}

const cookieName = "__Host-ruiks-editor";
const cookieSeconds = 400 * 86400;
function sessionResponse(token) {
  const response = json({ ok: true });
  response.headers.set("Set-Cookie", `${cookieName}=${token}; Path=/; Max-Age=${token ? cookieSeconds : 0}; HttpOnly; Secure; SameSite=None; Partitioned`);
  return response;
}

async function login(request, env, persistent) {
  if (!env.ADMIN_DIGEST) return error(503, "Доступ редактора ещё не настроен.");
  const { login, password } = await readJson(request, 2048) || {};
  if (!text(login) || !text(password)) return error(400, "Введите логин и пароль.");
  const now = Date.now();
  const ip = await digest(encoder.encode(request.headers.get("CF-Connecting-IP") || "local"));
  const limit = await env.DB.prepare(
    "INSERT INTO login_attempts VALUES (?,1,?) ON CONFLICT(ip) DO UPDATE SET " +
    "attempts=CASE WHEN expires <= ? THEN 1 ELSE attempts+1 END, " +
    "expires=CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING attempts"
  ).bind(ip, now + 600000, now, now).first();
  if (limit.attempts > 10) return error(429, "Слишком много попыток. Попробуйте через 10 минут.");
  const candidate = await digest(encoder.encode(JSON.stringify([login, password])));
  if (env.ADMIN_DIGEST.length !== 64 || !crypto.subtle.timingSafeEqual(
    encoder.encode(candidate), encoder.encode(env.ADMIN_DIGEST)
  )) return error(401, "Проверьте логин и пароль.");
  const token = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE ip = ? OR expires <= ?").bind(ip, now),
    env.DB.prepare("DELETE FROM sessions WHERE expires <= ?").bind(now),
    env.DB.prepare("INSERT INTO sessions VALUES (?, ?)").bind(await digest(encoder.encode(token)), now + (persistent ? cookieSeconds * 1000 : 8 * 3600000))
  ]);
  return persistent ? sessionResponse(token) : json({ token });
}

function imageType(bytes) {
  const starts = (...signature) => signature.every((n, i) => bytes[i] === n);
  if (starts(255,216,255)) return "image/jpeg";
  if (starts(137,80,78,71,13,10,26,10)) return "image/png";
  const header = new TextDecoder().decode(bytes.slice(0, 12));
  if (/^GIF8[79]a/.test(header)) return "image/gif";
  if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "image/webp";
  if (header.slice(4) === "ftypavif") return "image/avif";
}

async function route(request, env, url) {
  const { pathname, origin } = url;
  if (request.method === "GET" && pathname === "/cases") {
    const row = await env.DB.prepare("SELECT version,content FROM catalog WHERE id=1").first();
    return json({ version: row.version, cases: JSON.parse(row.content) });
  }
  if (request.method === "GET" && mediaPath.test(pathname)) {
    const object = await env.MEDIA.get(pathname.slice(7));
    if (!object) return error(404, "Изображение не найдено.");
    return new Response(object.body, { headers: {
      "Content-Type": object.httpMetadata.contentType,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "public, max-age=31536000, immutable"
    } });
  }
  // Cookie requests must pass both the origin allowlist and a CORS preflight.
  const persistent = Boolean(request.headers.get("Origin")) && request.headers.get("X-Ruiks-Editor") === "1";
  if (request.method === "POST" && pathname === "/login") return login(request, env, persistent);
  const bearer = request.headers.get("Authorization");
  const token = persistent
    ? request.headers.get("Cookie")?.split(/;\s*/).find(pair => pair.startsWith(cookieName + "="))?.slice(cookieName.length + 1)
    : bearer?.startsWith("Bearer ") && bearer.slice(7);
  if (!token) return error(401, "Требуется вход.");
  const key = await digest(encoder.encode(token));
  if (!await env.DB.prepare("SELECT 1 FROM sessions WHERE digest=? AND expires>?").bind(key, Date.now()).first()) {
    return error(401, "Войдите снова. Срок сессии истёк.");
  }
  if (request.method === "POST" && pathname === "/logout") {
    await env.DB.prepare("DELETE FROM sessions WHERE digest=?").bind(key).run();
    return persistent ? sessionResponse("") : json({ ok: true });
  }
  if (request.method === "POST" && pathname === "/session" && persistent) {
    await env.DB.prepare("UPDATE sessions SET expires=? WHERE digest=?").bind(Date.now() + cookieSeconds * 1000, key).run();
    return sessionResponse(token);
  }
  if (request.method === "POST" && pathname === "/media") {
    const bytes = new Uint8Array(await (await body(request, maxImage)).arrayBuffer());
    const contentType = imageType(bytes);
    if (!contentType) return error(415, "Поддерживаются JPEG, PNG, GIF, WebP и AVIF.");
    const id = await digest(bytes);
    await env.MEDIA.put(id, bytes, { httpMetadata: { contentType } });
    return json({ url: origin + "/media/" + id });
  }
  if (request.method === "PUT" && pathname === "/cases") {
    const { version, cases } = await readJson(request, maxCatalog) || {};
    if (!Number.isSafeInteger(version) || !validCatalog(cases, origin)) return error(400, "Проверьте данные кейса.");
    // The ordered catalog and revision are committed together, never partially.
    const result = await env.DB.prepare("UPDATE catalog SET version=version+1,content=? WHERE id=1 AND version=?")
      .bind(JSON.stringify(cases), version).run();
    if (!result.meta.changes) return error(409, "Каталог изменился на другом устройстве. Обновите страницу перед повторной правкой.");
    return json({ version: version + 1 });
  }
  return error(404, "Нет такого адреса.");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const local = ["127.0.0.1", "localhost"].includes(url.hostname);
    const origins = [env.SITE_ORIGIN, ...(env.ADDITIONAL_SITE_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean)];
    const allowed = origins.includes(origin) || (local && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin));
    if (origin && !allowed) return error(403, "Источник не разрешён.");
    let response;
    try {
      response = request.method === "OPTIONS" ? new Response(null, { status: 204 }) : await route(request, env, url);
    } catch (e) {
      response = e instanceof Response ? e : error(503, "Хранилище временно недоступно.");
    }
    if (allowed && origin) {
      response.headers.set("Access-Control-Allow-Origin", origin);
      response.headers.set("Access-Control-Allow-Credentials", "true");
    }
    response.headers.set("Vary", "Origin");
    response.headers.set("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Ruiks-Editor");
    return response;
  }
};
