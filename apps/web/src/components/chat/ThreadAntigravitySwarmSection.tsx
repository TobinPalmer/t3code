import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { AntigravitySwarmGetResult, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { T, Var } from "gt-react";
import { ArrowRightIcon, UsersIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { antigravitySwarmEnvironment } from "~/state/antigravitySwarm";
import { useEnvironmentQuery } from "~/state/query";
import { Badge } from "../ui/badge";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "./threadDetailsPanelStyles";

export function ThreadAntigravitySwarmSection(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly enabled: boolean;
}) {
  const query = useEnvironmentQuery<AntigravitySwarmGetResult, unknown>(
    props.enabled
      ? antigravitySwarmEnvironment.getSwarm({
          environmentId: props.environmentId,
          input: { threadId: props.threadId },
        })
      : null,
  );

  const swarm = query.data?.swarm ?? null;
  if (swarm === null) return null;

  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const openSwarm = (memberId?: string) => {
    useRightPanelStore.getState().openAntigravitySwarm(threadRef, {
      sessionId: swarm.sessionId,
      ...(memberId ? { memberId } : {}),
    });
  };

  return (
    <div data-testid="thread-details-antigravity-swarm" className="flex flex-col gap-1">
      <ThreadDetailsControl onClick={() => openSwarm()}>
        <UsersIcon aria-hidden className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-info")} />
        <span className={THREAD_DETAILS_PANEL_LABEL_CLASS}>
          {swarm.kind === "swarm" ? <T>Antigravity Swarm</T> : <T>Antigravity Subagents</T>}
        </span>
        <Badge size="sm" variant={swarm.activeCount > 0 ? "info" : "secondary"}>
          {swarm.activeCount > 0 ? (
            <T>
              <Var>{swarm.activeCount}</Var>/<Var>{swarm.totalMembers}</Var> active
            </T>
          ) : (
            <T>
              <Var>{swarm.totalMembers}</Var> agents
            </T>
          )}
        </Badge>
        <ArrowRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </ThreadDetailsControl>
    </div>
  );
}
