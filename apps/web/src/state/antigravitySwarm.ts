import { createAntigravitySwarmEnvironmentAtoms } from "@t3tools/client-runtime/state/antigravitySwarm";

import { connectionAtomRuntime } from "../connection/runtime";

export const antigravitySwarmEnvironment =
  createAntigravitySwarmEnvironmentAtoms(connectionAtomRuntime);
