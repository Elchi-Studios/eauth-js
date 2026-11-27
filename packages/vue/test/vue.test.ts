import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { EAuth } from "@elchi-studios/eauth";
import { APP, CLIENT_ID, ISSUER, browser, issueCode } from "../../eauth/test/browser.ts";

// Vue's DOM renderer takes the document when it is first imported, so the
// one document of these tests exists before Vue is loaded.
const win = new Window({ url: APP });
Object.assign(globalThis, { document: win.document, SVGElement: win.SVGElement, Element: win.Element });
const { createApp, createSSRApp, defineComponent, h, nextTick } = await import("vue");
const { renderToString } = await import("vue/server-renderer");
const { EAuthButton, eauth, useEAuth } = await import("../dist/index.js");

const config = { clientId: CLIENT_ID, redirectUri: `${APP}/callback`, issuer: ISSUER };
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const Who = defineComponent(() => {
  const { user, loading } = useEAuth();
  return () => h("p", { id: "who" }, loading.value ? "loading" : user.value ? user.value.email : "nobody");
});

/** A fresh container in the document, next to the fake browser the core talks to. */
function dom() {
  const container = win.document.createElement("div");
  win.document.body.appendChild(container);
  return { win, container };
}

test("on the server the state says loading, and the button is the bare element", async () => {
  const g = globalThis as Record<string, unknown>;
  const saved = { window: g.window, location: g.location };
  delete g.window;
  delete g.location;
  try {
    const app = createSSRApp({ render: () => [h(Who), h(EAuthButton, { size: "small" })] }).use(eauth(config));
    const html = await renderToString(app);
    assert.match(html, /loading/);
    assert.match(html, /<eauth-button size="small"><\/eauth-button>/);
  } finally {
    Object.assign(g, saved);
  }
});

test("a sign-in completes, and the page returns where it was", async () => {
  const b = browser();
  const { container } = dom();
  await new EAuth(config).signIn({ returnTo: "/orders" });
  b.answer({ code: issueCode(b) });
  let returned = "";
  createApp({ render: () => h(Who) })
    .use(eauth({ ...config, onReturn: (p) => (returned = p) }))
    .mount(container as unknown as Element);
  await wait();
  await nextTick();
  assert.equal(container.querySelector("#who")?.textContent, "anna@example.test");
  assert.equal(returned, "/orders");
});

test("EAuthButton signs up through the plugin's client", async () => {
  const b = browser();
  const { win, container } = dom();
  createApp({ render: () => h(EAuthButton, { text: "signup", shape: "pill", loginHint: "anna@example.test" }) })
    .use(eauth(config))
    .mount(container as unknown as Element);
  await wait();
  const element = container.querySelector("eauth-button")!;
  assert.equal(element.getAttribute("text"), "signup");
  assert.equal(element.getAttribute("shape"), "pill");
  const press = new win.CustomEvent("eauth-click", { cancelable: true, detail: { signup: true } });
  element.dispatchEvent(press);
  await wait();
  assert.equal(press.defaultPrevented, true);
  const q = b.navigations.at(-1)!.searchParams;
  assert.equal(q.get("prompt"), "create");
  assert.equal(q.get("login_hint"), "anna@example.test");
});

test("signUp and switchAccount ask for the sign-up form and the chooser", async () => {
  const b = browser();
  const { container } = dom();
  let state: ReturnType<typeof useEAuth> | undefined;
  createApp(
    defineComponent(() => {
      state = useEAuth();
      return () => null;
    }),
  )
    .use(eauth(config))
    .mount(container as unknown as Element);
  await wait();
  await state!.signUp({ locale: "it" });
  assert.equal(b.navigations.at(-1)!.searchParams.get("prompt"), "create");
  assert.equal(b.navigations.at(-1)!.searchParams.get("ui_locales"), "it");
  await state!.switchAccount();
  assert.equal(b.navigations.at(-1)!.searchParams.get("prompt"), "select_account");
});

test("useEAuth outside the plugin says what is missing", () => {
  const { container } = dom();
  const app = createApp(defineComponent(() => {
    useEAuth();
    return () => null;
  }));
  app.config.warnHandler = () => {};
  assert.throws(() => app.mount(container as unknown as Element), /app\.use\(eauth/);
});
