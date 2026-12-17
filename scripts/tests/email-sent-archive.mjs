import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(path,mocks={}) { const js=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText; const m={exports:{}}; new Function('require','module','exports',js)(id=>id in mocks?mocks[id]:require(id),m,m.exports);return m.exports; }
const delivery=load('../../src/lib/email/delivery-evidence.ts', {'./config':{},'../supabase/service':{}});
assert.equal(delivery.validSecret(null,'a'.repeat(32)),false);
assert.equal(delivery.validSecret('a'.repeat(32),'a'.repeat(32)),true);
assert.equal(delivery.validSecret('a'.repeat(31),'a'.repeat(32)),false);
assert.equal(delivery.validSecret('x','x'),false);
assert.equal(delivery.evidence('bad','x@y.org','Delivered','2026-10-22','ok'),null);
assert.equal(delivery.evidence('11111111-1111-1111-1111-111111111111','x@y.org','Opened','2026-10-22','ok'),null);
assert.equal(delivery.evidence('11111111-1111-1111-1111-111111111111','X@Y.org','Delivered','2026-10-22','ok').recipient,'x@y.org');
let rows, logs, appends, existing, failConnect, failFinish, fetches, clientCreations;
const raw='From: segreteriagenerale@santegidio.org\r\nTo: target@example.org\r\nDate: Thu, 22 Oct 2026 10:25:00 +0000\r\nMessage-ID: <original@example.org>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="test"\r\n\r\n--test\r\nContent-Type: text/plain\r\n\r\nInvito\r\n--test\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="invito.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERg==\r\n--test--';
function reset(){rows=[{email_log_id:1,provider_message_id:'11111111-1111-1111-1111-111111111111',status:'pending',recovered:false,attempts:0,lease_until:null,next_attempt_at:'2026-01-01',raw_message:null}];logs=[{id:1,to_email:'target@example.org',status:'sent',provider_message_id:rows[0].provider_message_id}];appends=0;existing=false;failConnect=false;failFinish=false;fetches=0;clientCreations=0;}
const db={from(table){let filters=[],patch=null,one=false,limit=25;const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},neq(k,v){filters.push(r=>r[k]!==v);return q},lte(k,v){filters.push(r=>r[k]<=v);return q},or(){filters.push(r=>!r.lease_until||r.lease_until<new Date().toISOString());return q},order(){return q},limit(v){limit=v;return q},single(){one=true;return q},maybeSingle(){one=true;return q},update(p){patch=p;return q},then(resolve){let data=(table==='email_logs'?logs:rows).filter(r=>filters.every(f=>f(r))).slice(0,limit);if(failFinish&&patch?.status==='archived')return Promise.resolve({error:Error('db failure')}).then(resolve);if(patch)data.forEach(r=>Object.assign(r,patch));return Promise.resolve({data:one?structuredClone(data[0]??null):structuredClone(data),error:null}).then(resolve)}};return q}};
class FakeImap {constructor(){clientCreations++}on(){}async connect(){if(failConnect)throw Error('Sensitive server message')}async list(){return[{path:'[Gmail]/Posta inviata',specialUse:'\\Sent'}]}async getMailboxLock(){return{release(){}}}async search(){return existing?[123]:[]}async append(path,content,flags,date){appends++;assert.equal(content.toString(),raw,'original MIME and attachments preserved byte-for-byte');assert.deepEqual(flags,['\\Seen']);assert.equal(date.toISOString(),'2026-10-22T10:25:00.000Z');existing=true;return{uid:123}}close(){}}
const originals=load('../../src/lib/email/archive-original.ts',{'./badge-attachment':load('../../src/lib/email/badge-attachment.ts'),'../supabase/service':{},'./delivery-evidence':{}});
assert.equal(originals.completeOriginal(raw),true);
assert.equal(originals.completeOriginal(raw.slice(0,-10)+'[MESSAGE TRUNCATED]'),false);
const archive=load('../../src/lib/email/sent-archive.ts',{'./archive-original':{...originals,restoreArchiveOriginal:async(_id,_provider,body)=>body},'imapflow':{ImapFlow:FakeImap},'../supabase/service':{createSupabaseServiceClient:()=>db},'./config':{DEFAULT_EMAIL_FROM:'segreteriagenerale@santegidio.org'},'./delivery-evidence':{...delivery,syncDeliveryEvidence:async()=>{},postmarkRead:async()=>{fetches++;return{Body:raw}}}});
process.env.EMAIL_SENT_ARCHIVE_ENABLED='true';process.env.GMAIL_USER='segreteriagenerale@santegidio.org';process.env.GMAIL_APP_PASSWORD='test';
reset();assert.equal((await archive.processSentArchives()).archived,1);assert.equal(rows[0].status,'archived');assert.equal(appends,1);assert.equal(rows[0].raw_message,raw);await archive.processSentArchives();assert.equal(appends,1);
reset();rows[0].recovered=true;assert.equal((await archive.processSentArchives()).archived,0,'automatic worker excludes scheduled historical recovery');assert.equal((await archive.processSentArchives({logId:1})).archived,1,'explicit recovery processes historical jobs');
reset();await Promise.all([archive.processSentArchives(),archive.processSentArchives()]);assert.equal(appends,1,'concurrent workers claim once');
reset();failFinish=true;assert.equal((await archive.processSentArchives()).failed,1);assert.equal(appends,1);failFinish=false;rows[0].next_attempt_at='2026-01-01';await archive.processSentArchives();assert.equal(appends,1,'lost database acknowledgement reconciles existing Gmail copy');assert.equal(fetches,1,'retry uses saved original even after provider retention');
reset();failConnect=true;await archive.processSentArchives();assert.equal(appends,0);assert.equal(rows[0].last_error,'archive_connection_failed');assert.equal(logs[0].status,'sent','archive errors never change delivery status');assert.ok(rows[0].raw_message);assert.equal((await archive.processSentArchives()).failed,0,'backoff enforced');
reset();rows[0].status='processing';rows[0].lease_until='2026-01-01';existing=true;await archive.processSentArchives();assert.equal(appends,0,'interrupted worker reconciles expired lease');assert.equal(rows[0].status,'archived');
reset();process.env.EMAIL_SENT_ARCHIVE_ENABLED='false';assert.equal((await archive.processSentArchives()).disabled,true);assert.equal(clientCreations,0);
assert.throws(()=>archive.originalHeaders('Subject: missing\r\n\r\ntext'),/original_headers_missing/);
process.env.GMAIL_USER='other@example.org';assert.throws(()=>archive.archiveClient(),/archive_configuration_missing/);
console.log('Archive: original MIME/attachments/date, concurrent claims, failure isolation, durable snapshot, duplicate reconciliation, lease recovery, backoff, disabled mode, mailbox identity and webhook secret validation passed. No real email sent.');
let saved=[], dbDown=false, forbidden=false;
const webhook=load('../../src/app/api/postmark/events/route.ts',{'@/lib/email/delivery-evidence':{...delivery,saveEvidence:async events=>{if(dbDown)throw Error('down');saved.push(...events)}},'@/lib/email/config':{getEmailConfig:()=>({broadcastStream:'broadcast'})},'@/lib/supabase/service':{createSupabaseServiceClient:()=>({from(){const q={select(){return q},eq(){return q},then(resolve){return Promise.resolve({data:[{to_email:'target@example.org',provider_message_id:null}],error:null}).then(resolve)}};return q}})}});
process.env.POSTMARK_WEBHOOK_SECRET='s'.repeat(40);
const payload={MessageID:'11111111-1111-1111-1111-111111111111',MessageStream:'broadcast',RecordType:'Delivery',Recipient:'target@example.org',DeliveredAt:'2026-10-22T10:25:00Z',Details:'250 OK',Metadata:{email_log_id:'1'}};
const request=(p,secret=process.env.POSTMARK_WEBHOOK_SECRET)=>new Request('https://example.org/api/postmark/events',{method:'POST',headers:{'x-postmark-webhook-secret':secret},body:JSON.stringify(p)});
assert.equal((await webhook.POST(request(payload,'wrong'))).status,401);
assert.equal((await webhook.POST(request(payload))).status,200);assert.equal(saved.length,1,'delivery before acceptance write is retained');
assert.equal((await webhook.POST(request({...payload,Recipient:'other@example.org'}))).status,200);assert.equal(saved.length,1,'wrong recipient is ignored');
assert.equal((await webhook.POST(request({...payload,MessageStream:'outbound'}))).status,200);assert.equal(saved.length,1,'only event communications');
dbDown=true;assert.equal((await webhook.POST(request(payload))).status,503,'persistence failure must trigger Postmark retry');
assert.equal((await webhook.POST(request({...payload,Details:'x'.repeat(70000)}))).status,413);
assert.equal((await webhook.POST(request({...payload,DeliveredAt:'invalid'}))).status,400);
const action=load('../../src/app/dashboard/events/email-archive-actions.ts',{'@/lib/auth/profile':{requireManager:async()=>{if(forbidden)throw Error('Forbidden')}},'@/lib/supabase/service':{createSupabaseServiceClient:()=>db},'@/lib/email/delivery-evidence':delivery,'@/lib/email/sent-archive':archive});
forbidden=true;await assert.rejects(action.recoverSentEmailAction(1,1),/Forbidden/);
forbidden=false;assert.match((await action.recoverSentEmailAction(-1,1)).error,/non valido/);
console.log('Webhook: authentication, recipient/stream isolation, early arrival, persistence retry, body limit and timestamps. Recovery: manager authorization and IDs passed.');
let originalNames=['invito.pdf'];
let attachmentContent=Buffer.from('original attachment bytes');
const restore=load('../../src/lib/email/archive-original.ts',{'./badge-attachment':load('../../src/lib/email/badge-attachment.ts'),'../supabase/service':{createSupabaseServiceClient:()=>({from(table){const q={select(){return q},eq(){return q},single(){return q},then(resolve){return Promise.resolve({data:table==='email_logs'?{batch_id:1,to_email:'target@example.org',subject:'Invito'}:[{email_attachments:{file_name:'invito.pdf',content_type:'application/pdf',content_base64:attachmentContent.toString('base64'),file_size_bytes:attachmentContent.length}}],error:null}).then(resolve)}};return q}})},'./delivery-evidence':{syncDeliveryEvidence:async()=>({From:'segreteriagenerale@santegidio.org',Subject:'Invito',TextBody:'Original body',HtmlBody:'<p>Original body</p>',Attachments:originalNames})}});
const reconstructed=await restore.restoreArchiveOriginal(1,'11111111-1111-1111-1111-111111111111',raw.slice(0,-10)+'[MESSAGE TRUNCATED]',{messageId:'<original@example.org>',originalDate:'2026-10-22T10:25:00.000Z'});
assert.equal(restore.completeOriginal(reconstructed),true);
assert.match(reconstructed,/X-Archive-Reconstructed:/);
assert.match(reconstructed,/X-Original-Message-ID: <original@example.org>/);
assert.match(reconstructed,/Message-ID:\s*<archive\.11111111-1111-1111-1111-111111111111@/);
assert.ok(reconstructed.includes(attachmentContent.toString('base64')));
assert.ok(reconstructed.includes('Original body'));
originalNames=['different.pdf'];await assert.rejects(restore.restoreArchiveOriginal(1,'11111111-1111-1111-1111-111111111111','[MESSAGE TRUNCATED]',{messageId:'<original@example.org>',originalDate:'2026-10-22T10:25:00.000Z'}),/archive_attachment_mismatch/);
console.log('Truncated originals: blocked incomplete MIME, restored verified attachment bytes and original date/body, explicit reconstruction headers, attachment-name mismatch rejection passed.');

