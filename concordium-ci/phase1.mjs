// Phase 1: testnet identity -> account -> funding -> CIS-8004 register -> agent card draft.
// Resumable via state.json. Testnet only; mock testnet IP attributes; nothing revealed on-chain.
import { writeFileSync } from 'node:fs';
import * as sdk from '@concordium/web-sdk';
import {
  WP, MCP, REGISTRY, CARD_URL, EXPLORER_TX, EXPLORER_ACC,
  log, S, save, p, loadOrCreateSeed, client, fetchJson, getIpContext,
  waitFinalized, accountUpdate, getRegistrySchema, serRecv, deRet, badgeAddress,
} from './lib.mjs';

const REDIRECT = 'https://wallet.testnet.concordium.com/callback';

// Identity attributes for the mock testnet IP. No real document numbers.
// DOB from George's on-file details; testnet IP does not verify.
const ATTRS = {
  firstName: 'George',
  lastName: 'Agbe',
  sex: '1',
  dob: '20020724',
  countryOfResidence: 'NG',
  nationality: 'NG',
  idDocType: '0',
  idDocNo: 'NA',
  idDocIssuer: 'NG',
  idDocIssuedAt: '20200101',
  idDocExpiresAt: '20301231',
  nationalIdNo: 'NA',
  taxIdNo: 'NA',
  expiry: '2030-12',
};

const seed = loadOrCreateSeed();
const wallet = sdk.ConcordiumHdWallet.fromHex(seed, 'Testnet');
const signingKey = wallet.getAccountSigningKey(0, 0, 0).toString('hex');
const signer = sdk.buildBasicAccountSigner(signingKey);

