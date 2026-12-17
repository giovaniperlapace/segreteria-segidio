import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(path, mocks={}) {
  const js = ts.transpileModule(readFileSync(new URL(path, import.meta.url),'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const m={exports:{}}; new Function('require','module','exports',js)(id=>id in mocks?mocks[id]:require(id),m,m.exports);return m.exports;
}
const { proposalNotice } = load('../../src/lib/email/proposal-notice.ts');
const url = 'https://example.org/dashboard/proposals/7';
const notice = proposalNotice('Anna', 'Cena', '2026-12-17T23:30:00Z', url);
assert.match(notice.subject, /Cena.*18 dicembre 2026/);
assert.ok(notice.body.startsWith('Ciao Anna,'));
assert.ok(notice.body.includes(`Ecco il link dove troverai i tuoi contatti da invitare per l’evento «Cena» del 18 dicembre 2026.

Apri le proposte di invito
${url}

Ti chiediamo`));
assert.ok(notice.body.includes('Con il tasto modifica, laddove necessario, puoi aggiornare i dati del contatto.'));
assert.ok(notice.body.includes('mandare una mail con i nuovi nominativi da inserire.'));

const profiles = ['a', 'b'].map(id => ({ id, full_name: id, email: id + '@example.org' }));
const calls = [], messages = [];
const db = {
  from() { return this; }, select() { return this; }, in() { return this; },
  eq() { return this; }, data: profiles,
  async rpc(_, args) {
    calls.push(args);
    return { data: args.p_authorizers[0] === 'a' ? 2 : 0 };
  },
};
let fail = false;
const { bulkCreateProposalsAction: submit } = load('../../src/app/dashboard/events/actions.ts', {
  '@/lib/auth/profile': { requireManager: async () => ({}) },
  '@/lib/supabase/server': { createSupabaseServerClient: async () => db },
  '@/lib/supabase/service': {}, '@/lib/supabase/fetch-all': {}, '@/lib/invitations/event-parts': {},
  'next/cache': { revalidatePath() {} },
  '@/lib/email/postmark': { async sendTransactionalEmail(message) {
    messages.push(message);
    if (fail) throw Error('unavailable');
  } },
});
const form = new FormData();
form.set('eventId', '7');
for (const id of ['1','2']) form.append('contactIds', id);
for (const { id } of profiles) {
  form.append('authorizerIds', id);
  form.set('subject-' + id, 'Oggetto');
  form.set('body-' + id, 'Modificato');
}
form.set('to', 'wrong@example.org');
assert.equal((await submit({}, form)).status, 'success');
assert.deepEqual(messages, [{ to: profiles[0].email, subject: 'Oggetto', text: 'Modificato' }]);
fail = true;
assert.match((await submit({}, form)).message, /Proposte salvate, invio email non confermato/);
form.set('body-b', ' ');
assert.equal((await submit({}, form)).status, 'error');
assert.equal(calls.length, 4);
console.log('Proposal notifications passed (mock transport and database).');
