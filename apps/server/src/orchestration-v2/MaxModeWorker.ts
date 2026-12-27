import { CommandId, MessageId, ThreadId, type RunId } from "@t3tools/contracts/baseSchemas";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import * as ServerSettings from "../serverSettings.ts";
import { maxModeFailure, readMaxModeProbe } from "./maxMode.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const scheduler = yield* Scheduler.Scheduler;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const threads = yield* ThreadManagement.ThreadManagementService;
    const settings = yield* ServerSettings.ServerSettingsService;
    const processRunner = yield* ProcessRunner.ProcessRunner;
    const { baseDir, cwd } = yield* ServerConfig.ServerConfig;
    const env = yield* HostProcess.Environment;
    const home = yield* HostProcess.HomeDirectory;
    const path = yield* Path.Path;
    const bin = path.join(home, ".local", "bin");
    const probes = new Map<ThreadId, { runId: RunId; nextAt: number }>();

    const check = Effect.fn("MaxModeWorker.check")(function* (threadId: ThreadId) {
      const now = yield* Clock.currentTimeMillis;
      const preferences = yield* settings.getSettings;
      const thread = yield* projections.getThreadShell(threadId);
      const failure = maxModeFailure(thread, preferences, now);
      if (failure === null) {
        probes.delete(threadId);
        return;
      }

      const previous = probes.get(threadId);
      if (previous?.runId === failure.runId && previous.nextAt > now) return;
      if (failure.kind === "capacity") {
        if (failure.retryAt > now) return;
      } else {
        probes.set(threadId, { runId: failure.runId, nextAt: now + 60_000 });
        const result = yield* processRunner.run({
          command: env.T3CODE_MAX_BINARY ?? "t3code-max",
          args: ["--check", threadId],
          cwd,
          env: {
            ...env,
            PATH: env.PATH ? `${bin}${path.delimiter}${env.PATH}` : bin,
            T3CODE_HOME: baseDir,
          },
          timeout: "1 minute",
          maxOutputBytes: 16_384,
        });
        if (result.code !== 0) {
          yield* Effect.logWarning("Max Mode quota check failed", { threadId, code: result.code });
          return;
        }
        const probe = readMaxModeProbe(result.stdout);
        if (!probe.available) {
          probes.set(threadId, { runId: failure.runId, nextAt: now + probe.waitMs });
          return;
        }
      }

      probes.set(threadId, { runId: failure.runId, nextAt: now + 60_000 });
      const identity = `max-mode:${threadId}:${failure.runId}`;
      yield* threads.dispatch({
        type: "message.dispatch",
        commandId: CommandId.make(identity),
        messageId: MessageId.make(identity),
        threadId,
        manualContinuationOfRunId: failure.runId,
        maxModeContinuation: true,
        text: "Continue where you left off.",
        attachments: [],
        dispatchMode: { type: "start_immediately" },
        createdBy: "agent",
        creationSource: "server",
      });
      probes.set(threadId, { runId: failure.runId, nextAt: Infinity });
    });

    yield* scheduler.register(
      "max-mode",
      Effect.gen(function* () {
        const preferences = yield* settings.getSettings;
        for (const threadId of probes.keys()) {
          if (preferences.maxModeThreads[threadId] !== true) probes.delete(threadId);
        }
        yield* Effect.forEach(
          Object.keys(preferences.maxModeThreads),
          (id) =>
            check(ThreadId.make(id)).pipe(
              Effect.catch((error) =>
                Effect.logWarning("Max Mode could not check thread", { id, error }),
              ),
            ),
          { concurrency: 4, discard: true },
        );
      }),
    );
  }),
);
