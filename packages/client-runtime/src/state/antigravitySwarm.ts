import { WS_METHODS } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand, createEnvironmentRpcQueryAtomFamily } from "./runtime.ts";

export function createAntigravitySwarmEnvironmentAtoms<R, ER>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, ER>,
) {
  return {
    listSwarms: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:antigravity:list-swarms",
      tag: WS_METHODS.antigravityListSwarms,
      staleTimeMs: 2_000,
      idleTtlMs: 30_000,
      refreshIntervalMs: 3_000,
    }),
    getSwarm: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:antigravity:get-swarm",
      tag: WS_METHODS.antigravityGetSwarm,
      staleTimeMs: 1_500,
      idleTtlMs: 15_000,
      refreshIntervalMs: 2_000,
    }),
    getSwarmSnapshot: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:antigravity:get-swarm-snapshot",
      tag: WS_METHODS.antigravityGetSwarm,
      staleTimeMs: 60_000,
      idleTtlMs: 30_000,
    }),
    getAgentTranscript: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:antigravity:get-swarm-agent-transcript",
      tag: WS_METHODS.antigravityGetSwarmAgentTranscript,
      staleTimeMs: 1_500,
      idleTtlMs: 15_000,
      refreshIntervalMs: 2_000,
    }),
    getAgentTranscriptSnapshot: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:antigravity:get-swarm-agent-transcript-snapshot",
      tag: WS_METHODS.antigravityGetSwarmAgentTranscript,
      staleTimeMs: 60_000,
      idleTtlMs: 30_000,
    }),
    controlSwarm: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:antigravity:control-swarm",
      tag: WS_METHODS.antigravityControlSwarm,
    }),
  };
}
