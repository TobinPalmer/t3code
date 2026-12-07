import type {
  AntigravitySwarmAgentStep,
  AntigravitySwarmAgentTranscript,
  AntigravitySwarmControlAction,
  AntigravitySwarmDetail,
  AntigravitySwarmMember,
  AntigravitySwarmMemberStatus,
  EnvironmentId,
  ThreadId,
} from "@t3tools/contracts";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  AlertCircleIcon,
  ArrowDownToLineIcon,
  BotIcon,
  BrainIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  CpuIcon,
  ExternalLinkIcon,
  FolderGit2Icon,
  LayersIcon,
  ListTreeIcon,
  SearchIcon,
  SendHorizontalIcon,
  TerminalSquareIcon,
  Trash2Icon,
  WrenchIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { antigravitySwarmEnvironment } from "~/state/antigravitySwarm";
import { useEnvironmentQuery } from "~/state/query";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import {
  filterSwarmMembers,
  formatCompactModelName,
  formatCompactTokens,
  groupSwarmMembers,
  isMemberRetired,
  type SwarmMemberGroupMode,
  type SwarmMemberStatusFilter,
} from "./antigravitySwarm.logic";

type StepFilter = "all" | "tools" | "thinking" | "messages" | "errors";
type InspectorSubTab = "activity" | "tasks";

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

function statusBadgeVariant(status: AntigravitySwarmMemberStatus) {
  switch (status) {
    case "working":
      return "info" as const;
    case "waiting":
      return "success" as const;
    case "stopped":
      return "warning" as const;
    case "killed":
      return "secondary" as const;
  }
}

function statusLabel(status: AntigravitySwarmMemberStatus, gt: ReturnType<typeof useGT>): string {
  switch (status) {
    case "working":
      return gt`Active`;
    case "waiting":
      return gt`Waiting`;
    case "stopped":
      return gt`Stopped`;
    case "killed":
      return gt`Killed`;
  }
}

function stepMatchesFilter(step: AntigravitySwarmAgentStep, filter: StepFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "tools":
      return step.toolCalls.length > 0 || step.type === "GENERIC";
    case "thinking":
      return step.thinking !== null;
    case "messages":
      return step.type === "SYSTEM_MESSAGE" || step.type === "USER_INPUT";
    case "errors":
      return step.error !== null || step.status === "ERROR";
  }
}