// ---------- identity issuance ----------
if (!S.idObject) {
  const { p0, gp, arsInfos, arCount } = await getIpContext();
  S.arsUsed = Object.keys(arsInfos);
  save();
  const idReq = sdk.createIdentityRequest({
    ipInfo: p0.ipInfo, globalContext: gp, arsInfos,
    arThreshold: arCount, seed, net: 'Testnet', identityIndex: 0,
  });
  let url = p0.metadata.issuanceStart + '?' + new URLSearchParams({
    scope: 'identity', response_type: 'code', redirect_uri: REDIRECT,
    state: JSON.stringify({ idObjectRequest: idReq }),
  }).toString();
  let verifierPage = null;
  for (let hop = 0; hop < 8 && !verifierPage; hop++) {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    if (r.status === 200) { verifierPage = url; break; }
    const loc = r.headers.get('location');
    if (!loc) break;
    url = loc.startsWith('http') ? loc : new URL(loc, url).toString();
  }
  if (!verifierPage) throw new Error('verifier form page not reached');
  const page = await (await fetch(verifierPage, { signal: AbortSignal.timeout(20000) })).text();
  writeFileSync(p('verifier_form.html'), page);

  // Collect form inputs; start from page values, override known attribute fields.
  const fields = {};
  for (const m of page.matchAll(/<input[^>]*>/gi)) {
    const name = /name="([^"]+)"/.exec(m[0])?.[1];
    const value = /value="([^"]*)"/.exec(m[0])?.[1] ?? '';
    const type = (/type="([^"]+)"/.exec(m[0])?.[1] ?? 'text').toLowerCase();
    if (!name || type === 'submit' || type === 'button') continue;
    fields[name] = value;
  }
  // <select> fields: record available option values, default to the selected/first option.
  const selectOptions = {};
  for (const m of page.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)) {
    const opts = [...m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>/gi)].map((o) => o[1]);
    const sel = /<option[^>]*selected[^>]*value="([^"]*)"/i.exec(m[2])?.[1] ?? opts[0] ?? '';
    selectOptions[m[1]] = opts;
    fields[m[1]] = sel;
  }
  log('verifier form fields:', Object.keys(fields).join(', '));
  const setField = (candidates, value) => {
    for (const c of candidates) {
      const hit = Object.keys(fields).find((k) => k.toLowerCase() === c.toLowerCase());
      if (hit) {
        // For selects, only set values the form actually offers.
        if (selectOptions[hit] && !selectOptions[hit].includes(value)) return hit;
        fields[hit] = value;
        return hit;
      }
    }
    return null;
  };
  setField(['firstName', 'first_name'], ATTRS.firstName);
  setField(['lastName', 'last_name'], ATTRS.lastName);
  setField(['sex'], ATTRS.sex);
  const dobName = Object.keys(fields).find((k) => ['dob', 'dateofbirth', 'date_of_birth'].includes(k.toLowerCase()));
  if (dobName) {
    fields[dobName] = /^\d{4}-\d{2}-\d{2}$/.test(fields[dobName]) ? '2002-07-24' : ATTRS.dob;
  }
  setField(['countryOfResidence', 'country_of_residence'], ATTRS.countryOfResidence);
  setField(['nationality'], ATTRS.nationality);
  setField(['idDocType', 'id_doc_type'], ATTRS.idDocType);
  setField(['idDocNo', 'id_doc_no'], ATTRS.idDocNo);
  setField(['idDocIssuer', 'id_doc_issuer'], ATTRS.idDocIssuer);
  setField(['idDocIssuedAt', 'id_doc_issued_at'], ATTRS.idDocIssuedAt);
  setField(['idDocExpiresAt', 'id_doc_expires_at'], ATTRS.idDocExpiresAt);
  setField(['nationalIdNo', 'national_id_no'], ATTRS.nationalIdNo);
  setField(['taxIdNo', 'tax_id_no'], ATTRS.taxIdNo);
  setField(['expiry'], ATTRS.expiry);
  delete fields.fail;

  const action = /action="([^"]+)"/.exec(page)?.[1];
  if (!action) throw new Error('verifier form has no action');
  const postUrl = new URL(action, verifierPage).toString();
  const post = await fetch(postUrl, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(30000),
  });
  let codeUri = null;
  let next = post.headers.get('location');
  for (let hop = 0; hop < 8 && !codeUri; hop++) {
    if (!next) break;
    const abs = next.startsWith('http') ? next : new URL(next, postUrl).toString();
    const m = decodeURIComponent(abs).match(/code_uri=(https?:\/\/[^\s&#]+)/);
    if (m) { codeUri = m[1]; break; }
    const r2 = await fetch(abs, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    next = r2.headers.get('location');
  }
  if (!codeUri) throw new Error('no code_uri after verifier form POST');
  S.codeUri = codeUri; save();
  for (let i = 0; i < 15; i++) {
    const { json } = await fetchJson(codeUri, {}, 15000).catch(() => ({ json: null }));
    if (json?.status === 'done') { S.idObject = json.token.identityObject; break; }
    if (json?.status && json.status !== 'pending') log('issuance status:', json.status);
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!S.idObject) throw new Error('identity object not issued in time');
  save();
  log('testnet identity issued, idObject v' + (S.idObject.v ?? '?'));
}

// ---------- credential deployment (creates the account) ----------
if (!S.credTx) {
  const { p0, gp, arsInfos } = await getIpContext();
  const expiry = sdk.TransactionExpiry.fromDate(new Date(Date.now() + 60 * 60 * 1000));
  const input = {
    ipInfo: { ...p0.ipInfo, ipRealName: p0.ipInfo.ipDescription?.name ?? 'Concordium testnet identity provider' },
    globalContext: gp, arsInfos,
    idObject: S.idObject.value ?? S.idObject,
    revealedAttributes: [], credNumber: 0,
    seedAsHex: seed, net: 'Testnet', identityIndex: 0,
  };
  const createTx = sdk.createCredentialTransaction ?? sdk.createCredentialPayload;
  const cdt = createTx(input, expiry);
  const sig = await sdk.signCredentialTransaction(cdt, signingKey);
  const payload = sdk.serializeCredentialDeploymentPayload([sig], cdt);
  S.credId = cdt.unsignedCdi.values?.credId ?? cdt.unsignedCdi.credId;
  S.address = sdk.AccountAddress.toBase58(sdk.getAccountAddress(S.credId));
  S.credHashPending = sdk.getCredentialDeploymentTransactionHash(cdt, [sig]);
  save();
  log('account address (from credId):', S.address);
  const existing = await client.getAccountInfo(sdk.AccountAddress.fromBase58(S.address)).catch(() => null);
  if (existing) {
    S.credTx = S.credTx ?? 'deployed-earlier';
    save();
    log('account already exists on-chain; skipping credential send');
  } else {
    const sent = await client.sendCredentialDeploymentTransaction(payload, expiry);
    if (sent === false) throw new Error('node rejected credential deployment transaction');
    S.credTx = S.credHashPending;
    save();
    log('credential deployment sent:', EXPLORER_TX(S.credTx));
    const { failed } = await waitFinalized(S.credTx, 'cred');
    if (failed) throw new Error(`credential deployment rejected: ${failed.tag} ${failed.contents}`);
  }
}
log('account:', S.address, EXPLORER_ACC(S.address));

// ---------- funding ----------
async function balanceMicro() {
  const info = await client.getAccountInfo(sdk.AccountAddress.fromBase58(S.address)).catch(() => null);
  if (!info) return 0n;
  const m = info.accountAmount ?? info.accountBalance ?? info.balance?.balance ?? 0n;
  if (typeof m === 'bigint') return m;
  if (m && typeof m === 'object' && 'microCcdAmount' in m) return BigInt(m.microCcdAmount);
  const s = String(m);
  if (s.includes('.')) { const [i, f = ''] = s.split('.'); return BigInt(i || '0') * 1000000n + BigInt((f + '000000').slice(0, 6)); }
  return BigInt(s);
}
S.drops = S.drops ?? [];
for (let attempt = 0; attempt < 12; attempt++) {
  const bal = await balanceMicro();
  log('balance CCD:', Number(bal) / 1e6);
  if (bal >= 150_000_000n) break;
  const { json } = await fetchJson(`${WP}/v0/testnetGTUDrop/${S.address}`, { method: 'PUT' }, 20000);
  if (!json?.submissionId) { log('GTU drop response:', JSON.stringify(json).slice(0, 200)); break; }
  S.drops.push(json.submissionId); save();
  log('GTU drop sent:', json.submissionId);
  await waitFinalized(json.submissionId, 'drop' + S.drops.length).catch((e) => log('drop wait:', e.message));
}
S.balanceCcd = Number(await balanceMicro()) / 1e6;
save();
if (S.balanceCcd < 10) throw new Error('account underfunded after faucet attempts: ' + S.balanceCcd + ' CCD');

// ---------- register on canonical CIS-8004 testnet registry ----------
const schemaHex = await getRegistrySchema();
if (!S.registerTx) {
  const param = serRecv(schemaHex, 'register', {
    agent_uri: { Some: [CARD_URL] },
    metadata_hash: { None: null },
    external_reference: { None: null },
    initial_metadata: [],
  });
  S.registerTx = await accountUpdate(signer, S.address, 'CIS-8004.register', param);
  save();
  log('register sent:', S.registerTx, EXPLORER_TX(S.registerTx));
}
if (!S.tokenId) {
  const { json, failed } = await waitFinalized(S.registerTx, 'register');
  if (failed) throw new Error(`register rejected: ${failed.tag} ${failed.contents}`);
  const tm = json.match(/"events":\["(?:fe|f0|f5)08([0-9a-f]{16})/);
  if (!tm) throw new Error('token id not found in register events; inspect summary_register.json');
  S.tokenIdHex = tm[1];
  S.tokenId = String(Buffer.from(tm[1], 'hex').readBigUInt64LE(0));
  save();
  log('registered token_id:', S.tokenId, 'hex:', S.tokenIdHex);
}
S.badge = badgeAddress(REGISTRY.index, REGISTRY.subindex, S.tokenIdHex);
save();
log('badge token address:', S.badge);

// sanity: agentOf readback must show our account as owner
{
  const res = await client.invokeContract({
    contract: REGISTRY,
    method: sdk.ReceiveName.fromString('CIS-8004.agentOf'),
    parameter: sdk.Parameter.fromBuffer(serRecv(schemaHex, 'agentOf', S.tokenIdHex)),
  });
  if (res.tag !== 'success') throw new Error('agentOf invoke failed after register');
  const st = deRet(schemaHex, 'agentOf', res.returnValue);
  S.agentStateAfterRegister = st;
  save();
  if (!JSON.stringify(st).includes(S.address)) throw new Error('agentOf owner mismatch; inspect state.json');
  log('agentOf owner verified');
}

// ---------- agent card draft (badge block from official MCP service) ----------
if (!S.cardBuilt) {
  const { json: badgeJson, status } = await fetchJson(`${MCP}/v1/get-badge-JSON/${S.badge}?network=testnet`, {}, 30000);
  log('MCP get-badge-JSON status:', status);
  S.mcpBadgeJson = badgeJson;
  const chainId = '4221332d34e1694168c2a0c0b3fd0f27';
  const fallbackExtension = {
    uri: 'https://docs.concordium.com/a2a-extensions/concordium-badge/v1',
    description: 'Verified by Concordium badge - on-chain agent identity in a CIS-8004 registry',
    required: false,
    params: {
      tokenAddress: `ccd:${chainId}/cis-2:${S.badge}`,
      owner: { account: `ccd:${chainId}:${S.address}` },
      contracts: { cis8004: `ccd:${chainId}:12802.0`, cis8: `ccd:${chainId}:12801.0` },
      verify: 'Resolve tokenAddress via CIS-8004 agent_of; confirm owner + status is Active + card SHA-256 equals metadata_hash.',
    },
  };
  const card = {
    name: 'tgp-guard',
    description:
      'Pre-flight guard for autonomous agents: verified identity badge, ERC-8004 Agent Card, x402 payments with owner trust controls (spending limits, allowed counterparties, approval rules), and accountability logs.',
    version: '1.0.0',
    url: 'https://github.com/georgeonweb3/tgp-guard',
    protocolVersion: '0.3.0',
    preferredTransport: 'JSON-RPC',
    provider: { organization: 'George Agbe (georgeonweb3)', url: 'https://github.com/georgeonweb3' },
    capabilities: { extensions: [badgeJson?.extension ?? fallbackExtension] },
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/plain'],
    skills: [
      { id: 'preflight-spend-guard', name: 'Pre-flight spend guard', description: 'Deterministic ALLOW / HOLD / BLOCK checks on agent payments before money moves: spend caps, allow/blocklists, approval thresholds, one-tap freeze.', tags: ['spend-control', 'safety', 'x402'] },
      { id: 'x402-payments', name: 'x402 payments with owner trust controls', description: 'Pays for agent services over x402 within owner-set budgets and counterparty rules.', tags: ['x402', 'payments'] },
      { id: 'accountability-logs', name: 'Accountability logs', description: 'Hash-chained decision logs for audit and EU AI Act record-keeping.', tags: ['audit', 'accountability'] },
    ],
    registrations: [
      badgeJson?.registrations_entry ?? { agentId: Number(S.tokenId), agentRegistry: `ccd:${chainId}:12802.0` },
    ],
  };
  const text = JSON.stringify(card, null, 2) + '\n';
  writeFileSync(p('agent-card.json'), text);
  S.cardBuilt = true;
  save();
  log('agent card written locally; push to', CARD_URL, 'then run phase2');
}

log('PHASE1 DONE. account:', S.address, '| token:', S.tokenId, '| badge:', S.badge);
log('register tx:', EXPLORER_TX(S.registerTx));
