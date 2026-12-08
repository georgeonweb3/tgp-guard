// Shared helpers for the tgp-guard Concordium testnet registration.
// Testnet only. Seed/keys live in seed.hex (chmod 600) and are never logged.
import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import * as sdk from '@concordium/web-sdk';
import * as dapp from '@concordium/rust-bindings/dapp';

export const WP = 'https://wallet-proxy.testnet.concordium.com';
export const MCP = 'https://agent-registry-mcp.concordium.com';

// Relay mode: when CCD_RELAY is set (Cloudflare Worker fetch proxy), all
// allowlisted testnet traffic is routed through it so the pipeline does not
// depend on VM shell egress. Direct mode remains the default.
const RELAY = process.env.CCD_RELAY;
const RELAY_HOSTS = new Set([
  'wallet-proxy.testnet.concordium.com',
  'id-service.testnet.concordium.com',
  'grpc.testnet.concordium.com',
  'agent-registry-mcp.concordium.com',
  'wallet.testnet.concordium.com',
  'raw.githubusercontent.com',
]);
export const GRPC_URL = RELAY
  ? `${RELAY}/p/grpc.testnet.concordium.com`
  : 'https://grpc.testnet.concordium.com';
if (RELAY) {
  const origFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    try {
      const url = new URL(u);
      if (RELAY_HOSTS.has(url.hostname)) {
        return origFetch(`${RELAY}/p/${url.hostname}${url.pathname}${url.search}`, init);
      }
    } catch { /* fall through */ }
    return origFetch(input, init);
  };
}
export const REGISTRY = { index: 12802n, subindex: 0n }; // canonical CIS-8004 testnet registry
export const CARD_URL =
  'https://raw.githubusercontent.com/georgeonweb3/tgp-guard/main/concordium/agent-card.json';
export const EXPLORER_TX = (h) => `https://ccdexplorer.io/testnet/transaction/${h}`;
export const EXPLORER_ACC = (a) => `https://ccdexplorer.io/testnet/account/${a}`;
export const EXPLORER_INST = (i, s) => `https://ccdexplorer.io/testnet/instance/${i}/${s}`;

const dir = new URL('.', import.meta.url);
export const p = (name) => new URL(name, dir);
const LOG = p('run.log');
export function log(...a) {
  const line = `[${new Date().toISOString()}] ` + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  console.log(line);
  appendFileSync(LOG, line + '\n');
}

const STATE_FILE = p('state.json');
export const S = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : {};
export function save() {
  writeFileSync(STATE_FILE, JSON.stringify(S, null, 1));
}

export function loadOrCreateSeed() {
  const f = p('seed.hex');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const seed = randomBytes(64).toString('hex');
  writeFileSync(f, seed + '\n', { mode: 0o600 });
  log('seed generated and stored (chmod 600)');
  return seed;
}

export const client = new sdk.ConcordiumGRPCWebClient(GRPC_URL, 20000);

export async function fetchJson(url, opts = {}, timeoutMs = 30000) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  const text = await r.text();
  try {
    return { status: r.status, json: JSON.parse(text), text };
  } catch {
    return { status: r.status, json: null, text };
  }
}

export async function getIpContext() {
  const { json: provs } = await fetchJson(`${WP}/v1/ip_info`);
  const p0 = provs.find((x) => x.ipInfo?.ipIdentity === 0);
  if (!p0) throw new Error('testnet IP (ipIdentity 0) not found in ip_info');
  const gp = await client.getCryptographicParameters();
  const ars = [];
  for await (const a of client.getAnonymityRevokers()) ars.push(a);
  const arsInfos = Object.fromEntries(ars.map((a) => [String(a.arIdentity), a]));
  return { p0, gp, arsInfos, arCount: ars.length };
}

export async function waitFinalized(hashHex, label) {
  const h = sdk.TransactionHash.fromHexString(hashHex);
  for (let i = 0; i < 30; i++) {
    const s = await client.waitForTransactionFinalization(h, 20000).catch(() => null);
    if (s) {
      const json = JSON.stringify(s, (_k, v) => (typeof v === 'bigint' ? String(v) : v));
      writeFileSync(p(`summary_${label}.json`), json);
      const failed = json.match(/"transactionType":"failed".*?"rejectReason":\{"tag":"(\w+)","contents":"?([^"}]*)"?/);
      log(label, 'finalized', failed ? `REJECTED ${failed[1]} ${failed[2]}` : 'ok');
      return { summary: s, json, failed: failed ? { tag: failed[1], contents: failed[2] } : null };
    }
  }
  throw new Error(`${label} not finalized in time`);
}

