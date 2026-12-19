const nodemailer = require("nodemailer");

const site = new URL("https://руикс.рф");
const inbox = "hello@ruiks.ru";
const budgets = ["", "до 1 млн рублей", "от 1 до 3 млн рублей", "от 3 до 5 млн рублей",
  "от 5 до 10 млн рублей", "от 10 млн рублей"];
const sources = ["Поиск", "Блог", "Рейтинги", "Рекомендация", "Соцсети", "Другое"];
const limits = { name: 120, company: 180, phone: 40, email: 254, message: 4000, budget: 40 };
const mailbox = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

function parse(event) {
  if (typeof event.body !== "string" || event.body.length > 32768) return;
  const raw = Buffer.from(event.body, event.isBase64Encoded ? "base64" : "utf8");
  if (raw.length > 24576) return;
  const input = JSON.parse(raw.toString("utf8"));
  if (!input || input.privacy !== true ||
      typeof input.token !== "string" || !input.token || input.token.length > 4096 ||
      !Array.isArray(input.source) || input.source.length > sources.length ||
      !input.source.every(value => sources.includes(value))) return;
  const data = { source: [...new Set(input.source)], token: input.token };
  for (const [field, max] of Object.entries(limits)) {
    const value = input[field] ?? "";
    if (typeof value !== "string" || value.length > max ||
        (field !== "message" && /[\r\n\0]/.test(value))) return;
    data[field] = value.trim();
  }
  if (!budgets.includes(data.budget) || !data.name || !mailbox.test(data.email)) return;
  if (!/^\+?[\d ().-]+$/.test(data.phone) ||
      !/^\d{7,15}$/.test(data.phone.replace(/\D/g, ""))) return;
  return data;
}

async function validate(token, ip, secret) {
  const body = new URLSearchParams({ secret, token });
  if (ip) body.set("ip", ip);
  const response = await fetch("https://smartcaptcha.cloud.yandex.ru/validate", {
    method: "POST", body, signal: AbortSignal.timeout(4500), redirect: "error"
  });
  if (!response.ok) throw new Error("captcha");
  const result = await response.json();
  return result.status === "ok" && [site.hostname, "руикс.рф"].includes(result.host);
}

function mail(data, from) {
  const rows = [
    ["Имя", data.name], ["Телефон", data.phone], ["Почта", data.email],
    ["Компания", data.company], ["Бюджет", data.budget], ["Сообщение", data.message],
    ["Источник", data.source.join(", ")], ["Обработка данных", "Согласие получено"],
    ["Время (UTC)", new Date().toISOString()]
  ].filter(([, value]) => value);
  const escape = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replace(/\r?\n/g, "<br>");
  return {
    from, to: inbox, replyTo: data.email, subject: "Новая заявка с руикс.рф",
    text: rows.map(([key, value]) => key + ": " + value).join("\n"),
    html: '<div style="font:16px/1.5 Arial,sans-serif;color:#2a2e35;max-width:640px">' +
      '<h2 style="font-weight:400">руикс / Новая заявка</h2>' +
      rows.map(([key, value]) => '<p style="border-top:1px solid #e1e6ee;padding-top:12px">' +
        '<small style="color:#646e7c">' + key + '</small><br>' + escape(value) + '</p>').join("") + '</div>'
  };
}

async function send(message, password, createTransport = nodemailer.createTransport) {
  const deliver = port => createTransport({
    host: "smtp.timeweb.ru", port, secure: port === 465, requireTLS: true,
    auth: { user: message.from, pass: password },
    connectionTimeout: 4000, greetingTimeout: 4000, socketTimeout: 8000,
    disableFileAccess: true, disableUrlAccess: true
  }).sendMail(message);
  try { return await deliver(465); }
  catch (error) {
    // Never retry after SMTP could have accepted a message.
    if (error.command !== "CONN" || !["ECONNECTION", "ETIMEDOUT", "ESOCKET"].includes(error.code)) throw error;
    return deliver(587);
  }
}

function createHandler(env, verify = validate, deliver = send) {
  return async event => {
    const headers = {
      "Access-Control-Allow-Origin": site.origin, "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type", "Content-Type": "application/json",
      "Cache-Control": "no-store"
    };
    const reply = (statusCode, code) => ({ statusCode, headers, body: code ? JSON.stringify({ code }) : "" });
    const fields = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    if (fields.origin !== site.origin) return reply(403, "origin");
    if (event.httpMethod === "OPTIONS") return reply(204);
    if (event.httpMethod !== "POST") return reply(405, "method");
    if (fields["content-type"]?.split(";")[0] !== "application/json") return reply(415, "type");
    let data;
    try { data = parse(event); } catch { return reply(400, "invalid"); }
    if (!data) return reply(400, "invalid");
    const { SMTP_USER, SMTP_PASSWORD, SMARTCAPTCHA_SECRET } = env;
    if (!SMTP_USER || !mailbox.test(SMTP_USER) || !SMTP_PASSWORD || !SMARTCAPTCHA_SECRET) {
      return reply(503, "configuration");
    }
    try {
      const verified = await verify(data.token, event.requestContext?.identity?.sourceIp, SMARTCAPTCHA_SECRET);
      if (!verified) return reply(403, "captcha");
    } catch {
      return reply(503, "captcha_unavailable");
    }
    try {
      const result = await deliver(mail(data, SMTP_USER), SMTP_PASSWORD);
      if (result.accepted?.includes(inbox)) return reply(200, "accepted");
    } catch (error) {
      // Only expose fixed categories, never the SMTP response or personal data.
      if (error.code === "EAUTH") return reply(503, "mail_auth");
      if (error.command === "CONN") return reply(503, "mail_connection");
      if (error.code === "ETLS") return reply(503, "mail_tls");
      return reply(503, "mail_delivery");
    }
    return reply(503, "mail_rejected");
  };
}

exports.createHandler = createHandler;
exports.send = send;
exports.handler = createHandler(process.env);
