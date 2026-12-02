"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const migration = read("supabase/migrations/20261202022922_match_message_requests.sql");
const realtimeMigration = read("supabase/migrations/20261202023324_match_message_requests_realtime.sql");
const pendingOnlyMigration = read("supabase/migrations/20261202023352_match_message_requests_insert_pending_only.sql");
const inbox = read("chat.html");
const likes = read("likes.html");
const discovery = read("descubrir.html");
const matches = read("matches.html");

assert.match(migration, /create table public\.match_message_requests/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /requester_id = \(select auth\.uid\(\)\)/i);
assert.match(migration, /recipient_id = \(select auth\.uid\(\)\)/i);
assert.match(migration, /prevent_messages_before_match_request_acceptance/i);
assert.match(migration, /MATCH_REQUEST_PENDING/);
assert.match(migration, /MATCH_REQUEST_REJECTED/);
assert.match(realtimeMigration, /alter publication supabase_realtime add table public\.match_message_requests/i);
assert.match(pendingOnlyMigration, /and status = 'pending'/i);
assert.match(pendingOnlyMigration, /and responded_at is null/i);

for (const id of ["requestsPanel", "receivedRequestsTab", "sentRequestsTab", "requestList"]) {
  assert.ok(inbox.includes(`id="${id}"`), `Missing inbox request UI: ${id}`);
}
assert.match(inbox, /respondToMatchRequest/);
assert.match(inbox, /const status = decision === "accept" \? "accepted" : "rejected"/);
assert.match(inbox, /Match aceptado · empezá a conversar/);

for (const [file, source] of [["likes.html", likes], ["descubrir.html", discovery]]) {
  assert.match(source, /from\(["']match_message_requests["']\)/, `${file} must create a request for a new match`);
  assert.match(source, /requester_id:/, `${file} must set the requester`);
  assert.match(source, /recipient_id:/, `${file} must set the recipient`);
}

assert.match(matches, /href="chat\.html"/, "Match message actions should route through the inbox");

for (const [file, source] of [["chat.html", inbox], ["likes.html", likes], ["descubrir.html", discovery], ["matches.html", matches]]) {
  const scripts = [...source.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(script => script.trim());
  for (const script of scripts) {
    assert.doesNotThrow(() => new Function(script), `Inline JavaScript syntax error in ${file}`);
  }
}

console.log("Match message request checks passed.");
