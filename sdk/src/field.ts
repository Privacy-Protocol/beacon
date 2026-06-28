import { hexToBigInt, isHex, pad, toHex } from "viem";
import { SNARK_SCALAR_FIELD } from "./constants";

export type Hex = `0x${string}`;

/** Accept a bigint or 0x-hex/decimal string and return a bigint. */
export function toBig(value: bigint | Hex | string | number): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  if (typeof value === "string") return value.startsWith("0x") ? hexToBigInt(value as Hex) : BigInt(value);
  throw new Error(`cannot convert value to bigint: ${String(value)}`);
}

/** 32-byte big-endian hex of a field element. */
export const toBytes32 = (value: bigint): Hex => pad(toHex(value), { size: 32 });

/** Reduce any value into the canonical BN254 field (what the circuit/verifier expect). */
export function toField(value: bigint | Hex | string | number): bigint {
  return ((toBig(value) % SNARK_SCALAR_FIELD) + SNARK_SCALAR_FIELD) % SNARK_SCALAR_FIELD;
}

/** Validate that a value is already a canonical field element (throws otherwise). */
export function requireField(value: bigint | Hex | string | number): bigint {
  const v = toBig(value);
  if (v < 0n || v >= SNARK_SCALAR_FIELD) throw new Error(`value is not a canonical BN254 field element: ${v}`);
  return v;
}

export const isHexString = isHex;
