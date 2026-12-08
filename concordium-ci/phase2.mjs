// Phase 2: verify hosted card bytes -> setAgentURI pin -> on-chain + MCP verification -> receipts.
// Run after agent-card.json is pushed to the tgp-guard repo and served at CARD_URL.
import { readFileSync, writeFileSync } from 'node:fs';
import * as sdk from '@concordium/web-sdk';
import {
  MCP, REGISTRY, CARD_URL, EXPLORER_TX, EXPLORER_ACC, EXPLORER_INST,
  log, S, save, p, loadOrCreateSeed, client,
  waitFinalized, accountUpdate, getRegistrySchema, serRecv, deRet, sha256hex,
} from './lib.mjs';

if (!S.tokenId || !S.badge || !S.address) throw new Error('phase1 incomplete; run phase1 first');

const seed = loadOrCreateSeed();
const wallet = sdk.ConcordiumHdWallet.fromHex(seed, 'Testnet');
const signer = sdk.buildBasicAccountSigner(wallet.getAccountSigningKey(0, 0, 0).toString('hex'));

// ---------- verify served card bytes ----------
const localCard = readFileSync(p('agent-card.json'));
let servedText = null;
for (let i = 0; i < 60; i++) {
  const r = await fetch(CARD_URL, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (r && r.status === 200) {
    servedText = await r.text();
    if (Buffer.from(servedText, 'utf8').equals(localCard)) break;
    log('served card differs from local (CDN lag?), retrying');
  }
  await new Promise((res) => setTimeout(res, 10000));
}
if (!servedText || !Buffer.from(servedText, 'utf8').equals(localCard)) {
  throw new Error('hosted card bytes do not match local agent-card.json; re-push and retry');
}
S.cardSha256 = sha256hex(localCard);
save();
log('served card sha256:', S.cardSha256);

// ---------- pin URI + hash on-chain ----------
const schemaHex = await getRegistrySchema();
async function agentState() {
  const res = await client.invokeContract({
    contract: REGISTRY,
    method: sdk.ReceiveName.fromString('CIS-8004.agentOf'),
    parameter: sdk.Parameter.fromBuffer(serRecv(schemaHex, 'agentOf', S.tokenIdHex)),
  });
  if (res.tag !== 'success') throw new Error('agentOf invoke failed');
  return deRet(schemaHex, 'agentOf', res.returnValue);
}
const before = await agentState();
const pinnedBefore = before?.Some?.[0]?.metadata_hash?.Some?.[0];
const pinnedHexBefore = pinnedBefore ? Buffer.from(pinnedBefore).toString('hex') : null;
if (pinnedHexBefore !== S.cardSha256) {
  const param = serRecv(schemaHex, 'setAgentURI', {
    token_id: S.tokenIdHex,
    agent_uri: { Some: [CARD_URL] },
    metadata_hash: { Some: [[...Buffer.from(S.cardSha256, 'hex')]] },
  });
  S.pinTx = await accountUpdate(signer, S.address, 'CIS-8004.setAgentURI', param);
  save();
  log('setAgentURI sent:', S.pinTx, EXPLORER_TX(S.pinTx));
  const { failed } = await waitFinalized(S.pinTx, 'pin');
  if (failed) throw new Error(`setAgentURI rejected: ${failed.tag} ${failed.contents}`);
} else {
  log('on-chain hash already matches card; no repin needed');
}

// ---------- verify ----------
const after = await agentState();
S.agentState = after;
const j = JSON.stringify(after);
const pinned = after?.Some?.[0]?.metadata_hash?.Some?.[0];
S.verify = {
  owner_ok: j.includes(S.address),
  status_active: /"Active"/.test(j),
  uri_pinned: j.includes('raw.githubusercontent.com'),
  hash_pinned: !!pinned && Buffer.from(pinned).toString('hex') === S.cardSha256,
};
save();
log('on-chain verify:', JSON.stringify(S.verify));
if (!S.verify.hash_pinned || !S.verify.owner_ok) throw new Error('on-chain verification failed; inspect state.json');

async function grab(path) {
  const r = await fetch(`${MCP}${path}`, { signal: AbortSignal.timeout(30000) }).catch((e) => null);
  if (!r) return { url: `${MCP}${path}`, status: 'ERR', body: '' };
  return { url: `${MCP}${path}`, status: r.status, body: (await r.text()).slice(0, 12000) };
}
S.mcp = {
  checkBadge: await grab(`/v1/check-badge/${S.badge}?network=testnet`),
  verifyCard: await grab(`/v1/verify-agent-card/${S.badge}?network=testnet`),
  badgeJson: await grab(`/v1/get-badge-JSON/${S.badge}?network=testnet`),
};
save();
log('MCP check-badge:', S.mcp.checkBadge.status, S.mcp.checkBadge.body.slice(0, 300));
log('MCP verify-agent-card:', S.mcp.verifyCard.status, S.mcp.verifyCard.body.slice(0, 300));

// ---------- receipts ----------
S.links = {
  account: EXPLORER_ACC(S.address),
  credentialDeployment: /^[0-9a-f]{64}$/.test(S.credTx ?? '') ? EXPLORER_TX(S.credTx) : EXPLORER_ACC(S.address),
  register: EXPLORER_TX(S.registerTx),
  setAgentURI: S.pinTx ? EXPLORER_TX(S.pinTx) : null,
  registryInstance: EXPLORER_INST(12802, 0),
  agentCard: CARD_URL,
  checkBadge: `${MCP}/v1/check-badge/${S.badge}?network=testnet`,
  verifyCard: `${MCP}/v1/verify-agent-card/${S.badge}?network=testnet`,
  drops: (S.drops ?? []).map(EXPLORER_TX),
};
S.did = `did:ccd:testnet:acc:${S.address}`;
S.agentDid = `ccd:4221332d34e1694168c2a0c0b3fd0f27/cis-2:${S.badge}`;
save();
writeFileSync(p('receipts.json'), JSON.stringify({
  account: S.address, did: S.did, agentDid: S.agentDid,
  tokenId: S.tokenId, tokenIdHex: S.tokenIdHex, badge: S.badge,
  registry: '<12802,0>', cardUrl: CARD_URL, cardSha256: S.cardSha256,
  links: S.links, verify: S.verify,
  mcpCheckBadge: S.mcp.checkBadge.body, mcpVerifyCard: S.mcp.verifyCard.body,
}, null, 1));
log('PHASE2 DONE. badge:', S.badge, '| token:', S.tokenId, '| account:', S.address);
log('CCDExplorer account:', S.links.account);
log('CCDExplorer register tx:', S.links.register);
