import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "./contact/index.js";

const config = { SMTP_USER: "sender@example.org", SMTP_PASSWORD: "test-only", SMARTCAPTCHA_SECRET: "test-only" };
const form = { email: "test@example.org", privacy: true, mailing: false, token: "test-token",
  name: "<test>", message: "Первый\nВторой", source: ["Блог", "Поиск"], budget: "до 1 млн рублей" };
const headers = { Origin: new URL("https://руикс.рф").origin, "Content-Type": "application/json" };
const event = values => ({ httpMethod: "POST", headers, body: JSON.stringify({ ...form, ...values }) });
const accepted = { accepted: ["hello@ruiks.ru"] };

test("mail: Timeweb acceptance required, fixed recipient, escaped HTML, no secrets", async () => {
  let message;
  const handler = createHandler(config, async token => token === form.token, async msg => {
    message = msg;
    return accepted;
  });
  const request = event({ to: "other@example.org" });
  request.body = Buffer.from(request.body).toString("base64");
  const response = await handler({ ...request, isBase64Encoded: true });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), { code: "accepted" });
  assert.equal(message.to, "hello@ruiks.ru");
  assert.equal(message.replyTo, form.email);
  assert.match(message.html, /&lt;test&gt;/);
  assert.match(message.text, /Блог, Поиск/);
  assert.match(message.text, /Рассылка: Нет согласия/);
  assert.ok(!JSON.stringify(message).includes(form.token));
  assert.equal((await handler(event({ email: "", phone: "+7 (900) 000-00-00" }))).statusCode, 200);
  assert.equal(message.replyTo, undefined);
});

test("mail: validation and captcha prevent delivery", async () => {
  let attempts = 0;
  const handler = createHandler(config, async () => false, async () => { attempts++; });
  const options = await handler({ headers, httpMethod: "OPTIONS" });
  assert.equal(options.statusCode, 204);
  assert.equal(options.headers["Access-Control-Allow-Origin"], headers.Origin);
  assert.equal((await handler({ ...event(), headers: { Origin: "https://other.example" } })).statusCode, 403);
  for (const change of [{ privacy: false }, { email: "" }, { token: "" }, { message: "a".repeat(4001) },
    { email: "a@example.org\r\nBcc: other@example.org" }, { phone: "12" }, { source: ["invalid"] }]) {
    assert.equal((await handler(event(change))).statusCode, 400);
  }
  assert.equal((await handler(event())).statusCode, 403);
  assert.equal(attempts, 0);
});

test("mail: unconfigured, failed or rejected delivery never returns success", async () => {
  for (const deliver of [async () => ({ accepted: [] }), async () => { throw Error("sensitive info"); }]) {
    const response = await createHandler(config, async () => true, deliver)(event());
    assert.equal(response.statusCode, 503);
    assert.deepEqual(JSON.parse(response.body), { code: "unavailable" });
  }
  assert.equal((await createHandler({})(event())).statusCode, 503);
});
