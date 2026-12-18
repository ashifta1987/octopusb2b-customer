import test from "node:test";
import assert from "node:assert/strict";
import { retryTarget, retryPush } from "../src/lib/channel-snapshot.ts";

const failed = {
  id: "job-1", kind: "push", status: "failed", connection: "store-1",
  retryable: true, shop: "example.myshopify.com", publish_as: "ACTIVE",
};

async function submit(current, confirmations, original = failed, error = null) {
  const writes = [];
  const db = {
    async rpc(name, args) {
      if (name === "customer_channel_snapshot") return {data: {issues: current}, error};
      assert.equal(name, "customer_channel_retry");
      writes.push(args);
      return {data: {queued: 1}, error: null};
    },
  };
  const form = new FormData();
  confirmations.forEach(value => form.append("confirm", value));
  const result = await retryPush(db, retryTarget(original), "request-1", form);
  return {writes, result};
}

test("retry targets require an eligible failed push and a known publication status", () => {
  for (const patch of [
    {retryable: false}, {kind: "unlink"}, {status: "done"}, {status: "blocked"},
    {connection: ""}, {id: ""}, {shop: ""}, {publish_as: null}, {publish_as: "ARCHIVED"},
  ]) assert.equal(retryTarget({...failed, ...patch}), null);
});

test("only the confirmed job uses the original batch status, even if the default differs", async () => {
  for (const status of ["ACTIVE", "DRAFT"]) {
    const issue = {...failed, publish_as: status};
    const {writes, result} = await submit([{...failed, id: "other"}, issue], [status], issue);
    assert.deepEqual(writes, [{job: issue.id, connection_id: issue.connection, request_key: "request-1"}]);
    assert.equal(result.data.queued, 1);
  }
});

test("missing, old, ambiguous and opposite confirmations never queue a push", async () => {
  for (const values of [[], ["yes"], ["DRAFT"], ["ACTIVE", "DRAFT"]]) {
    assert.deepEqual(await submit([failed], values), {writes: [], result: null});
  }
  const draft = {...failed, publish_as: "DRAFT"};
  assert.deepEqual((await submit([draft], ["ACTIVE"], draft)).writes, []);
});

test("recheck current permission, failure, status and store before retrying", async () => {
  for (const patch of [
    {id: "other"}, {status: "done"}, {retryable: false}, {connection: "store-2"},
    {shop: "other.myshopify.com"}, {publish_as: "DRAFT"}, {publish_as: null},
  ]) assert.deepEqual((await submit([{...failed, ...patch}], ["ACTIVE"])).writes, []);
  assert.deepEqual((await submit([], ["ACTIVE"])).writes, []);
  assert.deepEqual((await submit([failed], ["ACTIVE"], failed, {code: "42501"})).writes, []);
});