export async function sendSigned(tx, signer) {
  const sig = await sdk.signTransaction(tx, signer);
  const hash = await client.sendAccountTransaction(tx, sig);
  return sdk.TransactionHash.toHexString(hash);
}

export async function accountUpdate(signer, senderBase58, receiveName, paramBytes, energy = 5000n) {
  const sender = sdk.AccountAddress.fromBase58(senderBase58);
  const nfo = await client.getNextAccountNonce(sender);
  const nonce = nfo.seqNumber ?? nfo.nonce;
  const tx = {
    type: sdk.AccountTransactionType.Update,
    header: {
      expiry: sdk.TransactionExpiry.fromDate(new Date(Date.now() + 10 * 60 * 1000)),
      nonce,
      sender,
    },
    payload: {
      amount: sdk.CcdAmount.zero(),
      address: REGISTRY,
      receiveName: sdk.ReceiveName.fromString(receiveName),
      message: sdk.Parameter.fromBuffer(paramBytes),
      maxContractExecutionEnergy: sdk.Energy.create(energy),
    },
  };
  return sendSigned(tx, signer);
}

// --- CIS-8004 schema: fetched from the on-chain module, never from a local file ---
function extractSchemaHex(wasmBytes) {
  const b = Buffer.from(wasmBytes);
  const readUleb = (off) => {
    let r = 0, s = 0, i = off;
    while (true) {
      const x = b[i++];
      r |= (x & 0x7f) << s;
      if (!(x & 0x80)) break;
      s += 7;
    }
    return [r, i];
  };
  let off = 8;
  while (off < b.length) {
    const id = b[off];
    const [size, p0] = readUleb(off + 1);
    const end = p0 + size;
    if (id === 0) {
      const [nlen, q] = readUleb(p0);
      if (b.subarray(q, q + nlen).toString('utf8') === 'concordium-schema') {
        return b.subarray(q + nlen, end).toString('hex');
      }
    }
    off = end;
  }
  throw new Error('concordium-schema custom section not found in module');
}

export async function getRegistrySchema() {
  if (S.schemaHex) return S.schemaHex;
  const info = await client.getInstanceInfo(REGISTRY);
  const moduleRef = info.moduleRef ?? info.sourceModule;
  log('registry moduleRef:', JSON.stringify(moduleRef)?.slice(0, 120));
  const mod = await client.getModuleSource(moduleRef);
  const source = mod.source ?? mod.moduleSource ?? mod;
  const hex = extractSchemaHex(source);
  S.schemaHex = hex;
  S.moduleRef = typeof moduleRef === 'string' ? moduleRef : sdk.ModuleReference.toHexString(moduleRef);
  save();
  log('schema fetched from chain, bytes:', hex.length / 2);
  return hex;
}

export const serRecv = (schemaHex, fn, json) =>
  Buffer.from(dapp.serializeReceiveContractParameters(JSON.stringify(json), schemaHex, 'CIS-8004', fn, 0, true), 'hex');
export const deRet = (schemaHex, fn, bytes) =>
  JSON.parse(dapp.deserializeReceiveReturnValue(Buffer.from(sdk.ReturnValue.toBuffer(bytes)).toString('hex'), schemaHex, 'CIS-8004', fn, 0, true));

// --- CIS-4 v2 token address (badge) ---
function uleb(n) {
  const out = [];
  let v = BigInt(n);
  while (true) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) out.push(b | 0x80);
    else { out.push(b); break; }
  }
  return Buffer.from(out);
}
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58encode(buf) {
  let n = 0n;
  for (const x of buf) n = (n << 8n) | BigInt(x);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const x of buf) { if (x === 0) out = '1' + out; else break; }
  return out;
}
export function badgeAddress(index, subindex, tokenIdLeHex) {
  const payload = Buffer.concat([Buffer.from([2]), uleb(index), uleb(subindex), Buffer.from(tokenIdLeHex, 'hex')]);
  const chk = createHash('sha256').update(createHash('sha256').update(payload).digest()).digest().subarray(0, 4);
  return b58encode(Buffer.concat([payload, chk]));
}

export const sha256hex = (buf) => createHash('sha256').update(buf).digest('hex');