export function AntigravitySwarmAgentsTab(props: {
  readonly environmentId: EnvironmentId;
  readonly detail: AntigravitySwarmDetail;
  readonly selectedMemberId: string | null;
  readonly live: boolean;
  readonly canControl: boolean;
  readonly busy: boolean;
  readonly onSelectMember: (conversationId: string) => void;
  readonly onOpenChildThread?: (threadId: ThreadId) => void;
  readonly onRequestSwitchModel: (member: AntigravitySwarmMember) => void;
  readonly onRequestKillMember: (member: AntigravitySwarmMember) => void;
  readonly onDispatchControl: (action: AntigravitySwarmControlAction) => Promise<boolean>;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SwarmMemberStatusFilter>("all");
  const [groupMode, setGroupMode] = useState<SwarmMemberGroupMode>("status");
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(
    () => new Set(["retired"]),
  );

  const filtered = filterSwarmMembers(props.detail.members, query, statusFilter);
  const groups = groupSwarmMembers(props.detail, filtered, groupMode, messages);
  const selectedMember =
    props.detail.members.find((m) => m.conversationId === props.selectedMemberId) ??
    filtered[0] ??
    props.detail.members[0] ??
    null;

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const hasPlanThreads = props.detail.plan !== null && props.detail.plan.threads.length > 0;

  return (
    <div className="@container flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden @[700px]:flex-row">
        {/* Roster pane */}
        <div className="flex max-h-[42%] min-h-[160px] shrink-0 flex-col border-b border-border/70 @[700px]:max-h-none @[700px]:w-72 @[700px]:border-r @[700px]:border-b-0">
          <div className="flex flex-col gap-1.5 border-b border-border/60 p-2.5">
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                size="sm"
                type="search"
                aria-label={gt`Search agents`}
                placeholder={gt`Search agents...`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </InputGroup>

            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-0.5">
                {(
                  [
                    ["all", gt`All`],
                    ["active", gt`Active`],
                    ["waiting", gt`Waiting`],
                    ["retired", gt`Retired`],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setStatusFilter(value)}
                    className={cn(
                      "cursor-pointer rounded-md px-1.5 py-0.5 text-2xs font-medium transition-colors",
                      statusFilter === value
                        ? "bg-secondary text-secondary-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {hasPlanThreads ? (
                <Button
                  size="micro"
                  variant="ghost"
                  onClick={() => setGroupMode((prev) => (prev === "status" ? "plan" : "status"))}
                >
                  <LayersIcon />
                  {groupMode === "status" ? <T>By plan</T> : <T>By status</T>}
                </Button>
              ) : null}
            </div>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            {groups.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                <T>No agents match your filter.</T>
              </p>
            ) : (
              <div className="flex flex-col gap-2 p-2">
                {groups.map((group) => {
                  const isCollapsed =
                    statusFilter !== "retired" &&
                    group.collapsible &&
                    collapsedGroups.has(group.id);
                  return (
                    <section key={group.id} className="flex flex-col gap-0.5">
                      {group.collapsible ? (
                        <button
                          type="button"
                          onClick={() => toggleGroup(group.id)}
                          className="flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-1 text-2xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          {isCollapsed ? (
                            <ChevronRightIcon className="size-3 shrink-0" />
                          ) : (
                            <ChevronDownIcon className="size-3 shrink-0" />
                          )}
                          <span className="truncate">{group.title}</span>
                          <span className="ml-auto font-mono text-3xs opacity-75">
                            {group.members.length}
                          </span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1 px-1.5 py-1 text-2xs font-medium text-muted-foreground">
                          <span className="truncate">{group.title}</span>
                          <span className="ml-auto font-mono text-3xs opacity-75">
                            {group.members.length}
                          </span>
                        </div>
                      )}

                      {!isCollapsed
                        ? group.members.map((member) => {
                            const selected =
                              selectedMember?.conversationId === member.conversationId;
                            return (
                              <button
                                key={member.conversationId}
                                type="button"
                                onClick={() => props.onSelectMember(member.conversationId)}
                                className={cn(
                                  "flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-left transition-colors",
                                  selected
                                    ? "bg-accent text-foreground"
                                    : "hover:bg-accent/50 text-foreground/90",
                                )}
                              >
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "size-2 shrink-0 rounded-full",
                                      statusDotClass(member.status),
                                    )}
                                  />
                                  <span className="min-w-0 flex-1 truncate font-mono text-xs font-medium">
                                    {member.role === "subagent" ? member.name : `@${member.name}`}
                                  </span>
                                  {member.lastPostSeq !== null ? (
                                    <span className="shrink-0 font-mono text-3xs text-muted-foreground">
                                      #{member.lastPostSeq}
                                    </span>
                                  ) : null}
                                </div>
                                {member.currentActivity?.summary || member.taskDescription ? (
                                  <p className="truncate pl-3.5 text-2xs text-muted-foreground">
                                    {member.currentActivity?.summary ?? member.taskDescription}
                                  </p>
                                ) : null}
                              </button>
                            );
                          })
                        : null}
                    </section>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>

        {/* Live Agent Inspector pane */}
        {selectedMember !== null ? (
          <AgentLiveInspector
            key={selectedMember.conversationId}
            environmentId={props.environmentId}
            detail={props.detail}
            member={selectedMember}
            live={props.live}
            canControl={props.canControl}
            busy={props.busy}
            {...(props.onOpenChildThread ? { onOpenChildThread: props.onOpenChildThread } : {})}
            onRequestSwitchModel={() => props.onRequestSwitchModel(selectedMember)}
            onRequestKillMember={() => props.onRequestKillMember(selectedMember)}
            onDispatchControl={props.onDispatchControl}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-xs text-muted-foreground">
            <T>Select an agent to inspect its live activity.</T>
          </div>
        )}
      </div>
    </div>
  );
}

function AgentLiveInspector(props: {
  readonly environmentId: EnvironmentId;
  readonly detail: AntigravitySwarmDetail;
  readonly member: AntigravitySwarmMember;
  readonly live: boolean;
  readonly canControl: boolean;
  readonly busy: boolean;
  readonly onOpenChildThread?: (threadId: ThreadId) => void;
  readonly onRequestSwitchModel: () => void;
  readonly onRequestKillMember: () => void;
  readonly onDispatchControl: (action: AntigravitySwarmControlAction) => Promise<boolean>;
}) {
  const { member, detail } = props;
  const gt = useGT();
  const { copyToClipboard } = useCopyToClipboard();
  const [subTab, setSubTab] = useState<InspectorSubTab>("activity");
  const [stepFilter, setStepFilter] = useState<StepFilter>("all");
  const [follow, setFollow] = useState(true);
  const [directMessage, setDirectMessage] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const transcriptQueryFamily = props.live
    ? antigravitySwarmEnvironment.getAgentTranscript
    : antigravitySwarmEnvironment.getAgentTranscriptSnapshot;

  const transcriptQuery = useEnvironmentQuery<AntigravitySwarmAgentTranscript, unknown>(
    transcriptQueryFamily({
      environmentId: props.environmentId,
      input: {
        sessionId: detail.sessionId,
        memberConversationId: member.conversationId,
        maxSteps: 120,
      },
    }),
  );

  const steps = transcriptQuery.data?.steps ?? [];
  const filteredSteps = steps.filter((step) => stepMatchesFilter(step, stepFilter));
  const backgroundTasks = transcriptQuery.data?.backgroundTasks ?? [];
  const lastStepIndex = filteredSteps[filteredSteps.length - 1]?.index ?? -1;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls DOM viewport to newest transcript step while Follow is enabled
  useEffect(() => {
    if (!follow || subTab !== "activity" || lastStepIndex < 0) return;
    endRef.current?.scrollIntoView({ block: "end" });
  }, [follow, subTab, lastStepIndex]);

  const retired = isMemberRetired(member.status);
  const canKill = member.role !== "coordinator" && !retired;
  const canSwitchModel = detail.kind === "swarm" && !retired;

  const handleSendDirect = async () => {
    const trimmed = directMessage.trim();
    if (trimmed.length === 0 || props.busy) return;
    if (!props.canControl) {
      const cmd = member.role === "coordinator" ? trimmed : `@${member.name} ${trimmed}`;
      copyToClipboard(cmd);
      toastManager.add({
        type: "info",
        title: gt`Copied direct message for external session`,
      });
      return;
    }
    const ok = await props.onDispatchControl(
      member.role === "coordinator"
        ? { kind: "message_coordinator", message: trimmed }
        : {
            kind: "message_member",
            memberName: member.name,
            conversationId: member.conversationId,
            message: trimmed,
          },
    );
    if (ok) setDirectMessage("");
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Member header + controls */}
      <div className="flex flex-col gap-2 border-b border-border/70 bg-card/30 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BotIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <h3 className="truncate font-mono text-sm font-semibold text-foreground">
              {member.role === "subagent" ? member.name : `@${member.name}`}
            </h3>
            <Badge size="sm" variant={statusBadgeVariant(member.status)}>
              {statusLabel(member.status, gt)}
            </Badge>
            {member.workspaceMode && member.workspaceMode !== "inherit" ? (
              <Badge size="sm" variant="outline">
                <FolderGit2Icon className="size-3" />
                {member.workspaceMode}
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {member.linkedChildThreadId && props.onOpenChildThread ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => props.onOpenChildThread?.(member.linkedChildThreadId!)}
              >
                <ExternalLinkIcon />
                <T>Open thread</T>
              </Button>
            ) : null}
            {canSwitchModel ? (
              <SharedTooltipTrigger
                render={
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!props.canControl || props.busy}
                    onClick={props.onRequestSwitchModel}
                  />
                }
                label={
                  props.canControl
                    ? gt`Switch this worker to another model`
                    : gt`Controls are available for sessions started inside T3 Code`
                }
              >
                <CpuIcon />
                <T>Switch model</T>
              </SharedTooltipTrigger>
            ) : null}
            {canKill ? (
              <SharedTooltipTrigger
                render={
                  <Button
                    size="xs"
                    variant="destructive-outline"
                    disabled={!props.canControl || props.busy}
                    onClick={props.onRequestKillMember}
                  />
                }
                label={
                  props.canControl
                    ? gt`Remove this agent permanently`
                    : gt`Controls are available for sessions started inside T3 Code`
                }
              >
                <Trash2Icon />
                <T>Kill</T>
              </SharedTooltipTrigger>
            ) : null}
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Copy agent conversation ID`}
              onClick={() => {
                copyToClipboard(member.conversationId);
                toastManager.add({ type: "info", title: gt`Copied conversation ID` });
              }}
            >
              <CopyIcon />
            </Button>
          </div>
        </div>

        {member.taskDescription ? (
          <p className="text-xs text-muted-foreground">{member.taskDescription}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
          {member.model ? (
            <span className="inline-flex items-center gap-1">
              <CpuIcon aria-hidden className="size-3" />
              {formatCompactModelName(member.model)}
            </span>
          ) : null}
          {member.tokenUsage ? (
            <span className="font-mono">
              <T>
                In <Var>{formatCompactTokens(member.tokenUsage.inputTokens)}</Var> · Cache{" "}
                <Var>{formatCompactTokens(member.tokenUsage.cacheReadTokens)}</Var> · Out{" "}
                <Var>{formatCompactTokens(member.tokenUsage.outputTokens)}</Var>
              </T>
            </span>
          ) : null}
          {member.lastReadSeq !== null ? (
            <span className="font-mono">
              <T>
                Read #<Var>{member.lastReadSeq}</Var>
              </T>
            </span>
          ) : null}
        </div>
      </div>

      {/* Sub-tab & step filter strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5">
        <div className="flex items-center gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "activity"}
            onClick={() => setSubTab("activity")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              subTab === "activity"
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <ListTreeIcon className="size-3.5" />
            <T>
              Activity (<Var>{steps.length}</Var>)
            </T>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "tasks"}
            onClick={() => setSubTab("tasks")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              subTab === "tasks"
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <TerminalSquareIcon className="size-3.5" />
            <T>
              Tasks (<Var>{backgroundTasks.length}</Var>)
            </T>
          </button>
        </div>

        {subTab === "activity" ? (
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["all", gt`All`],
                ["tools", gt`Tools`],
                ["thinking", gt`Thinking`],
                ["messages", gt`Messages`],
                ["errors", gt`Errors`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStepFilter(value)}
                className={cn(
                  "cursor-pointer rounded-sm px-1.5 py-0.5 text-2xs transition-colors",
                  stepFilter === value
                    ? "bg-accent font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
            <Button
              size="micro"
              variant={follow ? "secondary" : "ghost"}
              onClick={() => setFollow((prev) => !prev)}
            >
              <ArrowDownToLineIcon />
              <T>Follow</T>
            </Button>
          </div>
        ) : null}
      </div>

      {/* Transcript or Background Tasks body */}
      <ScrollArea className="min-h-0 flex-1">
        {transcriptQuery.error !== null ? (
          <p className="p-4 text-xs text-destructive-foreground">{transcriptQuery.error}</p>
        ) : transcriptQuery.data === undefined ? (
          <div className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
            <Spinner className="size-3.5" />
            <T>Loading live activity…</T>
          </div>
        ) : subTab === "tasks" ? (
          backgroundTasks.length === 0 ? (
            <p className="p-6 text-center text-xs text-muted-foreground">
              <T>No background task logs recorded for this agent.</T>
            </p>
          ) : (
            <div className="flex flex-col gap-2.5 p-3">
              {backgroundTasks.map((task) => (
                <section
                  key={task.taskId}
                  className="rounded-lg border border-border/70 bg-card/50 p-2.5"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-foreground">{task.taskId}</span>
                    <span className="font-mono text-2xs text-muted-foreground">
                      {formatCompactTokens(task.sizeBytes)} B
                    </span>
                  </div>
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-2 font-mono text-2xs text-foreground/90">
                    {task.logTail.trim() || gt`(empty log)`}
                  </pre>
                </section>
              ))}
            </div>
          )
        ) : filteredSteps.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted-foreground">
            {steps.length === 0 ? (
              <T>No transcript steps recorded yet.</T>
            ) : (
              <T>No steps match this filter.</T>
            )}
          </p>
        ) : (
          <div className="flex flex-col gap-2 p-3">
            {transcriptQuery.data?.truncated ? (
              <p className="text-2xs text-muted-foreground">
                <T>Showing the most recent steps from this agent&apos;s transcript.</T>
              </p>
            ) : null}
            {filteredSteps.map((step) => (
              <TranscriptStepRow key={`${step.index}:${step.type}`} step={step} />
            ))}
            <div ref={endRef} />
          </div>
        )}
      </ScrollArea>

      {/* Direct Message Composer */}
      {!retired ? (
        <div className="border-t border-border/70 bg-background/80 p-2.5">
          <div className="flex items-center gap-1.5">
            <Input
              size="compact"
              placeholder={
                props.canControl
                  ? member.role === "coordinator"
                    ? gt`Message coordinator directly...`
                    : gt`Direct message @${{ name: member.name }}...`
                  : gt`Compose message for @${{ name: member.name }} (copies CLI command)...`
              }
              value={directMessage}
              onChange={(event) => setDirectMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleSendDirect();
                }
              }}
            />
            <Button
              size="icon-xs"
              variant={props.canControl ? "default" : "outline"}
              disabled={directMessage.trim().length === 0 || props.busy}
              aria-label={props.canControl ? gt`Send direct message` : gt`Copy direct message`}
              onClick={() => void handleSendDirect()}
            >
              {props.canControl ? <SendHorizontalIcon /> : <CopyIcon />}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TranscriptStepRow(props: { readonly step: AntigravitySwarmAgentStep }) {
  const { step } = props;
  const [expandedText, setExpandedText] = useState(false);
  const [expandedToolKey, setExpandedToolKey] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState(false);

  const isRunning = step.status === "RUNNING";
  const isError = step.status === "ERROR" || step.error !== null;
  const label = step.type.toLowerCase().replaceAll("_", " ");
  const hasLongText = (step.text?.length ?? 0) > 280;

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border px-2.5 py-2 text-xs",
        isError
          ? "border-destructive/40 bg-destructive/5"
          : isRunning
            ? "border-info/40 bg-info/5"
            : "border-border/60 bg-card/40",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-3xs text-muted-foreground">#{step.index}</span>
          <span className="font-medium capitalize text-foreground/85">{label}</span>
          {isRunning ? (
            <Badge size="sm" variant="info">
              <T>Running</T>
            </Badge>
          ) : isError ? (
            <Badge size="sm" variant="error">
              <AlertCircleIcon className="size-3" />
              <T>Error</T>
            </Badge>
          ) : null}
        </div>
        {step.outputTokens !== null ? (
          <span className="font-mono text-3xs text-muted-foreground">
            {formatCompactTokens(step.outputTokens)} tok
          </span>
        ) : null}
      </div>

      {step.thinking !== null ? (
        <div className="rounded-md bg-muted/35 px-2 py-1.5">
          <button
            type="button"
            onClick={() => setExpandedThinking((prev) => !prev)}
            className="flex w-full cursor-pointer items-center gap-1.5 text-left text-2xs font-medium text-muted-foreground hover:text-foreground"
          >
            <BrainIcon aria-hidden className="size-3 shrink-0" />
            <span className="truncate">
              {step.thinking.split("\n")[0]?.replaceAll("**", "").trim() ||
                step.thinking.slice(0, 80)}
            </span>
            <span className="ml-auto shrink-0">
              {expandedThinking ? (
                <ChevronDownIcon className="size-3" />
              ) : (
                <ChevronRightIcon className="size-3" />
              )}
            </span>
          </button>
          {expandedThinking ? (
            <p className="mt-1.5 whitespace-pre-wrap break-words text-2xs text-muted-foreground">
              {step.thinking}
            </p>
          ) : null}
        </div>
      ) : null}

      {step.toolCalls.length > 0 ? (
        <div className="flex flex-col gap-1">
          {step.toolCalls.map((call) => {
            const toolKey = `${step.index}:${call.name}:${call.summary ?? ""}:${call.input}`;
            const isOpen = expandedToolKey === toolKey;
            return (
              <div
                key={toolKey}
                className="rounded-md border border-border/60 bg-background/70 px-2 py-1"
              >
                <button
                  type="button"
                  onClick={() => setExpandedToolKey((prev) => (prev === toolKey ? null : toolKey))}
                  className="flex w-full cursor-pointer items-center gap-1.5 text-left"
                >
                  <WrenchIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
                  <span className="font-mono text-2xs font-medium text-foreground">
                    {call.name}
                  </span>
                  {call.summary ? (
                    <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground">
                      {call.summary}
                    </span>
                  ) : null}
                  {call.input ? (
                    isOpen ? (
                      <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRightIcon className="size-3 shrink-0 text-muted-foreground" />
                    )
                  ) : null}
                </button>
                {isOpen && call.input ? (
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/40 p-1.5 font-mono text-3xs text-muted-foreground">
                    {call.input}
                  </pre>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {step.text !== null ? (
        <div>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-2xs text-foreground/85">
            {expandedText || !hasLongText ? step.text : `${step.text.slice(0, 280)}…`}
          </pre>
          {hasLongText ? (
            <button
              type="button"
              onClick={() => setExpandedText((prev) => !prev)}
              className="mt-1 cursor-pointer text-2xs font-medium text-muted-foreground hover:text-foreground"
            >
              {expandedText ? <T>Show less</T> : <T>Show full output</T>}
            </button>
          ) : null}
        </div>
      ) : null}

      {step.error !== null ? (
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-destructive/10 p-1.5 font-mono text-2xs text-destructive-foreground">
          {step.error}
        </pre>
      ) : null}
    </div>
  );
}
