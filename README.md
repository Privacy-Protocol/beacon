# Beacon

**A modular zero-knowledge proof oracle for EVM chains.**

[![CI](https://github.com/Privacy-Protocol/beacon/actions/workflows/test.yml/badge.svg)](https://github.com/Privacy-Protocol/beacon/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/%40privacy-protocol%2Fbeacon)](https://www.npmjs.com/package/@privacy-protocol/beacon)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Network: Sepolia](https://img.shields.io/badge/Network-Sepolia-8A2BE2)](#deployments)

Beacon lets your contract verify a zero-knowledge proof — *"this caller is a member"*, *"this value satisfies a predicate"* — **without writing a circuit, generating a verifier, or trusting an off-chain service**. You install a client SDK, generate a proof locally on the user's device, and hand `(proof, publicInputs)` to a single on-chain entrypoint.

Beacon is part of [Privacy Protocol](https://www.privacyprotocol.org), a suite of open-source privacy tooling for EVM chains — alongside [Cipher](https://github.com/Privacy-Protocol/cipher) (reusable confidential contracts) and [Cloak](https://github.com/Privacy-Protocol/cloak-sdk) (anonymous transactions SDK).

📚 **Full documentation:** [privacyprotocol.org/docs/beacon](https://www.privacyprotocol.org/docs/beacon)

---

## Why Beacon

Verifying a ZK proof on-chain today means writing a circuit, running the proving-system toolchain, generating a multi-thousand-line Solidity verifier, and deploying it yourself — for every predicate, in every app. Beacon replaces all of that with:

- **One on-chain entrypoint** — call `VerifierHub.verify(circuitId, proof, publicInputs)` instead of embedding a verifier in every app. One deployed verifier per circuit is shared by all consumers.
- **A curated circuit catalog** — pick a ready-made predicate by `circuitId`. Beacon supplies the audited circuit, the deployed verifier, and the SDK to prove against it.
- **Privacy by default** — proving runs client-side (WASM, browser or Node). The user's secret never leaves their device; only the proof and its public inputs go on-chain.
- **Trustless verification** — a `true` result is a cryptographic fact (SNARK soundness). Beacon runs **no service** in the proving or verification path.
- **Immutable catalog entries** — `circuitId = keccak256(abi.encode(name, version))` is content-addressed and immutable. Consumers pin the id as a constant; governance can never swap a verifier under a live integration. A published `vkHash` makes every verifier independently checkable against its circuit.

## Architecture

```
Your contract (consumer)
        │  verify(circuitId, proof, publicInputs)
        ▼
   VerifierHub          — stateless, view-only verification entrypoint
        │
        ▼
  CircuitRegistry       — immutable catalog: circuitId → {verifier, vkHash, publicInputs, active}
        │
        ▼
 Per-circuit verifiers  — generated UltraHonk verifiers (e.g. MembershipVerifier)

Client side:  @privacy-protocol/beacon SDK  — WASM proving via noir_js + bb.js
```

| Contract | Role |
| --- | --- |
| [`VerifierHub`](src/VerifierHub.sol) | Stateless `verify(circuitId, proof, publicInputs) → bool`. Routes to the registered verifier. Holds no state; consumers track their own nullifiers. |
| [`CircuitRegistry`](src/CircuitRegistry.sol) | Owner-curated catalog of immutable circuit entries. New circuit version ⇒ new id + new verifier. |
| [`MembershipVerifier`](src/catalog/MembershipVerifier.sol) | Generated UltraHonk verifier for the `membership` circuit. |
| [`IVerifierHub` / `ICircuitRegistry` / `IVerifier`](src/interfaces/) | Interfaces consumers import. |

## Circuit catalog

| Circuit | Proves | Public inputs | Circuit id |
| --- | --- | --- | --- |
| `membership` v1 | The prover knows a secret whose `Poseidon2(secret)` leaf is in a depth-32 Merkle set, bound to a `scope` with a one-time `nullifier` | `[scope, root, nullifier]` | `0x05559ff444cd5e85ff9633527685ac1e6009465c3ee0635569270e76d2c9597b` |

Protocol facts (fixed by the deployed verification key):

```
leaf      = Poseidon2(secret)
nullifier = Poseidon2(scope mod p, secret)
```

`scope` is a `bytes32` domain separator you choose (a proposal id, your contract address, an epoch…). It binds each proof to its context and makes nullifiers single-use per scope. More circuits (range proofs, non-membership, threshold predicates) are on the [roadmap](#roadmap).

## Quick start

### 1. Install the SDK

```bash
npm install @privacy-protocol/beacon @noir-lang/noir_js@1.0.0-beta.16 @aztec/bb.js@3.0.0-nightly.20251104
```

> ⚠️ The `@noir-lang/noir_js` and `@aztec/bb.js` peer dependencies must be at these **exact versions**. Different versions can produce proofs that fail to verify against the deployed verifier.

### 2. Prove client-side

```typescript
import { proveMembershipFromWitness, MEMBERSHIP_ID, SEPOLIA } from "@privacy-protocol/beacon";

const { proof, publicInputs } = await proveMembershipFromWitness({
  scope: myContractAddress, // bytes32 domain separator
  secret: userSecret,       // the user's private identity secret — never leaves the device
  leafIndex,                // position in the published member set
  siblingPath,              // Merkle path (from buildMembershipTree / the published set)
  root: onChainRoot,        // the root your contract committed to
});

// publicInputs === [scope, root, nullifier] — hand both to your contract.
```

### 3. Verify on-chain

```solidity
interface IVerifierHub {
    function verify(bytes32 circuitId, bytes calldata proof, bytes32[] calldata publicInputs)
        external view returns (bool);
}

contract MyGate {
    IVerifierHub public constant HUB =
        IVerifierHub(0x61AC77da289D9f76B2F91C371bC6bba20cDCa807); // Sepolia
    bytes32 public constant MEMBERSHIP_ID =
        0x05559ff444cd5e85ff9633527685ac1e6009465c3ee0635569270e76d2c9597b;

    bytes32 public membershipRoot;
    mapping(bytes32 scope => mapping(bytes32 nullifier => bool)) public spent;

    function doGatedAction(bytes32 scope, bytes32 nullifier, bytes calldata proof) external {
        require(!spent[scope][nullifier], "nullifier used");
        bytes32[] memory publicInputs = new bytes32[](3);
        publicInputs[0] = scope;
        publicInputs[1] = membershipRoot;
        publicInputs[2] = nullifier;
        require(HUB.verify(MEMBERSHIP_ID, proof, publicInputs), "invalid proof");
        spent[scope][nullifier] = true;
        // ... your gated logic ...
    }
}
```

That's it — anonymous, sybil-resistant gating with no circuit written and no verifier deployed. See the [integration guide](https://www.privacyprotocol.org/docs/beacon/integrate) for the full walkthrough (identity creation, tree building, nullifier handling).

## Deployments

### Ethereum Sepolia (chain id `11155111`)

| Contract | Address |
| --- | --- |
| `VerifierHub` | [`0x61AC77da289D9f76B2F91C371bC6bba20cDCa807`](https://sepolia.etherscan.io/address/0x61AC77da289D9f76B2F91C371bC6bba20cDCa807) |
| `CircuitRegistry` | [`0x7d4aeE3Fd0c84545B84263C98233392b4180fDb5`](https://sepolia.etherscan.io/address/0x7d4aeE3Fd0c84545B84263C98233392b4180fDb5) |
| `MembershipVerifier` (UltraHonk) | [`0x6554ebdBc25e9023BC80006775958be57f8d8ea1`](https://sepolia.etherscan.io/address/0x6554ebdBc25e9023BC80006775958be57f8d8ea1) |

All contracts are verified on Etherscan. The SDK ships these as typed constants:

```typescript
import { DEPLOYMENTS, SEPOLIA } from "@privacy-protocol/beacon";
```

Full deployment logs live in [`deployments.json`](./deployments.json) and [`broadcast/`](./broadcast). Ethereum mainnet is planned after the registry moves to multisig governance (see [Security](#security--trust-model)).

## Repository layout

| Path | What it is |
| --- | --- |
| [`src/`](src) | Solidity contracts: registry, hub, interfaces, catalog verifiers |
| [`circuits/`](circuits) | Noir circuit sources + compiled artifacts (e.g. `circuits/membership/`) |
| [`sdk/`](sdk) | [`@privacy-protocol/beacon`](https://www.npmjs.com/package/@privacy-protocol/beacon) client proving SDK (TypeScript, ESM + CJS) |
| [`script/`](script) | Foundry deployment scripts |
| [`test/`](test) | Foundry tests, incl. real SDK-generated proof fixtures |
| [`DESIGN.md`](DESIGN.md) | Full v1 design specification and rationale |

## Development

### Contracts (Foundry)

```bash
git clone https://github.com/Privacy-Protocol/beacon.git
cd beacon
forge install     # pulls forge-std + OpenZeppelin submodules
forge build
forge test -vvv   # 23 tests, incl. verifying a real SDK-generated proof through the hub
```

Toolchain: Foundry · Solidity `0.8.30` · OpenZeppelin Contracts `5.6.1` · forge-std `1.16.1`. `optimizer_runs = 10` is intentional — it keeps the generated UltraHonk verifier under the 24 KB EIP-170 size limit.

### SDK

```bash
cd sdk
npm install
npm run typecheck
npm run build     # ESM + CJS + type declarations
npm run smoke     # generates a real proof and writes the contract-test fixture
```

The smoke test's output *is* the fixture the Foundry suite verifies on-chain (`test/fixtures/membership_valid.json`) — proving the SDK and the deployed verifier agree end-to-end.

### Circuits

Circuit sources live in `circuits/`; compiled artifacts are committed, so recompilation is only needed when changing a circuit:

```bash
cd circuits/membership
nargo build       # Noir 1.0.0-beta.16
```

> ⚠️ **Version pins matter.** Never bump `@noir-lang/noir_js`, `@aztec/bb.js`, or the Noir toolchain independently — circuit, verifier, and SDK must be regenerated together or proofs will stop verifying.

### Deploy your own stack

```bash
PRIVATE_KEY=0x... forge script script/Deploy.s.sol --rpc-url <url> --broadcast
# optional: BEACON_OWNER=0x<multisig> to hand the registry over after registration
```

## Security & trust model

| Property | Guarantee |
| --- | --- |
| Witness confidentiality | Trustless — proving is client-side; secrets never leave the device |
| Proof integrity | Trustless — on-chain SNARK verification; a `true` cannot be forged |
| Liveness | No dependency — no off-chain service in the request path |
| Catalog correctness | Immutable circuit ids + published `vkHash` for independent verification |

Known limitations, stated plainly:

- **Testnet only.** Contracts are deployed to Sepolia. Do not gate real value on them yet.
- **Registry governance** is currently a deployer EOA. It will move to a multisig before any mainnet deployment. Note that even today the owner can only *add* circuits or deactivate entries — existing `circuitId → verifier` bindings are immutable.
- **Not yet audited.** The circuits and contracts have not undergone a formal third-party audit.

Found a vulnerability? Please report it privately via GitHub security advisories rather than a public issue.

## Roadmap

- **More catalog circuits** — range/threshold proofs, Merkle non-membership (blocklists), signature-knowledge predicates
- **Multisig registry governance**, then Ethereum mainnet and L2 deployments
- **SignalRegistry** — on-chain attestation cache so a proof can be verified once and consumed by many contracts
- **Async ProofOracle** — request → prove → fulfill → callback flows for heavier circuits

See [`DESIGN.md`](DESIGN.md) for the longer-term design notes.

## Contributing

Beacon is open source (MIT) and contributions are very welcome — this project is built to be a public good for the Ethereum ecosystem.

1. Fork the repo and create a feature branch
2. Make your change; add or update tests (`forge test` must pass, and `forge fmt --check` is enforced in CI)
3. Open a pull request describing the motivation and approach

Good first contributions: new catalog circuit proposals, gas benchmarks, docs and examples, additional test vectors. For larger changes (new circuits, registry semantics), please open an issue first to discuss the design.

## Community

- Website & docs: [privacyprotocol.org](https://www.privacyprotocol.org)
- X / Twitter: [@BuildOnPrivacy](https://x.com/BuildOnPrivacy)
- Telegram: [t.me/buildonprivacy](https://t.me/buildonprivacy)
- Discord: [discord.gg/aCmAGWaB](https://discord.gg/aCmAGWaB)

## License

[MIT](./LICENSE) © 2026 Privacy Protocol
