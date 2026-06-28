/**
 * Client-side membership proving. Produces the exact `(proof, publicInputs)` a consumer hands to
 * `VerifierHub.verify(MEMBERSHIP_ID, proof, publicInputs)`. The witness (secret + sibling path)
 * never leaves the caller's device.
 *
 * Pipeline: reduce scope into the field → nullifier = Poseidon2(scope, secret) → execute the Noir
 * circuit (@noir-lang/noir_js) → prove with Barretenberg UltraHonk using the `keccakZK` oracle hash
 * (@aztec/bb.js) — required so the proof verifies inside the on-chain Solidity verifier.
 */
import membershipCircuit from "../circuits/membership.json";
import { pad, toHex } from "viem";
import { CATALOG } from "./catalog";
import { type Hex, toBig, toBytes32, toField } from "./field";
import { computeNullifier } from "./identity";
import { buildMembershipTree, buildMembershipTreeFromLeaves } from "./merkle";

/** On-chain circuit id for the membership predicate (pin this in your contract). */
export const MEMBERSHIP_ID = CATALOG.membership.id;

export type MembershipProof = {
  /** Serialized UltraHonk proof — pass as `proof` to the hub. */
  proof: Hex;
  /** `[scope, root, nullifier]` as bytes32 — pass as `publicInputs` to the hub. */
  publicInputs: [Hex, Hex, Hex];
  scope: Hex;
  root: Hex;
  nullifier: Hex;
  leafIndex: number;
  timings: { witnessMs: number; proofMs: number };
};

type Numish = bigint | Hex | string | number;

async function prove(
  scope: bigint,
  secret: bigint,
  leafIndex: number,
  siblingPath: bigint[],
  root: bigint,
  onStep?: (step: string) => void,
): Promise<MembershipProof> {
  const reducedScope = toField(scope);
  onStep?.("Computing nullifier = Poseidon2(scope, secret)");
  const nullifier = await computeNullifier(reducedScope, secret);

  const circuitInput = {
    proposal_id: reducedScope.toString(),
    membership_root: root.toString(),
    nullifier_hash: nullifier.toString(),
    identity_secret: secret.toString(),
    leaf_index: leafIndex,
    sibling_path: siblingPath.map(s => s.toString()),
  };

  const [{ Noir }, { UltraHonkBackend }] = await Promise.all([
    import("@noir-lang/noir_js"),
    import("@aztec/bb.js"),
  ]);

  onStep?.("Executing Noir circuit → witness");
  const noir = new Noir(membershipCircuit as never);
  const witnessStart = performance.now();
  const { witness } = await noir.execute(circuitInput);
  const witnessMs = Math.round(performance.now() - witnessStart);

  onStep?.("Generating UltraHonk proof (keccakZK)");
  const backend = new UltraHonkBackend((membershipCircuit as { bytecode: string }).bytecode, { threads: 1 });
  const proofStart = performance.now();
  const { proof, publicInputs } = await backend.generateProof(witness, { keccakZK: true });
  const proofMs = Math.round(performance.now() - proofStart);

  const pi = publicInputs.map(p => pad(p as Hex, { size: 32 })) as [Hex, Hex, Hex];

  return {
    proof: toHex(proof),
    publicInputs: pi,
    scope: toBytes32(reducedScope),
    root: toBytes32(root),
    nullifier: toBytes32(nullifier),
    leafIndex,
    timings: { witnessMs, proofMs },
  };
}

/**
 * Prove membership from a member's own witness — their secret plus the precomputed sibling path
 * (e.g. derived once from the published member set). Needs nothing about other members.
 */
export async function proveMembershipFromWitness(params: {
  scope: Numish;
  secret: Numish;
  leafIndex: number;
  siblingPath: Numish[];
  root: Numish;
  onStep?: (step: string) => void;
}): Promise<MembershipProof> {
  return prove(
    toBig(params.scope),
    toBig(params.secret),
    params.leafIndex,
    params.siblingPath.map(toBig),
    toBig(params.root),
    params.onStep,
  );
}

/**
 * Convenience: build the tree from the full member secret set and prove for `voterIndex`. Suitable
 * for demos / small groups where one party holds all secrets; for the privacy-preserving flow,
 * build a witness from leaf commitments and use {proveMembershipFromWitness}.
 */
export async function proveMembershipFromSecrets(params: {
  scope: Numish;
  secrets: Numish[];
  voterIndex: number;
  onStep?: (step: string) => void;
}): Promise<MembershipProof> {
  const { voterIndex } = params;
  if (!Number.isInteger(voterIndex) || voterIndex < 0 || voterIndex >= params.secrets.length) {
    throw new Error(`voterIndex ${voterIndex} is outside the member set`);
  }
  params.onStep?.("Building Poseidon2 membership tree");
  const tree = await buildMembershipTree(params.secrets.map(toBig));
  const w = tree.proofs[voterIndex];
  return prove(toBig(params.scope), w.secret, w.leafIndex, w.siblingPath, tree.root, params.onStep);
}

export { buildMembershipTree, buildMembershipTreeFromLeaves };
