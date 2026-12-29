import test from "node:test";
import assert from "node:assert/strict";
import { caseLinks, findCase, nextCase } from "./CaseLinks.js";

test("client paths replace old static and generated links without breaking bookmarks", () => {
  const cases = caseLinks([
    { edited: true, client: "Инстат", id: "first", href: "works/education-lms/" },
    { edited: true, client: "Ovid Real Estate", id: "two", href: "/works/generated-case.html?id=two" }
  ]);
  assert.deepEqual(cases.map(item => item.href), ["/works/instat/", "/works/ovid-real-estate/"]);
  assert.equal(findCase(cases, "/works/education-lms/index.html"), cases[0]);
  assert.equal(findCase(cases, "/works/generated-case.html", "two"), cases[1]);
  const renamed = caseLinks([{ ...cases[0], client: "Новый клиент" }, cases[1]]);
  assert.equal(renamed[0].href, "/works/novyy-klient/");
  for (const path of ["/works/instat", "/works/education-lms/", renamed[0].href]) {
    assert.equal(findCase(renamed, path), renamed[0]);
  }
});

test("duplicate clients keep distinct paths across reorder and navigation wraps", () => {
  const first = { client: "Acme", edited: true, id: "one", href: "/works/acme/" };
  const cases = caseLinks([{ edited: true, client: "ACME!", id: "two" }, first]);
  assert.equal(cases[0].href, "/works/acme-2/");
  assert.equal(cases[1].href, first.href);
  const reversed = [...cases].reverse();
  assert.deepEqual(caseLinks(reversed), reversed);
  assert.equal(nextCase(cases, cases[0]), cases[1]);
  assert.equal(nextCase(cases, cases[1]), cases[0]);
  assert.equal(nextCase([first], first), null);
});
