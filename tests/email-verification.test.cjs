// Run with node --test tests/email-verification.test.cjs. No network or database.
const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const origin = "https://test.invalid";
const builder = "/dropship/connected-sites/build";
const address = "fixture@example.invalid";
const digits = "0".repeat(8);

function load(path, modules = {}, globals = {}) {
  const source = readFileSync(join(__dirname, "../src", path), "utf8");
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: path, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  assert.equal(diagnostics.length, 0);
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, URL, URLSearchParams, console, ...globals,
    require(id) { assert.ok(id in modules, id); return modules[id]; },
  });
  return exports;
}

function setup({ status, mfa, invitation, noSession } = {}) {
  const calls = [];
  const auth = {
    async verifyOtp(input) {
      calls.push("verify");
      assert.equal(input.email, address);
      assert.equal(input.type, "email");
      assert.equal(input.token, digits);
      return { data: { session: noSession ? null : {} }, error: status ? {status} : null };
    },
    async exchangeCodeForSession() { calls.push("exchange"); return {}; },
    mfa: { async getAuthenticatorAssuranceLevel() {
      calls.push("mfa");
      return { data: { currentLevel: "aal1", nextLevel: mfa ? "aal2" : "aal1" } };
    }},
  };
  const route = load("app/auth/callback/route.ts", {
    "next/server": { NextResponse: { json: Response.json, redirect: Response.redirect } },
    "@/lib/account-security": load("lib/account-security.ts"),
    "@/lib/supabase/server": { createClient: async () => ({ auth }) },
    "@/lib/record-browser": { recordBrowser: async () => { calls.push("history"); return true; } },
    "@/lib/customer-workspace": { workspace: async () => ({ data: invitation ? [{}] : [] }) },
    "@/lib/rpc": { rpc: async () => { calls.push("account"); return { data: invitation ? [] : ["test"] }; } },
    "@/app/account/open-account": { openAccount: () => assert.fail("unexpected account creation") },
  });
  function post(next = builder, token = digits, source = origin) {
    return route.POST(new Request(origin + "/auth/callback?next=" + encodeURIComponent(next), {
      method: "POST", headers: { origin: source, "content-type": "application/json" },
      body: JSON.stringify({ email: address, token }),
    }));
  }
  return { route, post, calls };
}

test("email and link reach the same builder after all checks", async () => {
  const { route, post, calls } = setup();
  const result = await post();
  assert.equal((await result.json()).next, builder);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const link = await route.GET(new Request(origin + "/auth/callback?code=fixture&next=" + encodeURIComponent(builder)));
  assert.equal(link.headers.get("location"), origin + builder);
  assert.deepEqual(calls, ["verify","mfa","history","account","exchange","mfa","history","account"]);
});
test("MFA precedes account setup and retains destination", async () => {
  const { post, calls } = setup({mfa:true});
  assert.equal((await (await post()).json()).next, "/verify-account?next=" + encodeURIComponent(builder));
  assert.deepEqual(calls, ["verify","mfa"]);
});
test("outstanding invitations take priority", async () => {
  assert.equal((await (await setup({invitation:true}).post()).json()).next, "/account/invitations");
});
test("unsafe destinations fall back locally", async () => {
  for (const next of ["//other.invalid", "https://other.invalid", "/\\other.invalid"]) {
    assert.equal((await (await setup().post(next)).json()).next, "/octo");
  }
});
test("malformed and cross-origin submissions never reach verification", async () => {
  const { post, calls } = setup();
  assert.equal((await post(builder, "wrong")).status, 400);
  assert.equal((await post(builder, digits, "https://other.invalid")).status, 403);
  assert.deepEqual(calls, []);
});
for (const [label, opts, expected] of [
  ["expired", {status:403}, 401], ["throttled", {status:429}, 429],
  ["unavailable", {status:503}, 503], ["missing session", {noSession:true}, 401],
]) test(label + " cannot continue", async () => {
  const { post, calls } = setup(opts);
  const res = await post();
  assert.equal(res.status, expected);
  assert.deepEqual(await res.json(), {ok:false});
  assert.deepEqual(calls, ["verify"]);
});

// Exercise the actual form handlers with deterministic hook state and a local transport.
test("email screen keeps the link, rejects malformed input, retries and suppresses double submit", async () => {
  let i, sent, redirect, requests = 0, value = "bad";
  const state = [];
  const location = { origin, hash:"", search:"?next=" + encodeURIComponent(builder), replace(path){redirect = path;} };
  const { SignInForm } = load("app/sign-in/SignInForm.tsx", {
    "react/jsx-runtime": require("react/jsx-runtime"),
    react: {
      useState(initial) { const n=i++; if (!(n in state)) state[n]=initial; return [state[n], v=>state[n]=v]; },
      useRef(initial) { return state[i++] ??= {current:initial}; },
      useEffect(fn) { if (!state[i++]) { state[i-1]=true; fn(); } },
    },
    "next/image": {}, "next/link": {},
    "@/lib/price-checker-return": load("lib/price-checker-return.ts"),
    "@/lib/supabase/client": { createClient: () => ({auth:{ signInWithOtp: async input => {sent=input;return {};} }}) },
  }, {
    window: {location, addEventListener(){}},
    FormData: class { get(){return value;} },
    fetch: async (url, options) => {
      requests++;
      assert.equal(url, sent.options.emailRedirectTo);
      assert.equal(options.method, "POST");
      assert.equal(options.redirect, "error");
      return setup(requests === 1 ? {status:403} : {}).route.POST(new Request(url, {
        ...options, headers: {...options.headers, origin},
      }));
    },
  });
  function render() {
    i=0;
    const nodes=[];
    function walk(el) {
      if (Array.isArray(el)) return el.forEach(walk);
      if (!el?.props) return;
      nodes.push(el);
      walk(el.props.children);
    }
    walk(SignInForm({entry:null}));
    return type => nodes.find(el=>el.type===type)?.props;
  }
  const event = {preventDefault(){}, currentTarget:{reset(){}}};
  render();
  render()("input").onChange({target:{value:address}});
  await render()("form").onSubmit(event);
  assert.equal(sent.options.emailRedirectTo, origin+"/auth/callback?next="+encodeURIComponent(builder));
  assert.equal(render()("input").autoComplete, "one-time-code");
  await render()("form").onSubmit(event);
  assert.equal(requests,0);
  value=digits;
  await render()("form").onSubmit(event);
  assert.equal(redirect, undefined);
  assert.match(render()("p").children, /expired/);
  const submit=render()("form").onSubmit;
  await Promise.all([submit(event),submit(event)]);
  assert.equal(requests,2);
  assert.equal(redirect,builder);
});
