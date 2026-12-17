import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { NextRequest } from "next/server.js";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, mocks) {
  const source = readFileSync(new URL("../../src/" + file, import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", js)(id => mocks[id] ?? require(id), exports);
  return exports;
}

const profile = { id: "p1", email: "one@example.org", active: true };
const record = { profile_id: profile.id, method: "pending", sent_at: "-infinity" };
let passwordWrites = 0;
const outbox = [];
const client = {
  from(table) {
    const row = table === "profiles" ? { ...profile, account_access: record } : record;
    let update;
    const checks = [];
    return {
      select() { return this; },
      update(values) { update = values; return this; },
      eq(key, value) { checks.push(() => row[key] === value); return this; },
      is(key, value) { return this.eq(key, value); },
      lt(key, value) { checks.push(() => row[key] < value); return this; },
      gt(key, value) { checks.push(() => row[key] > value); return this; },
      async maybeSingle() {
        if (!checks.every(check => check())) return { data: null };
        if (update) Object.assign(row, update);
        return { data: { ...row } };
      },
      single() { return this.maybeSingle(); },
    };
  },
  auth: { admin: {
    getUserById: async () => ({ data: { user: profile } }),
    updateUserById: async () => { passwordWrites++; return { error: null }; },
  } },
};
process.env.APP_URL = "https://app.example.org";
const mail = load("lib/email/account-link.ts", {
  "./postmark": { sendTransactionalEmail: async input => outbox.push(input) },
});
const account = load("lib/auth/account.ts", {
  "server-only": {},
  "@/lib/supabase/service": { createSupabaseServiceClient: () => client },
  "@/lib/email/account-link": mail,
});
const latestToken = () => outbox.at(-1).text.match(/#([\w-]{43})/)[1];
const current = () => account.activeAccount("id", profile.id);
assert.equal((await account.inviteUser(profile.id)).status, "success");
const token = latestToken();
assert.notEqual(record.link_digest, token);
assert.match(outbox[0].html, /mode=activate#/);
assert.equal(await account.issueLink(await current()), false);
assert.equal(outbox.length, 1);
assert.ok(await account.linkedAccount(token));
assert.ok(await account.linkedAccount(token));
profile.active = false;
assert.equal(await account.setAccountPassword(token, "unused"), null);
profile.active = true;

const identity = { provider: "google", identity_data: { email_verified: true, email: profile.email } };
const user = { id: profile.id, email: profile.email, identities: [identity] };
let published = 0;
const { GET } = load("app/auth/callback/route.ts", {
  "@/lib/auth/account": account,
  "@/lib/supabase/server": {
    createSupabaseServerClient: async () => ({ auth: {
      getUser: async () => ({ data: { user } }),
      exchangeCodeForSession: async code => ({
        data: { user, session: { provider_token: code === "google" ? "mock" : null } },
      }),
    } }),
    publishLogin: async () => { published++; return true; },
  },
});
async function callback(code, intent = token) {
  const request = new NextRequest("https://app.example.org/auth/callback?" + code, {
    headers: { cookie: "segidio-google=" + intent },
  });
  const result = await GET(request);
  return new URL(result.headers.get("location")).pathname;
}
assert.equal(await callback("token_hash=old&type=magiclink"), "/login");
assert.equal(await callback("code=other"), "/login");
user.id = "other";
assert.equal(await callback("code=google"), "/login");
user.id = profile.id;
identity.identity_data.email_verified = false;
assert.equal(await callback("code=google"), "/login");
identity.identity_data.email_verified = true;
assert.equal(published, 0);
assert.equal(await callback("code=google"), "/dashboard");
assert.equal(record.method, "google");
assert.equal(await callback("code=google"), "/login");
assert.equal(await callback("code=google", "login"), "/dashboard");
assert.equal(await account.setAccountPassword(token, "unused"), null);
assert.equal(await account.issueLink(await current()), false);
assert.equal(passwordWrites, 0);
assert.equal(outbox.length, 1);

record.method = "pending";
assert.ok(await account.issueLink(await current()));
const expiredToken = latestToken();
record.expires_at = "2000-01-01T00:00:00Z";
assert.equal(await account.linkedAccount(expiredToken), null);
record.sent_at = "-infinity";
assert.ok(await account.issueLink(await current()));
const activation = latestToken();
assert.equal(await account.linkedAccount(expiredToken), null);
const attempts = await Promise.all([1, 2].map(() => account.setAccountPassword(activation, "fixture")));
assert.equal(attempts.filter(Boolean).length, 1);
assert.equal(passwordWrites, 1);
assert.equal(record.method, "password");
assert.equal(await account.issueLink(await current(), true), false);
assert.ok(await account.issueLink(await current()));
assert.match(outbox.at(-1).html, /mode=reset#/);
assert.equal(await account.acceptGoogle(user, latestToken()), false);
assert.ok(await account.setAccountPassword(latestToken(), "fixture2"));
assert.equal(passwordWrites, 2);
const { parseNewAccess } = load("lib/auth/password.ts", { "server-only": {} });
const form = new FormData();
assert.ok(parseNewAccess(form).error);
form.set("accessMode", "invite");
assert.deepEqual(parseNewAccess(form), { mode: "invite" });
form.set("accessMode", "password");
for (const invalid of ["short", " ".repeat(15), "à".repeat(37)]) {
  form.set("password", invalid);
  form.set("confirm", invalid);
  assert.ok(parseNewAccess(form).error);
}
const chosen = "  new user fixture  ";
form.set("password", chosen);
assert.ok(parseNewAccess(form).error);
form.set("confirm", chosen);
const access = parseNewAccess(form);
assert.deepEqual(access, { mode: "password", password: chosen });
const initialize = () => account.initializeAccess(profile.id, profile.email, access);
const sent = outbox.length;
for (const method of ["password", "google", "legacy", "setting_password"]) {
  record.method = method;
  assert.equal((await initialize()).status, "error");
}
record.method = "pending";
assert.equal((await account.initializeAccess(profile.id, "other@example.org", access)).status, "error");
profile.active = false;
assert.equal((await initialize()).status, "error");
profile.active = true;
assert.equal(passwordWrites, 2);
const results = await Promise.all([initialize(), initialize()]);
assert.equal(results.filter(result => result.status === "success").length, 1);
assert.ok(!JSON.stringify(results).includes(chosen));
assert.equal(record.method, "password");
assert.equal(passwordWrites, 3);
assert.equal(outbox.length, sent);
assert.equal(await account.acceptGoogle(user, ""), true);
assert.equal(record.method, "password");
record.method = "pending";
assert.equal((await account.initializeAccess(profile.id, profile.email, { mode: "invite" })).status, "success");
assert.equal(outbox.length, sent + 1);
assert.equal((await initialize()).status, "error");
assert.ok(await account.linkedAccount(latestToken()));
assert.equal(passwordWrites, 3);
console.log("Account access: admin creation, invitations, expiry, replay, Google, wrong identity, disabled users and recovery passed.");
