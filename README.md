# Beacon

Privacy Protocol's modular **zero-knowledge proof oracle**. Beacon lets a contract verify a ZK proof
directly — without the developer writing a circuit or generating a verifier. Privacy Protocol
supplies the circuit catalog, the on-chain verifiers, and the client proving SDK.

Pure ZK (no FHE) → built with **Foundry**. See [`DESIGN.md`](./DESIGN.md) for the full v1 design.

## Contracts (v1)

| Contract | Role |
| --- | --- |
| `CircuitRegistry` | Owner-curated catalog: immutable `circuitId → {verifier, vkHash, publicInputs, active}`. `circuitId = keccak256(name, version)`. |
| `VerifierHub` | Stateless, trustless `verify(circuitId, proof, publicInputs)` — routes to the registered verifier. |
| `IVerifier` / `IVerifierHub` / `ICircuitRegistry` | Interfaces consumers import. |

Verification is the only trust anchor — a `true` result cannot be forged (SNARK soundness). The hub
holds no state; consumers track their own nullifiers.

## Develop

```bash
forge build
forge test
```

Toolchain: Foundry · Solidity 0.8.30 · OpenZeppelin Contracts v5.6.1 · forge-std v1.16.1.

## Catalog

| Circuit | id preimage | Public inputs | Verifier |
| --- | --- | --- | --- |
| `membership` | `keccak256("membership", 1)` | `[scope, root, nullifier]` (3) | `src/catalog/MembershipVerifier.sol` (UltraHonk; VK `0x0f4c99…`) |

Circuit source + compiled artifact live in `circuits/membership/`. Deploy everything (registry, hub,
verifier, and the membership registration) with:

```bash
PRIVATE_KEY=0x... forge script script/Deploy.s.sol --rpc-url <url> --broadcast
# optional: BEACON_OWNER=0x<multisig> to hand the registry over after registration
```

## Status

v1, in progress.

- ✅ Contracts core (registry, hub, interfaces) + tests
- ✅ `membership` catalog circuit + UltraHonk verifier + deploy script
- ✅ Real valid-proof verification through the hub (fixture at `test/fixtures/`) + tamper rejection — **23 tests passing**
- ✅ `@privacy-protocol/beacon` client SDK (`sdk/`) — client-side membership proving; its proof
  verifies through the on-chain hub (the test fixture is the SDK's own output)
- ⏳ Next: migrate Cipher's DAO adapter to verify through the hub as consumer #1.

## SDK

`sdk/` holds [`@privacy-protocol/beacon`](./sdk/README.md) — the client proving SDK. It produces the
exact `(proof, publicInputs)` a consumer passes to `VerifierHub.verify`, with proving done locally so
secrets never leave the device.
