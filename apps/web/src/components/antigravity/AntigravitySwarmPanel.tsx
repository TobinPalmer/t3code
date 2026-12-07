import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  AntigravitySwarmControlAction,
  AntigravitySwarmDetail,
  AntigravitySwarmGetResult,
  AntigravitySwarmListResult,
  AntigravitySwarmMember,
  EnvironmentId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, Var } from "gt-react";
import {
  ActivityIcon,
  ExternalLinkIcon,
  GitForkIcon,
  MessageSquareIcon,
  PauseIcon,
  PencilIcon,
  PlusIcon,
  RadioIcon,
  RefreshCwIcon,
  TargetIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { antigravitySwarmEnvironment } from "~/state/antigravitySwarm";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { AntigravitySwarmAgentsTab } from "./AntigravitySwarmAgentsTab";
import { AntigravitySwarmBoardTab } from "./AntigravitySwarmBoardTab";
import {
  AddSwarmWorkerDialog,
  KillSwarmMemberDialog,
  RenameSwarmDialog,
  SwitchSwarmModelDialog,
} from "./AntigravitySwarmDialogs";
import { AntigravitySwarmGraphTab } from "./AntigravitySwarmGraphTab";
import { AntigravitySwarmPlanTab } from "./AntigravitySwarmPlanTab";

export type AntigravitySwarmTab = "agents" | "board" | "graph" | "plan";

export function AntigravitySwarmPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly initialSessionId?: string | null;
  readonly initialMemberId?: string | null;
  readonly initialTab?: AntigravitySwarmTab;
  readonly onSessionChange?: (sessionId: string) => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const [selectedSessionOverride, setSelectedSessionOverride] = useState<string | null>(null);
  const [memberSelection, setMemberSelection] = useState<{
    readonly sessionId: string | null;
    readonly memberId: string | null;
    readonly fromPropMemberId: string | null;
  }>({
    sessionId: null,
    memberId: null,
    fromPropMemberId: props.initialMemberId ?? null,
  });
  const [activeTab, setActiveTab] = useState<AntigravitySwarmTab>(props.initialTab ?? "agents");
  const [live, setLive] = useState(true);
  const [pausedFallback, setPausedFallback] = useState<AntigravitySwarmDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const [addWorkerOpen, setAddWorkerOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [switchModelTarget, setSwitchModelTarget] = useState<AntigravitySwarmMember | null>(null);
  const [killTarget, setKillTarget] = useState<AntigravitySwarmMember | null>(null);

  const canOperatePermission = useAtomValue(
    antigravitySwarmEnvironment.controlSwarm.permissionAtom(props.environmentId),
  );
  const runControl = useAtomCommand(antigravitySwarmEnvironment.controlSwarm);

  const listQuery = useEnvironmentQuery<AntigravitySwarmListResult, unknown>(
    antigravitySwarmEnvironment.listSwarms({
      environmentId: props.environmentId,
      input: {},
    }),
  );

  const swarms = listQuery.data?.swarms ?? [];
  const requestedSessionId =
    (props.onSessionChange !== undefined ? props.initialSessionId : selectedSessionOverride) ??
    props.initialSessionId ??
    swarms.find((s) => s.linkedThreadId === props.threadRef.threadId)?.sessionId ??
    swarms[0]?.sessionId ??
    null;

  const detailQueryFamily = live
    ? antigravitySwarmEnvironment.getSwarm
    : antigravitySwarmEnvironment.getSwarmSnapshot;

  const detailQuery = useEnvironmentQuery<AntigravitySwarmGetResult, unknown>(
    requestedSessionId !== null
      ? detailQueryFamily({
          environmentId: props.environmentId,
          input: {
            sessionId: requestedSessionId,
            threadId: props.threadRef.threadId,
          },
        })
      : detailQueryFamily({
          environmentId: props.environmentId,
          input: { threadId: props.threadRef.threadId },
        }),
  );

  const detail =
    detailQuery.data?.swarm ??
    (!live && pausedFallback !== null && pausedFallback.sessionId === requestedSessionId
      ? pausedFallback
      : null);
  const canControl = detail !== null && detail.canControl && canOperatePermission;
  const effectiveTab: AntigravitySwarmTab =
    activeTab === "plan" && detail?.plan === null ? "agents" : activeTab;

  const activeMemberId =
    memberSelection.sessionId === requestedSessionId &&
    memberSelection.fromPropMemberId === (props.initialMemberId ?? null)
      ? memberSelection.memberId
      : (props.initialMemberId ?? null);

  const selectMember = (memberId: string | null) => {
    setMemberSelection({
      sessionId: requestedSessionId,
      memberId,
      fromPropMemberId: props.initialMemberId ?? null,
    });
  };

  const selectedMember =
    detail?.members.find((m) => m.conversationId === activeMemberId) ??
    detail?.members.find((m) => m.status === "working") ??
    detail?.members[0] ??
    null;

  const handleDispatchControl = async (action: AntigravitySwarmControlAction): Promise<boolean> => {
    if (detail === null || busy) return false;
    setBusy(true);
    const result = await runControl({
      environmentId: props.environmentId,
      input: {
        sessionId: detail.sessionId,
        ...(detail.linkedThreadId !== null ? { threadId: detail.linkedThreadId } : {}),
        action,
      },
    });
    setBusy(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt`Swarm control failed`,
      });
      return false;
    }
    toastManager.add({
      type: "success",
      title: result.value.message,
    });
    detailQuery.refresh();
    listQuery.refresh();
    return true;
  };

  const handleOpenChildThread = (childThreadId: ThreadId) => {
    useRightPanelStore.getState().openThread(props.threadRef, childThreadId);
  };

  const handleOpenCoordinatorThread = (threadId: ThreadId) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(props.environmentId, threadId)),
    });
  };

  const handleSelectSession = (sessionId: string) => {
    setSelectedSessionOverride(sessionId);
    setMemberSelection({
      sessionId,
      memberId: null,
      fromPropMemberId: props.initialMemberId ?? null,
    });
    setPausedFallback(null);
    props.onSessionChange?.(sessionId);
  };

  const handleToggleLive = () => {
    if (live) {
      setPausedFallback(detail);
      setLive(false);
    } else {
      setPausedFallback(null);
      setLive(true);
    }
  };

  const handleRefresh = () => {
    listQuery.refresh();
    detailQuery.refresh();
  };

  const currentSwarmSummary =
    swarms.find((entry) => entry.sessionId === (detail?.sessionId ?? requestedSessionId)) ?? null;

  return (
    <div
      data-testid="antigravity-swarm-panel"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Header */}
      <header className="flex flex-col gap-2 border-b border-border/70 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {swarms.length > 1 ? (
              <Select
                value={detail?.sessionId ?? requestedSessionId ?? null}
                onValueChange={(value) => {
                  if (value !== null) handleSelectSession(value);
                }}
              >
                <SelectTrigger
                  size="compact"
                  className="w-auto min-w-0 max-w-[300px]"
                  aria-label={gt`Select Antigravity swarm session`}
                >
                  <span className="truncate font-medium">
                    {currentSwarmSummary !== null
                      ? `${currentSwarmSummary.title} (${currentSwarmSummary.activeCount}/${currentSwarmSummary.totalMembers})`
                      : (detail?.title ?? gt`Antigravity Swarm`)}
                  </span>
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {swarms.map((entry) => (
                    <SelectItem key={entry.sessionId} value={entry.sessionId}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate">{entry.title}</span>
                        <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                          {entry.activeCount}/{entry.totalMembers}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            ) : (
              <h2 className="min-w-0 truncate text-sm font-semibold text-foreground">
                {detail?.title ?? gt`Antigravity Swarm`}
              </h2>
            )}
          </div>

          <div className="flex items-center gap-1">
            {detail !== null &&
            detail.linkedThreadId !== null &&
            detail.linkedThreadId !== props.threadRef.threadId ? (
              <SharedTooltipTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={gt`Open coordinator thread`}
                    onClick={() => handleOpenCoordinatorThread(detail.linkedThreadId!)}
                  />
                }
                label={gt`Open coordinator thread`}
              >
                <ExternalLinkIcon />
              </SharedTooltipTrigger>
            ) : null}

            {detail !== null && detail.kind === "swarm" ? (
              <>
                <SharedTooltipTrigger
                  render={
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={!canControl || busy}
                      onClick={() => setAddWorkerOpen(true)}
                    />
                  }
                  label={
                    canControl
                      ? gt`Spawn a new worker in this swarm`
                      : gt`Controls are available for swarms started inside T3 Code`
                  }
                >
                  <PlusIcon />
                  <T>Add worker</T>
                </SharedTooltipTrigger>

                <SharedTooltipTrigger
                  render={
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      disabled={!canControl || busy}
                      aria-label={gt`Rename swarm`}
                      onClick={() => setRenameOpen(true)}
                    />
                  }
                  label={gt`Rename swarm`}
                >
                  <PencilIcon />
                </SharedTooltipTrigger>
              </>
            ) : null}

            {detail !== null ? (
              <SharedTooltipTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={!canControl || busy}
                    aria-label={gt`Ask coordinator for status`}
                    onClick={() => void handleDispatchControl({ kind: "request_status" })}
                  />
                }
                label={gt`Ask coordinator for status`}
              >
                <ActivityIcon />
              </SharedTooltipTrigger>
            ) : null}

            <Button size="xs" variant={live ? "secondary" : "ghost"} onClick={handleToggleLive}>
              {live ? (
                <RadioIcon className="size-3 text-success" />
              ) : (
                <PauseIcon className="size-3 text-muted-foreground" />
              )}
              {live ? <T>Live</T> : <T>Paused</T>}
            </Button>

            <SharedTooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Refresh swarm state`}
                  onClick={handleRefresh}
                />
              }
              label={gt`Refresh`}
            >
              <RefreshCwIcon />
            </SharedTooltipTrigger>
          </div>
        </div>

        {detail !== null ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Badge size="sm" variant={detail.kind === "swarm" ? "info" : "secondary"}>
                {detail.kind === "swarm" ? <T>Swarm</T> : <T>Subagents</T>}
              </Badge>
              {!detail.canControl ? (
                <Badge size="sm" variant="outline">
                  <T>External · Read only</T>
                </Badge>
              ) : null}
              {detail.goalLine ? <span className="min-w-0 truncate">{detail.goalLine}</span> : null}
            </div>
            <div className="flex shrink-0 items-center gap-2 font-mono text-2xs">
              <span className="inline-flex items-center gap-1 text-foreground">
                <span className="size-1.5 rounded-full bg-info" />
                <T>
                  <Var>{detail.activeCount}</Var> active
                </T>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-success" />
                <T>
                  <Var>{detail.waitingCount}</Var> waiting
                </T>
              </span>
              {detail.retiredCount > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-muted-foreground/45" />
                  <T>
                    <Var>{detail.retiredCount}</Var> retired
                  </T>
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </header>

      {/* Main Content */}
      {detailQuery.error !== null ? (
        <div className="p-4 text-xs text-destructive-foreground">{detailQuery.error}</div>
      ) : detail === null && (listQuery.data === undefined || detailQuery.isPending) ? (
        <div className="flex flex-1 items-center justify-center gap-2 p-6 text-xs text-muted-foreground">
          <Spinner className="size-4" />
          <T>Loading Antigravity swarm…</T>
        </div>
      ) : detail === null ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
          <UsersIcon aria-hidden className="size-8 text-muted-foreground/45" />
          <h3 className="text-sm font-medium text-foreground">
            <T>No active Antigravity swarm</T>
          </h3>
          <p className="max-w-xs text-xs text-muted-foreground">
            <T>
              Start a /swarm or launch Antigravity subagents in any Antigravity thread to inspect
              workers, board posts, graphs, and live transcripts here.
            </T>
          </p>
        </div>
      ) : (
        <>
          {/* Tab strip */}
          <nav
            role="tablist"
            aria-label={gt`Swarm viewer sections`}
            className="flex items-center gap-1 border-b border-border/70 px-3 py-1.5"
          >
            <SwarmTabButton
              active={effectiveTab === "agents"}
              onClick={() => setActiveTab("agents")}
              icon={<UsersIcon className="size-3.5" />}
              label={gt`Agents`}
              count={detail.totalMembers}
            />
            <SwarmTabButton
              active={effectiveTab === "board"}
              onClick={() => setActiveTab("board")}
              icon={<MessageSquareIcon className="size-3.5" />}
              label={detail.kind === "swarm" ? gt`Board` : gt`Messages`}
              count={detail.boardPostCount}
            />
            <SwarmTabButton
              active={effectiveTab === "graph"}
              onClick={() => setActiveTab("graph")}
              icon={<GitForkIcon className="size-3.5" />}
              label={gt`Graph`}
            />
            {detail.plan !== null ? (
              <SwarmTabButton
                active={effectiveTab === "plan"}
                onClick={() => setActiveTab("plan")}
                icon={<TargetIcon className="size-3.5" />}
                label={gt`Plan`}
                count={detail.plan.threads.length}
              />
            ) : null}
          </nav>

          {effectiveTab === "agents" ? (
            <AntigravitySwarmAgentsTab
              environmentId={props.environmentId}
              detail={detail}
              selectedMemberId={selectedMember?.conversationId ?? null}
              live={live}
              canControl={canControl}
              busy={busy}
              onSelectMember={(conversationId) => selectMember(conversationId)}
              onOpenChildThread={handleOpenChildThread}
              onRequestSwitchModel={(member) => setSwitchModelTarget(member)}
              onRequestKillMember={(member) => setKillTarget(member)}
              onDispatchControl={handleDispatchControl}
            />
          ) : effectiveTab === "board" ? (
            <AntigravitySwarmBoardTab
              detail={detail}
              selectedMember={selectedMember}
              canControl={canControl}
              busy={busy}
              onSelectMemberByName={(name) => {
                const match = detail.members.find((m) => m.name === name);
                if (match !== undefined) {
                  selectMember(match.conversationId);
                  setActiveTab("agents");
                }
              }}
              onDispatchControl={handleDispatchControl}
            />
          ) : effectiveTab === "graph" ? (
            <AntigravitySwarmGraphTab
              detail={detail}
              selectedMemberId={selectedMember?.conversationId ?? null}
              onSelectMember={(conversationId) => {
                selectMember(conversationId);
                setActiveTab("agents");
              }}
            />
          ) : (
            <AntigravitySwarmPlanTab
              detail={detail}
              onInspectMember={(conversationId) => {
                selectMember(conversationId);
                setActiveTab("agents");
              }}
            />
          )}

          {/* Control Dialogs */}
          <AddSwarmWorkerDialog
            open={addWorkerOpen}
            onOpenChange={setAddWorkerOpen}
            availableModels={detail.availableModels}
            busy={busy}
            onSubmit={handleDispatchControl}
          />
          <RenameSwarmDialog
            key={detail.title}
            open={renameOpen}
            onOpenChange={setRenameOpen}
            currentTitle={detail.title}
            busy={busy}
            onSubmit={(title) => handleDispatchControl({ kind: "rename_swarm", title })}
          />
          {switchModelTarget !== null ? (
            <SwitchSwarmModelDialog
              key={switchModelTarget.conversationId}
              open
              onOpenChange={(open) => {
                if (!open) setSwitchModelTarget(null);
              }}
              memberName={switchModelTarget.name}
              currentModel={switchModelTarget.model}
              availableModels={detail.availableModels}
              busy={busy}
              onSubmit={handleDispatchControl}
            />
          ) : null}
          {killTarget !== null ? (
            <KillSwarmMemberDialog
              key={killTarget.conversationId}
              open
              onOpenChange={(open) => {
                if (!open) setKillTarget(null);
              }}
              isSwarm={detail.kind === "swarm"}
              memberName={killTarget.name}
              conversationId={killTarget.conversationId}
              workspaceMode={killTarget.workspaceMode}
              busy={busy}
              onConfirm={() =>
                handleDispatchControl({
                  kind: "kill_member",
                  memberName: killTarget.name,
                  conversationId: killTarget.conversationId,
                })
              }
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function SwarmTabButton(props: {
  readonly active: boolean;
  readonly onClick: () => void;
  readonly icon: React.ReactNode;
  readonly label: string;
  readonly count?: number;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={props.active}
      onClick={props.onClick}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
        props.active
          ? "bg-secondary text-secondary-foreground"
          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      {props.icon}
      <span>{props.label}</span>
      {props.count !== undefined ? (
        <span className="font-mono text-3xs opacity-75">{props.count}</span>
      ) : null}
    </button>
  );
}
