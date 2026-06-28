import { encodeAbiParameters, keccak256 } from "viem";
import type { Hex } from "./field";

/**
 * Content-addressed circuit id, identical to the on-chain `CircuitRegistry.circuitId`:
 * `keccak256(abi.encode(name, version))`. Pin the returned value as a constant in your contract.
 */
export function circuitId(name: string, version: number): Hex {
  return keccak256(
    encodeAbiParameters([{ type: "string" }, { type: "uint32" }], [name, version]),
  );
}
