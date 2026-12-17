import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../../src/lib/invitations/proposal-list.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { approvalReferencesByContact, decisionHistory, groupOpenProposals } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const parts = [{ id: "a", title: "Messa" }, { id: "b", title: "Ricevimento" }];
const pending = { id: 1, contact_id: 1, status: "pending", authorizer: { full_name: "A" } };
const approved = { ...pending, id: 2, status: "approved", part_decisions: { a: true, b: false } };
const other = { ...approved, id: 3, part_decisions: { a: false, b: true } };
const group = (rows, invited = []) => groupOpenProposals(rows, new Set(invited), parts);
assert.equal(group([pending])[0].status, "pending_approval");
assert.equal(group([approved])[0].status, "approved");
assert.deepEqual(group([approved])[0].authorized, [parts[0]]);
assert.equal(group([pending, approved]).length, 1);
assert.equal(group([pending, approved])[0].status, "approved");
assert.deepEqual(group([other, approved])[0].authorized, parts);
assert.deepEqual(group([approved, pending], [1]), []);
assert.deepEqual(group([{ ...pending, status: "excluded" }]), []);
assert.deepEqual(group([{ ...approved, part_decisions: null }])[0].authorized, parts);
assert.equal(groupOpenProposals([approved], new Set(), [])[0].status, "approved");
const attribution = approvalReferencesByContact([
  { ...pending, authorizer_profile_id: "b", authorizer: { full_name: "B" }, decided_by_profile_id: null },
  { ...approved, authorizer_profile_id: "a", decided_by_profile_id: "a" },
  { ...other, contact_id: 2, status: "excluded", authorizer_profile_id: "b", decided_by_profile_id: "b" },
  { ...approved, contact_id: 3, authorizer_profile_id: "a", decided_by_profile_id: "manager" },
], parts);
assert.deepEqual(attribution.get(1), ["A ✓ · Messa"]);
assert.equal(attribution.has(2), false);
assert.deepEqual(attribution.get(3), ["Approvazione registrata dal manager · Messa"]);
console.log("Proposal visibility, authorized parts and attribution after conversion passed");

assert.equal(groupOpenProposals([{...pending, status: "excluded"}], new Set(), parts, true)[0].status, "not_approved");
const entries = decisionHistory([
  { contact_id: 1, actor: "B", decision: "approved", choices: {a:true,b:true}, by_authorizer: false },
  { contact_id: 1, actor: "A", decision: "approved", choices: {a:true,b:false}, by_authorizer: true },
], parts).get(1);
assert.deepEqual(entries.map(row => [row.who, row.outcome]), [
  ["B (manager)", "Approvato · Messa · Ricevimento"],
  ["A (autorizzatore)", "Approvato · Messa"],
]);