// Exercise the maximum allowed attachment with an independent MIME parser.
originalNames = ['invito.pdf'];
attachmentContent = randomBytes(6 * 1024 * 1024);
const large = await restore.restoreArchiveOriginal(
  1, '11111111-1111-1111-1111-111111111111',
  raw.slice(0, -10) + '[MESSAGE TRUNCATED]',
  { messageId: '<original@example.org>', originalDate: '2026-10-22T10:25:00.000Z' },
);
assert.equal(restore.completeOriginal(large), true);

const parsed = spawnSync('python3', ['-c', `
import email, email.policy, hashlib, json, sys

message = email.message_from_bytes(sys.stdin.buffer.read(), policy=email.policy.default)
attachments = []
for part in message.iter_attachments():
    data = part.get_payload(decode=True)
    attachments.append({
        'name': part.get_filename(),
        'bytes': len(data),
        'sha256': hashlib.sha256(data).hexdigest(),
    })
print(json.dumps({
    'attachments': attachments,
    'text': message.get_body(preferencelist=('plain',)).get_content(),
    'date': message['Date'],
}))
`], { input: large, encoding: 'utf8' });
if (parsed.error) throw parsed.error;
assert.equal(parsed.status, 0, parsed.stderr);
const decoded = JSON.parse(parsed.stdout);
assert.deepEqual(decoded.attachments, [{
  name: 'invito.pdf',
  bytes: attachmentContent.length,
  sha256: createHash('sha256').update(attachmentContent).digest('hex'),
}]);
assert.match(decoded.text, /Original body/);
assert.equal(new Date(decoded.date).toISOString(), '2026-10-22T10:25:00.000Z');

let largeStored = false;
const largeClient = {
  list: async () => [{ path: 'Sent', specialUse: '\\Sent' }],
  getMailboxLock: async () => ({ release() {} }),
  search: async () => largeStored ? [456] : [],
  async append(_path, content) {
    assert.equal(content.toString(), large, 'IMAP must receive the complete reconstructed message');
    largeStored = true;
    return { uid: 456 };
  },
};
assert.equal((await archive.appendOriginal(largeClient, large)).mailbox_uid, 456);
console.log('Maximum-size archive: 6 MiB attachment reconstructed, independently decoded and SHA-256 verified; complete MIME passed unchanged to IMAP with original date/body.');
