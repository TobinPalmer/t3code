import {
  isDelegatedAppThread,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import type { ServerSettings } from "@t3tools/contracts/settings";
import * as DateTime from "effect/DateTime";

export function maxModeFailure(
  thread: OrchestrationV2ThreadShell | null,
  settings: ServerSettings,
  now: number,
) {
  if (
    thread === null ||
    settings.maxModeThreads[thread.id] !== true ||
    thread.status !== "failed" ||
    thread.latestRunId === null ||
    thread.activeRunId !== null ||
    thread.archivedAt !== null ||
    thread.settledOverride === "settled" ||
    thread.latestRunStopRequested === true ||
    thread.blockedOnThreadWait === true ||
    thread.pendingRuntimeRequest !== null ||
    isDelegatedAppThread(thread) ||
    (thread.snoozedUntil != null && DateTime.toEpochMillis(thread.snoozedUntil) > now)
  ) {
    return null;
  }
  const provider = settings.providerInstances[thread.providerInstanceId];
  if (provider?.enabled === false || (provider?.driver ?? thread.providerInstanceId) !== "codex") {
    return null;
  }
  const message = thread.lastError ?? "";
  if (/selected model is (currently )?at capacity/i.test(message)) {
    return {
      kind: "capacity" as const,
      runId: thread.latestRunId,
      retryAt:
        DateTime.toEpochMillis(
          thread.latestRunCompletedAt ?? thread.latestRunRequestedAt ?? thread.updatedAt,
        ) +
        10 * 60_000,
    };
  }
  if (
    thread.lastErrorClass === "usage_limit" ||
    /usage[ _]limit|rate[ _]limit|quota exceeded|\b429\b|auth_unavailable|no available auth|model_cooldown/i.test(
      message,
    )
  ) {
    return { kind: "quota" as const, runId: thread.latestRunId };
  }
  return null;
}

export function readMaxModeProbe(stdout: string) {
  const lines = stdout.trimEnd().split(/\r?\n/);
  const available = lines.at(-1) === "Would resume: true";
  const delay = lines
    .at(-2)
    ?.match(/^CLIProxy: \d+\/\d+ available, \d+ unknown\. Next quota check in (\d+)s\.$/);
  const waitSeconds = delay === undefined || delay === null ? 60 : Number(delay[1]);
  return {
    available: available && delay != null,
    waitMs: Math.min(Math.max(60, waitSeconds), 1200) * 1000,
  };
}
