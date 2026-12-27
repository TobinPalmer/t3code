import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  AntigravitySwarmListResult,
  AntigravitySwarmMemberStatus,
  AntigravitySwarmSummary,
  EnvironmentId,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, Var } from "gt-react";
import { ChevronDownIcon, ChevronRightIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { antigravitySwarmEnvironment } from "~/state/antigravitySwarm";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Badge } from "../ui/badge";
import { toastManager } from "../ui/toast";

function statusDotClass(status: AntigravitySwarmMemberStatus): string {
  switch (status) {
    case "working":
      return "bg-info";
    case "waiting":
      return "bg-success";
    case "stopped":
    case "killed":
      return "bg-muted-foreground/45";
  }
}

export function SidebarAntigravitySwarms(props: {
  readonly activeThreadRef: ScopedThreadRef | null;
  readonly fallbackThreadRef?: ScopedThreadRef | null;
  readonly onBeforeOpen?: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const environmentId = props.activeThreadRef?.environmentId ?? primaryEnvironmentId;
  const [sectionCollapsed, setSectionCollapsed] = useState(false);
  const [expandedSessions, setExpandedSessions] = useState<ReadonlySet<string>>(() => new Set());

  const query = useEnvironmentQuery<AntigravitySwarmListResult, unknown>(
    environmentId !== null
      ? antigravitySwarmEnvironment.listSwarms({
          environmentId,
          input: {},
        })
      : null,
  );

  const swarms = query.data?.swarms ?? [];
  if (environmentId === null || swarms.length === 0) {
    return null;
  }

  const totalActive = swarms.reduce((sum, swarm) => sum + swarm.activeCount, 0);

  const toggleExpanded = (sessionId: string) => {
    setExpandedSessions((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });
  };

  const openViewer = (
    envId: EnvironmentId,
    swarm: AntigravitySwarmSummary,
    memberConversationId?: string,
  ) => {
    props.onBeforeOpen?.();
    const targetRef =
      swarm.linkedThreadId !== null
        ? scopeThreadRef(envId, swarm.linkedThreadId)
        : (props.activeThreadRef ?? props.fallbackThreadRef ?? null);
    if (targetRef === null) {
      toastManager.add({
        type: "info",
        title: gt`Open or start a thread to inspect external swarms`,
      });
      return;
    }
    const shouldNavigate =
      props.activeThreadRef === null ||
      props.activeThreadRef.threadId !== targetRef.threadId ||
      props.activeThreadRef.environmentId !== targetRef.environmentId;
    if (shouldNavigate) {
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(targetRef),
      });
    }
    useRightPanelStore.getState().openAntigravitySwarm(targetRef, {
      sessionId: swarm.sessionId,
      ...(memberConversationId ? { memberId: memberConversationId } : {}),
    });
  };

  return (
    <section
      data-testid="sidebar-antigravity-swarms"
      aria-label={gt`Antigravity Swarms`}
      className="mb-2 flex flex-col gap-0.5 px-1"
    >
      <button
        type="button"
        aria-expanded={!sectionCollapsed}
        onClick={() => setSectionCollapsed((prev) => !prev)}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs font-medium text-muted-foreground/85 transition-colors hover:bg-accent/40 hover:text-foreground"
      >
        {sectionCollapsed ? (
          <ChevronRightIcon aria-hidden className="size-3.5 shrink-0" />
        ) : (
          <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" />
        )}
        <UsersIcon aria-hidden className="size-3.5 shrink-0 text-info" />
        <span className="min-w-0 flex-1 truncate">
          <T>Antigravity Swarms</T>
        </span>
        {totalActive > 0 ? (
          <Badge size="sm" variant="info">
            <T>
              <Var>{totalActive}</Var> active
            </T>
          </Badge>
        ) : (
          <span className="font-mono text-3xs text-muted-foreground">{swarms.length}</span>
        )}
      </button>

      {!sectionCollapsed ? (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {swarms.map((swarm) => {
            const isExpanded = expandedSessions.has(swarm.sessionId);
            const isWorking = swarm.activeCount > 0;
            const visibleMembers = swarm.membersPreview.filter(
              (m) => m.status !== "killed" && m.status !== "stopped",
            );
            return (
              <li key={swarm.sessionId} className="flex flex-col gap-0.5">
                <div className="group flex items-center gap-0.5 rounded-lg hover:bg-accent/50">
                  <button
                    type="button"
                    aria-label={isExpanded ? gt`Collapse swarm agents` : gt`Expand swarm agents`}
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpanded(swarm.sessionId)}
                    className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                  >
                    {isExpanded ? (
                      <ChevronDownIcon className="size-3.5" />
                    ) : (
                      <ChevronRightIcon className="size-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openViewer(environmentId, swarm)}
                    className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 py-1.5 pr-2 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          isWorking ? "bg-info" : "bg-success",
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                        {swarm.title}
                      </span>
                      <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                        {swarm.activeCount > 0
                          ? `${swarm.activeCount}/${swarm.totalMembers}`
                          : `${swarm.totalMembers}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 pl-3.5 text-2xs text-muted-foreground">
                      <span className="shrink-0 capitalize">
                        {swarm.kind === "swarm" ? <T>Swarm</T> : <T>Subagents</T>}
                      </span>
                      {swarm.boardPostCount > 0 ? (
                        <span className="shrink-0 font-mono">#{swarm.boardPostCount}</span>
                      ) : null}
                      {swarm.latestBoardPost ? (
                        <span className="min-w-0 flex-1 truncate">
                          @{swarm.latestBoardPost.agent}
                        </span>
                      ) : null}
                    </div>
                  </button>
                </div>

                {isExpanded && visibleMembers.length > 0 ? (
                  <ul className="m-0 ml-5 flex list-none flex-col gap-0.5 border-l border-border/60 pl-2">
                    {visibleMembers.slice(0, 12).map((member) => (
                      <li key={member.conversationId}>
                        <button
                          type="button"
                          onClick={() => openViewer(environmentId, swarm, member.conversationId)}
                          className="flex w-full cursor-pointer flex-col rounded-md px-1.5 py-1 text-left transition-colors hover:bg-accent/50"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                statusDotClass(member.status),
                              )}
                            />
                            <span className="min-w-0 flex-1 truncate font-mono text-2xs font-medium text-foreground/90">
                              {member.role === "subagent" ? member.name : `@${member.name}`}
                            </span>
                          </div>
                          {member.currentActivity ? (
                            <span className="truncate pl-3 text-3xs text-muted-foreground">
                              {member.currentActivity}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
