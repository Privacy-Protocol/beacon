/**
 * Member identity primitives. A member's secret is a random BN254 field element; its public leaf
 * commitment is `Poseidon2(secret)`. The proposal/action nullifier for a given scope is
 * `Poseidon2(scope mod p, secret)` — deterministic per (scope, secret), so it can't be reused.
 */
import { SNARK_SCALAR_FIELD } from "./constants";
import { type Hex, toBytes32, toField } from "./field";
import { computeLeaf, poseidon2Pair } from "./poseidon";

export type Identity = {
  /** Private — keep on the member's device. */
  secret: bigint;
  /** Public commitment to hand to whoever builds the membership tree. */
  leaf: bigint;
  secretHex: Hex;
  leafHex: Hex;
};

/**
 * Generate a fresh identity: a uniformly random field-element secret + its leaf commitment.
 * Uses the platform CSPRNG (`crypto.getRandomValues`); rejection-samples below the field modulus.
 */
export async function createIdentity(): Promise<Identity> {
  let secret: bigint;
  do {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    secret = bytes.reduce((acc, b) => (acc << 8n) | BigInt(b), 0n);
  } while (secret >= SNARK_SCALAR_FIELD || secret === 0n);

  const leaf = await computeLeaf(secret);
  return { secret, leaf, secretHex: toBytes32(secret), leafHex: toBytes32(leaf) };
}

export { computeLeaf };

/** Proposal/action nullifier: `Poseidon2(scope mod p, secret)`. */
export async function computeNullifier(scope: bigint | Hex | string | number, secret: bigint | Hex | string | number): Promise<bigint> {
  return poseidon2Pair(toField(scope), toField(secret));
}
