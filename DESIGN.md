# Beacon — ZK Proof Oracle (Design)

**Beacon** is Privacy Protocol's modular zero-knowledge proof oracle: it lets a developer verify a
ZK proof **straight from their contract** without writing a circuit or generating a verifier —
Beacon supplies the circuit catalog, the on-chain verifiers, and the client proving SDK. It is its
**own product**, sibling to Cipher; Cipher adapters become consumers of it.

- Package scope: `@privacy-protocol/*` (client SDK: `@privacy-protocol/beacon`).
- Repo: `beacon/` (its own git repo, sibling to `cipher/`).

This is the spec for **v1**. Later phases are sketched but out of scope.

---

## Locked decisions

| # | Decision | Choice |
|---|---|---|
| 1 | Proof mode | **Mode B** — proofs about a user's *private witness* (membership, eligibility, threshold…) |
| 2 | Proving location | **Client-side** — the user proves on their device; the secret never leaves it |
| 3 | First surface | **Sync verify** — consumer verifies a supplied proof in-tx; no async request/fulfill yet |
| 4 | Product shape | **Its own product** — separate repo (`beacon/`), own SDK, own docs |
| 5 | Circuits | **Catalog-only** — curated PP-authored circuits; no custom-circuit submission in v1 |
| 6 | Product name | **Beacon** |
| 7 | `scope` type | **`bytes32`** domain separator |
| 8 | `circuitId` scheme | **`keccak256(name, version)`** |
| 9 | Registry governance | **Owner** for now — ⚠️ **migrate to multisig before mainnet** |
| 10 | Catalog seed | **`membership` only** in v1 |
| 11 | Proof system | **UltraHonk** for all circuits |

### What this makes v1 (and what it is NOT)

Because proving is client-side and verification is synchronous, **v1 runs no Privacy-Protocol
offchain service in the request path.** Beacon delivers:

