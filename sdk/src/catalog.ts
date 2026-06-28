import { circuitId } from "./circuitId";
import type { Hex } from "./field";

export type CatalogEntry = {
  name: string;
  version: number;
  /** On-chain circuit id; pin this in your consumer contract. */
  id: Hex;
  /** Ordered public-input layout the consumer must construct and bind to. */
  publicInputs: readonly string[];
  schema: string;
};

/**
 * The Beacon circuit catalog. Each entry's `id` matches `CircuitRegistry.circuitId(name, version)`.
 * v1 ships a single predicate: `membership`.
 */
export const CATALOG = {
  membership: {
    name: "membership",
    version: 1,
    id: circuitId("membership", 1),
    publicInputs: ["scope", "root", "nullifier"],
    schema: "scope,root,nullifier",
  },
} as const satisfies Record<string, CatalogEntry>;

export type CircuitName = keyof typeof CATALOG;
