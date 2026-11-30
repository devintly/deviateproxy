#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");

function resolveSrc(file) {
  const common = path.join(ROOT, "src", "common", file);
  if (fs.existsSync(common)) return common;
  return path.join(ROOT, file);
}

function load(file, sandbox) {
  vm.runInContext(fs.readFileSync(resolveSrc(file), "utf8"), sandbox, { filename: file });
}

const sandbox = { console, module: { exports: {} }, self: {} };
sandbox.exports = sandbox.module.exports;
vm.createContext(sandbox);
load("pac-parse.js", sandbox);
load("list-ingest.js", sandbox);
const api = sandbox.ListIngest || sandbox.self.ListIngest || sandbox.module.exports;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

assert(api.isPacUrl("https://x.test/proxy.pac"), "pac url");
assert(!api.isPacUrl("https://x.test/list.txt"), "txt url");

const domains = api.parseList("example.com\n# skip\nsub.example.org\n0.0.0.0 ads.test");
assert(domains.includes("example.com"), "plain domain");
assert(domains.includes("sub.example.org"), "plain host");
assert(domains.includes("ads.test"), "hosts file");

// Маска пользователя должна доживать до хранилища без правок.
const masked = api.parseList("*.example.com\nplain.org\n*.wild.net\n");
assert(masked.includes("*.example.com"), "wildcard kept as typed, got " + masked.join(","));
assert(masked.includes("*.wild.net"), "second wildcard kept");
assert(masked.includes("plain.org"), "plain domain kept without mask");
assert(!masked.includes("example.com"), "wildcard must not be flattened");

// Обе формы одного домена в списке равнозначны, поэтому остаётся одна запись.
const collapsed = api.parseList("example.com\n*.example.com\n");
assert(collapsed.length === 1 && collapsed[0] === "*.example.com", "duplicate forms collapse to the mask, got " + collapsed.join(","));
const collapsedReverse = api.parseList("*.dup.com\ndup.com\n");
assert(collapsedReverse.length === 1 && collapsedReverse[0] === "*.dup.com", "order must not change the result");
assert(api.parseList("*.example.com\n*.example.com\n").length === 1, "repeated mask stored once");

// Punycode TLD и IPv4 должны сохраняться, а localhost/0.0.0.0 отбрасываться
const extraParsed = api.parseList("site.xn--p1ai\n8.8.8.8\n0.0.0.0 localhost\n127.0.0.1\n");
assert(extraParsed.includes("site.xn--p1ai"), "punycode TLD kept");
assert(extraParsed.includes("8.8.8.8"), "public IPv4 kept");
assert(!extraParsed.includes("localhost") && !extraParsed.includes("127.0.0.1"), "loopback rejected");

const txt = api.ingestRemote("https://x.test/list.txt", "ok.example\n");
assert(txt.format === "txt", "txt ingest");
assert(txt.domains.includes("ok.example"), "txt domain");

let htmlErr = "";
try { api.ingestRemote("https://x.test/list.pac", "<!DOCTYPE html><html><body>IPFS</body></html>"); }
catch (e) { htmlErr = e.message; }
assert(/HTML/i.test(htmlErr), "html rejected");

api.ingestRemoteAsync("https://x.test/list.txt", "async.example\n").then(res => {
  assert(res.format === "txt", "async fallback txt");
  assert(res.domains.includes("async.example"), "async fallback domain");
  console.log("test-list-ingest: ok");
}).catch(err => {
  console.error(err);
  process.exit(1);
});
