/**
 * Poseidon2 hashing via Barretenberg WASM (@aztec/bb.js) — the same hash the Noir membership
 * circuit uses, so leaves, roots, and nullifiers all agree with on-chain verification.
 *
 * bb.js is imported dynamically so the WASM only loads when hashing is actually needed (and so the
 * module is import-safe in SSR/bundler contexts).
 */
import type { BarretenbergSync } from "@aztec/bb.js";

let apiPromise: Promise<BarretenbergSync> | null = null;

function getApi(): Promise<BarretenbergSync> {
  apiPromise ??= import("@aztec/bb.js").then(bb => bb.BarretenbergSync.initSingleton());
  return apiPromise;
}

function toBigEndian32(value: bigint): Uint8Array {
  const bytes = new Uint8Array(32);
  let v = value;
  for (let i = 31; i >= 0; i--) {
    bytes[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return bytes;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let v = 0n;
  for (const byte of bytes) v = (v << 8n) | BigInt(byte);
  return v;
}

/** Poseidon2 hash of field elements — matches Noir `Poseidon2::hash(values, values.len())`. */
export async function poseidon2(values: bigint[]): Promise<bigint> {
  const api = await getApi();
  const { hash } = api.poseidon2Hash({ inputs: values.map(toBigEndian32) } as never) as unknown as {
    hash: Uint8Array | { toBuffer: () => Uint8Array } | string;
  };

  if (hash instanceof Uint8Array) return bytesToBigInt(hash);
  if (typeof hash === "string") return BigInt(hash);
  return bytesToBigInt(hash.toBuffer());
}

/** Two-to-one Poseidon2 hash (Merkle nodes, nullifiers). */
export async function poseidon2Pair(left: bigint, right: bigint): Promise<bigint> {
  return poseidon2([left, right]);
}

/** Membership leaf for an identity secret: `Poseidon2(secret)`. */
export async function computeLeaf(secret: bigint): Promise<bigint> {
  return poseidon2([secret]);
}
