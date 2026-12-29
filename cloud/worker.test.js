import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

test("isolated catalog: authentication, media, revisions and logout", async t => {
  const credentials = { login: "test", password: randomUUID() };
  const origin = new URL("https://руикс.рф").origin;
  const api = "https://cases.example";
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: "cloud/worker.js", compatibilityDate: "2026-06-01",
    d1Databases: ["DB"], r2Buckets: ["MEDIA"],
    bindings: {
      SITE_ORIGIN: origin,
      ADDITIONAL_SITE_ORIGINS: "https://ruiks.ru",
      ADMIN_DIGEST: createHash("sha256").update(JSON.stringify(Object.values(credentials))).digest("hex"),
    }
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  const schema = readFileSync("cloud/schema.sql", "utf8");
  await db.batch(schema.split(";").filter(s => s.trim()).map(s => db.prepare(s)));
  const request = (path, method, body, token, site = origin, headers = {}) => mf.dispatchFetch(api + path, {
    method, headers: { Origin: site, ...(token ? { Authorization: "Bearer " + token } : {}), ...headers },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body)
  });

  const empty = await request("/cases", "GET");
  assert.equal(empty.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual(await empty.json(), { version: 0, cases: null });
  assert.equal((await request("/cases", "OPTIONS", undefined, null, "https://other.example")).status, 403);
  const secondDomain = await request("/cases", "GET", undefined, null, "https://ruiks.ru");
  assert.equal(secondDomain.status, 200);
  assert.equal(secondDomain.headers.get("Access-Control-Allow-Origin"), "https://ruiks.ru");
  assert.equal(secondDomain.headers.get("Vary"), "Origin");
  const preflight = await request("/cases", "OPTIONS", undefined, null, "https://ruiks.ru");
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://ruiks.ru");
  assert.equal((await request("/cases", "PUT", {}, null, "https://ruiks.ru")).status, 401);
  assert.equal((await request("/cases", "GET", undefined, null, "https://ruiks.ru.other.example")).status, 403);
  assert.equal((await request("/cases", "PUT", {})).status, 401);
  assert.equal((await request("/media", "POST", {})).status, 401);
  assert.equal((await request("/login", "POST", { ...credentials, password: "wrong" })).status, 401);
  const { token } = await (await request("/login", "POST", credentials)).json();
  assert.ok(token);
  const editor = { "X-Ruiks-Editor": "1" };
  const login = await request("/login", "POST", credentials, null, origin, editor);
  assert.deepEqual(await login.json(), { ok: true });
  assert.equal(login.headers.get("Access-Control-Allow-Credentials"), "true");
  const cookie = login.headers.get("Set-Cookie");
  assert.match(cookie, /HttpOnly; Secure; SameSite=None; Partitioned/);
  const Cookie = cookie.split(";")[0];
  const session = { ...editor, Cookie };
  assert.equal((await request("/session", "POST", null, null, origin, { Cookie })).status, 401);
  assert.equal((await request("/session", "POST", null, null, "https://other.example", session)).status, 403);
  assert.equal((await request("/session", "POST", null, null, origin, session)).status, 200);
  assert.ok(await db.prepare("SELECT 1 FROM sessions WHERE expires > ?").bind(Date.now() + 86400000).first());
  const logout = await request("/logout", "POST", null, null, origin, session);
  assert.match(logout.headers.get("Set-Cookie"), /Max-Age=0/);
  assert.equal((await request("/session", "POST", null, null, origin, session)).status, 401);
  assert.equal((await request("/media", "POST", Buffer.from("not an image"), token)).status, 415);
  const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const { url } = await (await request("/media", "POST", image, token)).json();
  const result = await request(new URL(url).pathname, "GET");
  assert.equal(result.headers.get("Content-Type"), "image/png");
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), image);
  const item = {
    id: "demo", href: "/works/generated-case.html?id=demo", cover: url, website: "https://example.org/project",
    title: "Тест", client: "Клиент", description: "Описание", tags: [], metrics: [],
    categories: ["Онлайн-сервисы"], blocks: [
      { type: "tasks", chapter: "Задачи", tasks: ["Первая задача"] },
      { type: "problem", subtitle: "Контекст", problemTitle: "Было", goalTitle: "Стало" },
      { type: "issues", issues: [{ icon: "Код", title: "Тема", description: "Описание" }] },
      { type: "image", image: url, imageWidth: "wide" },
      { type: "image", image: url, imageWidth: "column" },
      { type: "image", image: url }
    ]
  };
  const save = (version, cases) => request("/cases", "PUT", { version, cases }, token);
  assert.equal((await save(0, [{ ...item, previousPaths: ["https://example.org"] }])).status, 400);
  assert.equal((await save(0, [{ ...item, blocks: [{ type: "problem", subtitle: {} }] }])).status, 400);
  assert.equal((await save(0, [{ ...item, blocks: [{ type: "issues", issues: [{}] }] }])).status, 400);
  assert.equal((await save(0, [{ ...item, blocks: [{ type: "image", imageWidth: "invalid" }] }])).status, 400);
  assert.equal((await save(0, [{ ...item, href: "javascript:void(0)" }])).status, 400);
  assert.equal((await save(0, [item, item])).status, 400);
  assert.equal((await save(0, [{ ...item, cover: "https://other.example/img" }])).status, 400);
  assert.equal((await save(0, [{ ...item, overlayColor: "red;position:absolute" }])).status, 400);
  assert.equal((await save(0, [{ ...item, href: "/works/klient/", previousPaths: ["/works/demo/"], overlayColor: "#245699" }])).status, 200);
  assert.deepEqual(await (await save(1, [item])).json(), { version: 2 });
  assert.equal((await save(0, [])).status, 409);
  assert.deepEqual(await (await request("/cases", "GET")).json(), { version: 2, cases: [item] });
  assert.equal((await save(2, [])).status, 200);
  assert.deepEqual(await (await request("/cases", "GET")).json(), { version: 3, cases: [] });
  assert.equal((await request("/logout", "POST", undefined, token)).status, 200);
  assert.equal((await save(3, [item])).status, 401);
});