- a **catalog** of audited Noir circuits (so devs don't author circuits),
- a deployed **on-chain verifier per catalog circuit** + a registry/hub (so devs don't generate verifiers),
- a **client SDK** that runs the proving in WASM on the user's device (so users don't build a proving stack).

The user generates the proof locally and hands `(proof, publicInputs)` to the consumer contract,
which verifies it through the hub in the same transaction and acts on the boolean result.

**Out of v1 (deferred):** the async request → PP-proves → fulfill → callback pipeline, any PP-run
prover, payment/escrow, attestation caching, recursion/aggregation, custom circuits, TEE proving.
These are Phase 2+ and layer on top of the same hub without breaking it.

> Reconciling with the original vision ("PP handles all offchain computation"): in v1 Beacon handles
> the *cryptographic tooling* (circuits + verifiers + proving SDK), and the computation executes on
> the user's device — which is what keeps Mode B trustless. A PP-run prover only becomes safe for
> Mode B behind a TEE/MPC, so it is intentionally a later phase.

---

## Architecture (v1)

```
┌── Consumer contracts (any dApp; Cipher's DAO adapter is the first) ──┐
│   require(hub.verify(circuitId, proof, publicInputs));               │
│   then enforce app rules (scope match, nullifier unspent, …)        │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ (sync, same tx)
                     ┌─────────▼──────────┐
                     │     VerifierHub     │  stateless: look up + verify
                     └─────────┬──────────┘
                               │
                     ┌─────────▼──────────┐
                     │   CircuitRegistry   │  circuitId → {verifier, vkHash, schema, version, active}
                     └─────────────────────┘
                               ▲
        Client SDK (@privacy-protocol/beacon):  user device, WASM
        prove(circuitId, {public, private}) → {proof, publicInputs}
        (noir_js witness + bb.js UltraHonk keccakZK; Poseidon2 helpers)
```

Three on-chain pieces + one client package.

### 1. CircuitRegistry

Content-addressed catalog of PP-authored circuits.

```solidity
struct Circuit {
    address verifier;        // the deployed per-circuit UltraHonk verifier
    bytes32 vkHash;          // verification-key hash (tamper-evidence)
    uint16  publicInputs;    // expected publicInputs.length
    bool    active;          // can be deactivated, never mutated
    string  schema;          // SDK/human reference for the public-input layout
}
mapping(bytes32 circuitId => Circuit) public circuits;
```

Rules that keep it trust-minimized:

- `circuitId = keccak256(abi.encode(name, version))` — **immutable**; an entry, once registered, is
  never edited. A new version is a new `circuitId` + new verifier.
- Registration is **owner**-gated for now. **⚠️ Migrate ownership to a multisig before mainnet** —
  the owner can add/deactivate catalog entries, so this is the main governance surface.
- Consumers **pin a specific `circuitId`** (a `bytes32` constant), so governance cannot silently
  swap the verifier under a live integration. An optional `name → latest circuitId` pointer may exist
  for convenience, but pinning is the default guidance.
- `vkHash` lets anyone independently confirm the registered verifier matches the published circuit.

This is the refined form of "global verifier per adapter": **one global verifier per catalog
circuit**, shared by every consumer, indexed by an immutable id.

### 2. VerifierHub

The trustless verification entrypoint. **Stateless and pure** — cryptographic verification only.

```solidity
interface IVerifierHub {
    function verify(bytes32 circuitId, bytes calldata proof, bytes32[] calldata publicInputs)
        external view returns (bool);
}
```

Implementation: look up the circuit, require `active`, require
`publicInputs.length == circuit.publicInputs`, call the per-circuit verifier, return its result.
SNARK soundness means a `true` result cannot be forged.

**Nullifier/replay tracking is deliberately NOT in the hub** — "spent" scope is app-specific
(per-proposal, per-epoch, global). The hub stays pure; consumers track spent nullifiers themselves
(as the DAO adapter already does). An optional `NullifierRegistry` helper may ship later, outside the
trusted core.

### 3. Per-circuit verifiers

Standard Noir → Solidity **UltraHonk** `HonkVerifier` output (links `ZKTranscriptLib`), one per
catalog circuit, deployed once and registered. Reusable infra — consumers never deploy one.

### 4. Client SDK — `@privacy-protocol/beacon`

The only "compute" component in v1, running on the user's device:

```ts
const { proof, publicInputs } = await beacon.prove(circuitId, {
  public:  { scope, root },            // bound, becomes public inputs
  private: { secret, leafIndex, path } // the witness — never leaves the device
});
// hand (proof, publicInputs) to the consumer contract
```

- Wraps `@noir-lang/noir_js` (witness) + `@aztec/bb.js` (UltraHonk, `keccakZK`) in WASM, browser + node.
- Ships catalog metadata (per-circuit public-input layout, artifact location) so callers can't
  mis-order inputs.
- Provides the shared primitives the catalog needs: Poseidon2 hashing, Merkle tree/witness builders,
  nullifier + scope derivation. (This is the DAO frontend's `services/zk/*`, generalized + packaged.)

---

## Public-input & binding conventions (the Mode B correctness core)

A `true` from the hub only means something if the **public inputs are bound to what the consumer
cares about**. Every catalog circuit follows one convention:

```
publicInputs = [ scope, <predicate-specific public inputs...>, nullifier? ]
```

- **`scope`** (`bytes32`) — a domain separator the consumer chooses (e.g. `address(this)`, an
  app/epoch id, a proposalId). It binds a proof to one context so a proof made for app A can't be
  replayed in app B. (Standardizes the Semaphore "external nullifier / scope" idea across the catalog.)
- **`nullifier`** — `Poseidon2(scope, secret)` for one-action-per-scope predicates; lets the consumer
  reject reuse without learning identity.
- The consumer constructs `publicInputs` from values it trusts (its own `scope`, configured
  `root`/params) plus the proof's outputs, then calls `hub.verify(...)`. Reading guarantee:
  *"valid proof for `membership` with `[scope=S, root=R, nullifier=N]` ⇒ the caller knows a secret
  whose commitment is in `R`, bound to `S`, with one-time tag `N`."*

The hub guarantees the cryptography; the consumer guarantees the context (matching `scope`/params to
its own state, and tracking spent nullifiers).

---

## Circuit catalog (v1)

Only `membership` ships in v1. "Catalog-only" constrains *who* adds circuits (PP), not how many;
the catalog grows in later phases.

| Circuit | Proves | Public inputs | Private witness | Status |
|---|---|---|---|---|
| `membership` | caller's secret is in a Poseidon2 Merkle set (depth 32) | `scope, root, nullifier` | `secret, leafIndex, siblingPath` | **v1 — graduates from Cipher** |

The existing Cipher membership circuit already has public inputs `(proposal_id, membership_root,
nullifier_hash)` — i.e. exactly `(scope, root, nullifier)`. So `membership` enters the catalog
**unchanged**; `scope` simply generalizes `proposal_id`.

---

## Consumer developer experience

A dev writes no circuit and deploys no verifier:

```solidity
import {IVerifierHub} from "@privacy-protocol/beacon/contracts/IVerifierHub.sol";

contract MyGate {
    IVerifierHub constant HUB = IVerifierHub(0x...HUB);
    bytes32 constant MEMBERSHIP = 0x...; // pinned catalog circuitId
    bytes32 public root;                 // my member set
    mapping(bytes32 => bool) spent;

    function doGatedAction(bytes calldata proof, bytes32 nullifier) external {
        bytes32 scope = bytes32(uint256(uint160(address(this))));
        bytes32[] memory pi = new bytes32[](3);
        pi[0] = scope; pi[1] = root; pi[2] = nullifier;

        require(HUB.verify(MEMBERSHIP, proof, pi), "invalid proof");
        require(!spent[nullifier], "already used");
        spent[nullifier] = true;
        // ... gated logic ...
    }
}
```

Client side:

```ts
import { Beacon } from "@privacy-protocol/beacon";
const { proof } = await Beacon.prove(MEMBERSHIP, {
  public:  { scope: myGateAddress, root },
  private: { secret, leafIndex, siblingPath },
});
await myGate.doGatedAction(proof, nullifier);
```

---

## Trust model (v1)

| Concern | Guarantee |
|---|---|
| Confidentiality of the witness | **Trustless** — client-side proving; the secret never leaves the user's device |
| Result integrity | **Trustless** — on-chain SNARK verification; PP cannot forge a passing proof |
| Liveness | **No PP dependency** — there is no PP service in the hot path |
| Residual trust in PP | Circuit **correctness** (audited catalog) + the registry mapping `circuitId → verifier`; mitigated by immutable entries, `vkHash`, pinned `circuitId`, and (soon) multisig governance |

---

## Repo layout (v1)

```
beacon/                              (own git repo, sibling to cipher; Hardhat toolchain to match cipher)
  contracts/      CircuitRegistry, VerifierHub, IVerifierHub, catalog verifiers (generated), deploy, tests
  circuits/       Noir catalog (membership) + verifier generation
  sdk/            @privacy-protocol/beacon  (client proving + catalog metadata + primitives)
  deployments.json
  DESIGN.md / README
  # prover/  — Phase 2 (offchain service), not in v1
```

The shared ZK tooling (circuits, Poseidon2, Merkle, proving) **lives here**, and Cipher imports it —
keeping the dependency one-way (`cipher → beacon`).

---

## First acceptance test: Cipher's DAO adapter becomes consumer #1

The migration that proves the seam end-to-end:

1. Register the `membership` circuit in `CircuitRegistry` → `MEMBERSHIP` id; deploy/register its verifier.
2. Refactor `PrivateDaoAdapter._verifyMembership` to call
   `HUB.verify(MEMBERSHIP, proof, [proposalId, root, nullifier])` instead of its embedded verifier
   (its `scope` = `proposalId`, already its external nullifier input — a clean 1:1 map).
3. The DAO's nullifier tracking stays in the adapter (correct — it's per-proposal app state).

If the existing DAO end-to-end flow still passes against the hub, Beacon's core is validated.

---

## Roadmap

- **v1 (this spec)** — CircuitRegistry + VerifierHub + `membership` catalog + client SDK; DAO adapter migrated as consumer #1.
- **v2** — grow the catalog (e.g. `threshold`, `set-nonmembership`); optional `NullifierRegistry` +
  `SignalRegistry` (verify-once → reusable attestation with expiry, EAS-style) to amortize on-chain verification.
- **v3** — the async **ProofOracle** (request → PP proves → fulfill → callback) for contract-triggered
  proving; payment/escrow; permissionless fulfill. For Mode B this requires TEE/MPC proving to preserve confidentiality.
- **v4** — recursive aggregation (batch many proofs into one on-chain verify) for gas; cross-chain.

---

## Notes / reminders

- **Governance:** registry ownership is a single owner for v1 — **must become a multisig before any
  mainnet deployment.**
- **Naming:** the async Phase-3 contract is `ProofOracle`; the product is **Beacon**.
