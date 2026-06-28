# Beacon — Ship Plan & Handoff

Paste this whole file into a new session as context. It covers: deploy Beacon to Sepolia → publish
the SDK → integrate into Cipher and test → document on the website. Do the steps in order (each
later step needs outputs from earlier ones).

---

## 0. Context (current state — all verified)

**Privacy Protocol** is a multi-product workspace; each product is its **own git repo** (the root is
NOT a monorepo). Siblings under `Privacy Protocol/`:

- `cipher/` — Cipher product: confidential governance contracts (Hardhat) + Noir circuits + `sdk/` (`@privacy-protocol/cipher-contracts`).
- `beacon/` — **Beacon** product (this one): modular ZK proof oracle. Foundry. Pure ZK, no FHE.
- `frontend tester/privacy-protocol-tester/` — Scaffold-ETH 2 demo dApp for the Cipher DAO.
- `vercel deployment/interface/` — the marketing site + Nextra docs (`/docs`).

**Beacon v1 is built and self-proven** (`beacon/`, Foundry 1.5.x, Solidity 0.8.30, OZ v5.6.1, forge-std v1.16.1):

- `src/CircuitRegistry.sol` — owner-curated catalog. `circuitId = keccak256(abi.encode(name, version))`; immutable entries (only `active` toggles); OZ `Ownable`.
- `src/VerifierHub.sol` — stateless `view verify(circuitId, proof, publicInputs) → bool`; routes to the registered verifier; rejects unknown/inactive/wrong-input-count.
- `src/interfaces/{IVerifier,IVerifierHub,ICircuitRegistry}.sol`.
- `src/catalog/MembershipVerifier.sol` — the generated UltraHonk `HonkVerifier` (+ `ZKTranscriptLib`, `IVerifier`), **VK `0x0f4c997743e86ee7eecd61d6a2d4307c817a7ecaccd75686b48ca4e1bdcab0cc`**, expects **3 public inputs**. Byte-source-identical to cipher's deployed verifier.
- `script/Deploy.s.sol` — deploys registry + hub + verifier, registers `membership`, optional `transferOwnership(BEACON_OWNER)`.
- `circuits/membership/` — Noir source + compiled artifact (reference; not recompiled).
- `test/` — **23 tests passing**, including a **real UltraHonk proof verifying `true` through the hub** (`test/fixtures/membership_valid.json`, which is the SDK's own output).
- `foundry.toml` — `solc_version=0.8.30`, `optimizer_runs=10` (keeps the big verifier under 24KB — required), `evm_version=cancun`, `fs_permissions` read for `test/fixtures`.

**Beacon SDK** (`beacon/sdk/`, `@privacy-protocol/beacon` v0.1.0, ESM):

- Exports `proveMembershipFromWitness`, `proveMembershipFromSecrets`, `MEMBERSHIP_ID`, `CATALOG`, `circuitId`, `createIdentity`, `computeNullifier`, `buildMembershipTree(FromLeaves)`, field/hash helpers.
- `dep`: `viem ^2.53.1`. **`peerDependencies` PINNED EXACT**: `@noir-lang/noir_js 1.0.0-beta.16`, `@aztec/bb.js 3.0.0-nightly.20251104`. ⚠️ **Do NOT bump these** — they must match the deployed verifier's VK or proofs stop verifying on-chain.
- Scripts: `npm run build` (tsup ESM + d.ts), `npm run typecheck`, `npm run smoke` (proves demo inputs, asserts deterministic outputs, writes the Foundry fixture).
- TS 6.0 needed `ignoreDeprecations: "6.0"` in `sdk/tsconfig.json` for the `.d.ts` build.

**Key protocol facts** (must stay consistent across contracts + SDK):
- `leaf = Poseidon2(secret)`; `nullifier = Poseidon2(scope mod p, secret)`; Merkle depth **32**.
- `publicInputs = [scope, root, nullifier]`. `scope` is a `bytes32` domain separator the consumer picks (generalizes the DAO's `proposalId`). Must be a canonical BN254 field element.
- `MEMBERSHIP_ID = circuitId("membership", 1) = 0x05559ff444cd5e85ff9633527685ac1e6009465c3ee0635569270e76d2c9597b`.
- Demo proof inputs in the fixture: `scope=12345`, members `[1001,1002,1003]`, voterIndex 0 → root `0x2589500c…`, nullifier `0x242c6031…`.

**Cipher's existing Sepolia deployment** (the integration target):
- `MyToken` `0xC1406A8F0B2350bE7cAa5bEe5BBdEB64AA891a61`
- `HonkVerifier` `0x6554ebdBc25e9023BC80006775958be57f8d8ea1` ← **same VK as Beacon's membership verifier; reusable**
- `ZKTranscriptLib` `0xa567D41325Cfc5670827eCfDc980f7e381791d27`
- `DemoDao` `0xd7E755832820bF41Bdc179714fEbB852bd9a362a` (the OLD pre-optional-ZK adapter; cipher's current `PrivateDaoAdapter` source is newer with optional-ZK + `setZkMembership` and isn't redeployed yet)
- membership root `0x026fd5c8423fbd0ad412518b0593b5759b1ad13664c73b324f2b8a567826cc0a` (5 demo members)

Full design + roadmap: `beacon/DESIGN.md` (v1 = this; v2 = more catalog circuits + SignalRegistry; v3 = async ProofOracle; v4 = aggregation).

---

## Step A — Deploy Beacon to Sepolia

**Decision A1 (recommended): reuse cipher's deployed verifier `0x6554…`** instead of redeploying the
multi-million-gas verifier. Its VK matches Beacon's membership circuit, so registering it works and
saves gas. `script/Deploy.s.sol` currently deploys a *fresh* `HonkVerifier`; add an env override so
it reuses an existing one when provided:

- Add `MEMBERSHIP_VERIFIER` env: if set, skip `new HonkVerifier()` and register that address; else deploy fresh.
- Keep `BEACON_OWNER` (optional multisig) handling.

**Run:**
```bash
cd beacon
export SEPOLIA_RPC_URL=...           # Alchemy/Infura Sepolia
export PRIVATE_KEY=0x...             # deployer (registry owner)
export MEMBERSHIP_VERIFIER=0x6554ebdBc25e9023BC80006775958be57f8d8ea1   # reuse (decision A1)
export ETHERSCAN_API_KEY=...         # for --verify
forge script script/Deploy.s.sol --rpc-url $SEPOLIA_RPC_URL --broadcast --verify
```

**Outputs to record:** `CircuitRegistry`, `VerifierHub` addresses (and verifier = `0x6554…` if reused).
Write them to a new `beacon/deployments.json`:
```json
{ "ethereum-sepolia": { "chainId": 11155111,
  "CircuitRegistry": "0x…", "VerifierHub": "0x…",
  "MembershipVerifier": "0x6554ebdBc25e9023BC80006775958be57f8d8ea1",
  "membershipCircuitId": "0x05559ff444cd5e85ff9633527685ac1e6009465c3ee0635569270e76d2c9597b" } }
```

**Acceptance:** verify the committed fixture against the live hub:
```bash
# proof + publicInputs are in beacon/test/fixtures/membership_valid.json
cast call <VerifierHub> "verify(bytes32,bytes,bytes32[])(bool)" \
  0x05559ff4…  <proof>  "[<scope>,<root>,<nullifier>]" --rpc-url $SEPOLIA_RPC_URL
# expect: true
```
Governance note: registry owner can add/deactivate circuits → **move ownership to a multisig before
mainnet** (Sepolia owner = deployer is fine).

---

## Step B — Publish the SDK to npm

1. Add the deployed addresses to the SDK so consumers get the hub address: create
   `beacon/sdk/src/deployments.ts` (export the addresses from Step A) and re-export from `index.ts`,
   then `npm run build`.
2. Pre-flight: `cd beacon/sdk && npm run typecheck && npm run build && npm pack --dry-run`
   (confirm `dist/` + `circuits/` are in the tarball; `node_modules`/`src` are not).
3. Publish (scope `@privacy-protocol` must exist / you must have access):
   ```bash
   npm login
   npm publish --access public
   ```
**Acceptance:** in a temp dir, `npm i @privacy-protocol/beacon @noir-lang/noir_js@1.0.0-beta.16 @aztec/bb.js@3.0.0-nightly.20251104`,
import `proveMembershipFromSecrets`, generate a proof, and `cast call` it against the live hub → `true`.

---

## Step C — Integrate Beacon into Cipher + test

Goal: Cipher's DAO verifies membership **through Beacon's hub** instead of its embedded verifier
(the cross-product acceptance test).

**Decision C1 — integration shape:**
- **Option 1 (recommended first): a thin `IVerifier` shim.** Add `MembershipHubAdapter is IVerifier`
  to cipher: `verify(proof, publicInputs) → hub.verify(MEMBERSHIP_ID, proof, publicInputs)`. Point the
  DAO's existing `voteSubmissionVerifier` at the shim. **Zero change to `PrivateDaoAdapter`** —
  non-breaking, proves the seam immediately.
- **Option 2 (native, later): change `PrivateDaoAdapter`** to store `(IVerifierHub hub, bytes32 circuitId)`
  and call `hub.verify(...)` in `_verifyMembership`. Cleaner long-term but a breaking constructor
  change that ripples to `DemoDao`, the deploy script, `@privacy-protocol/cipher-contracts`, and the
  frontend. Do after Option 1 is green.

**Work:**
- Implement the chosen integration in `cipher/contracts/contracts/`.
- Update/extend `cipher/contracts/test/DemoDao.ts`: deploy `CircuitRegistry`+`VerifierHub`+verifier (or shim), register `membership`, deploy `DemoDao` wired to Beacon, run the **full flow** (propose → prove → vote → request decryption → finalize). The existing membership proof generation should be swapped to the published `@privacy-protocol/beacon` SDK (dogfood) — `scope = proposalId`.
- Optionally update the frontend tester (`frontend tester/privacy-protocol-tester`) to generate proofs via `@privacy-protocol/beacon` instead of its local `services/zk/*` (removes the duplication).

**Acceptance:** cipher's DAO end-to-end test passes verifying through Beacon; (optional) the live
frontend votes using the published SDK against a DemoDao pointed at the Beacon hub/shim.

---

## Step D — Document Beacon on the website

Location: `vercel deployment/interface/` (Nextra docs under `/docs`, already themed to the site).
Beacon is a **separate product** (peer to Cipher), so give it its own docs section.

- Add `content/beacon/` pages (mirror the Cipher docs style): `index` (Overview: what Beacon is,
  privacy-by-default client-side proving, the catalog model), `installation` (`@privacy-protocol/beacon`
  + pinned peer deps), `contracts` (VerifierHub / CircuitRegistry / the `membership` catalog circuit +
  public-input convention `[scope, root, nullifier]`), `integrate` (consumer pattern with the
  `hub.verify` snippet + the Cipher example), `deployments` (addresses from Step A).
- Update `content/_meta.ts` (top-level) to add a Beacon section, and the site product nav/landing
  (navbar "Solutions" lists Cipher, Cloak → add Beacon) so the product is discoverable. Optionally a
  Beacon product page like `components/product-pages/cipher/`.
- Verify: `cd "vercel deployment/interface" && npm run build` (use **npm**, not yarn — the package
  name has a space that yarn classic rejects), then preview and check the new pages + theme.

**Acceptance:** docs build green; Beacon pages render with correct addresses/links; nav includes Beacon.

---

## Open decisions to confirm at the start of the new session
1. **A1** — reuse cipher's verifier `0x6554…` (recommended) or deploy a fresh Beacon verifier?
2. **C1** — Cipher integration via the `IVerifier` shim first (recommended) or native `PrivateDaoAdapter` change?
3. Registry owner at deploy — deployer EOA for Sepolia now, with multisig before mainnet (recommended)?
4. Distribute deployed addresses via a bundled `deployments.json`/`deployments.ts` in the SDK (recommended) or docs-only?
5. Docs IA — Beacon as its own top-level docs product (recommended) vs a subsection.
6. Replace the frontend tester's local `services/zk/*` with the published SDK now, or defer?

## Guardrails (don't regress these)
- Never bump `@noir-lang/noir_js` / `@aztec/bb.js` off the pinned versions without regenerating the verifier + circuit together.
- Keep `optimizer_runs = 10` in Beacon's `foundry.toml` (verifier size).
- `scope` must be a canonical BN254 field element; the SDK reduces it and returns the exact `publicInputs` the consumer must pass on-chain.
- Run `forge test` (beacon) and `npm run smoke` (sdk) after any change to circuits/verifier/proving path.
