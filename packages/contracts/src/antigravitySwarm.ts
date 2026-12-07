import * as Schema from "effect/Schema";

import { ProjectId, ThreadId } from "./baseSchemas.ts";

export const AntigravitySwarmSessionKind = Schema.Literals(["swarm", "subagents"]);
export type AntigravitySwarmSessionKind = typeof AntigravitySwarmSessionKind.Type;

export const AntigravitySwarmSource = Schema.Literals(["t3-profile", "cli-home"]);
export type AntigravitySwarmSource = typeof AntigravitySwarmSource.Type;

export const AntigravitySwarmMemberRole = Schema.Literals(["coordinator", "worker", "subagent"]);
export type AntigravitySwarmMemberRole = typeof AntigravitySwarmMemberRole.Type;

export const AntigravitySwarmMemberStatus = Schema.Literals([
  "working",
  "waiting",
  "stopped",
  "killed",
]);
export type AntigravitySwarmMemberStatus = typeof AntigravitySwarmMemberStatus.Type;

export const AntigravitySwarmWorkspaceMode = Schema.Literals(["inherit", "share", "branch"]);
export type AntigravitySwarmWorkspaceMode = typeof AntigravitySwarmWorkspaceMode.Type;

export const AntigravitySwarmMemberActivity = Schema.Struct({
  summary: Schema.NullOr(Schema.String),
  toolName: Schema.NullOr(Schema.String),
  toolSummary: Schema.NullOr(Schema.String),
  stepStatus: Schema.NullOr(Schema.String),
  runningTaskCount: Schema.Int,
});
export type AntigravitySwarmMemberActivity = typeof AntigravitySwarmMemberActivity.Type;

export const AntigravitySwarmTokenUsage = Schema.Struct({
  inputTokens: Schema.Int,
  cacheReadTokens: Schema.Int,
  outputTokens: Schema.Int,
});
export type AntigravitySwarmTokenUsage = typeof AntigravitySwarmTokenUsage.Type;

export const AntigravitySwarmMemberPreview = Schema.Struct({
  name: Schema.String,
  conversationId: Schema.String,
  role: AntigravitySwarmMemberRole,
  status: AntigravitySwarmMemberStatus,
  currentActivity: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
});
export type AntigravitySwarmMemberPreview = typeof AntigravitySwarmMemberPreview.Type;

export const AntigravitySwarmMember = Schema.Struct({
  name: Schema.String,
  conversationId: Schema.String,
  role: AntigravitySwarmMemberRole,
  typeName: Schema.NullOr(Schema.String),
  status: AntigravitySwarmMemberStatus,
  model: Schema.NullOr(Schema.String),
  desiredModel: Schema.NullOr(Schema.String),
  workspaceMode: Schema.NullOr(Schema.String),
  workspacePaths: Schema.Array(Schema.String),
  taskDescription: Schema.NullOr(Schema.String),
  threadGroupId: Schema.NullOr(Schema.String),
  lastReadSeq: Schema.NullOr(Schema.Int),
  waitSince: Schema.NullOr(Schema.Int),
  lastPostSeq: Schema.NullOr(Schema.Int),
  lastActivityAt: Schema.NullOr(Schema.String),
  currentActivity: Schema.NullOr(AntigravitySwarmMemberActivity),
  tokenUsage: Schema.NullOr(AntigravitySwarmTokenUsage),
  linkedChildThreadId: Schema.NullOr(ThreadId),
});
export type AntigravitySwarmMember = typeof AntigravitySwarmMember.Type;

export const AntigravitySwarmScreenshot = Schema.Struct({
  path: Schema.String,
  caption: Schema.String,
});
export type AntigravitySwarmScreenshot = typeof AntigravitySwarmScreenshot.Type;

export const AntigravitySwarmBoardPost = Schema.Struct({
  seq: Schema.Int,
  agent: Schema.String,
  text: Schema.String,
  time: Schema.String,
  kind: Schema.NullOr(Schema.String),
  mentions: Schema.Array(Schema.String),
  screenshots: Schema.Array(AntigravitySwarmScreenshot),
});
export type AntigravitySwarmBoardPost = typeof AntigravitySwarmBoardPost.Type;

export const AntigravitySwarmPlanThread = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  goal: Schema.String,
  tasks: Schema.Array(Schema.String),
});
export type AntigravitySwarmPlanThread = typeof AntigravitySwarmPlanThread.Type;

export const AntigravitySwarmPlan = Schema.Struct({
  goalTitle: Schema.NullOr(Schema.String),
  goalLine: Schema.NullOr(Schema.String),
  threads: Schema.Array(AntigravitySwarmPlanThread),
});
export type AntigravitySwarmPlan = typeof AntigravitySwarmPlan.Type;

export const AntigravitySwarmLatestPost = Schema.Struct({
  seq: Schema.Int,
  agent: Schema.String,
  preview: Schema.String,
  time: Schema.String,
});
export type AntigravitySwarmLatestPost = typeof AntigravitySwarmLatestPost.Type;

export const AntigravitySwarmModelOption = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
});
export type AntigravitySwarmModelOption = typeof AntigravitySwarmModelOption.Type;

export const AntigravitySwarmSummary = Schema.Struct({
  sessionId: Schema.String,
  source: AntigravitySwarmSource,
  kind: AntigravitySwarmSessionKind,
  title: Schema.String,
  goalLine: Schema.NullOr(Schema.String),
  createdAt: Schema.NullOr(Schema.String),
  updatedAt: Schema.NullOr(Schema.String),
  activeCount: Schema.Int,
  waitingCount: Schema.Int,
  retiredCount: Schema.Int,
  totalMembers: Schema.Int,
  boardPostCount: Schema.Int,
  latestBoardPost: Schema.NullOr(AntigravitySwarmLatestPost),
  linkedThreadId: Schema.NullOr(ThreadId),
  linkedProjectId: Schema.NullOr(ProjectId),
  canControl: Schema.Boolean,
  membersPreview: Schema.Array(AntigravitySwarmMemberPreview),
});
export type AntigravitySwarmSummary = typeof AntigravitySwarmSummary.Type;

export const AntigravitySwarmDetail = Schema.Struct({
  sessionId: Schema.String,
  source: AntigravitySwarmSource,
  kind: AntigravitySwarmSessionKind,
  title: Schema.String,
  goalLine: Schema.NullOr(Schema.String),
  createdAt: Schema.NullOr(Schema.String),
  updatedAt: Schema.NullOr(Schema.String),
  activeCount: Schema.Int,
  waitingCount: Schema.Int,
  retiredCount: Schema.Int,
  totalMembers: Schema.Int,
  boardPostCount: Schema.Int,
  latestBoardPost: Schema.NullOr(AntigravitySwarmLatestPost),
  linkedThreadId: Schema.NullOr(ThreadId),
  linkedProjectId: Schema.NullOr(ProjectId),
  canControl: Schema.Boolean,
  members: Schema.Array(AntigravitySwarmMember),
  board: Schema.Array(AntigravitySwarmBoardPost),
  plan: Schema.NullOr(AntigravitySwarmPlan),
  availableModels: Schema.Array(AntigravitySwarmModelOption),
});
export type AntigravitySwarmDetail = typeof AntigravitySwarmDetail.Type;

export const AntigravitySwarmToolCall = Schema.Struct({
  name: Schema.String,
  summary: Schema.NullOr(Schema.String),
  input: Schema.String,
});
export type AntigravitySwarmToolCall = typeof AntigravitySwarmToolCall.Type;

export const AntigravitySwarmAgentStep = Schema.Struct({
  index: Schema.Int,
  source: Schema.String,
  type: Schema.String,
  status: Schema.NullOr(Schema.String),
  createdAt: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  thinking: Schema.NullOr(Schema.String),
  text: Schema.NullOr(Schema.String),
  error: Schema.NullOr(Schema.String),
  inputTokens: Schema.NullOr(Schema.Int),
  cacheReadTokens: Schema.NullOr(Schema.Int),
  outputTokens: Schema.NullOr(Schema.Int),
  toolCalls: Schema.Array(AntigravitySwarmToolCall),
});
export type AntigravitySwarmAgentStep = typeof AntigravitySwarmAgentStep.Type;

export const AntigravitySwarmBackgroundTask = Schema.Struct({
  taskId: Schema.String,
  logTail: Schema.String,
  updatedAt: Schema.NullOr(Schema.String),
  sizeBytes: Schema.Int,
});
export type AntigravitySwarmBackgroundTask = typeof AntigravitySwarmBackgroundTask.Type;

export const AntigravitySwarmListInput = Schema.Struct({});
export type AntigravitySwarmListInput = typeof AntigravitySwarmListInput.Type;

export const AntigravitySwarmListResult = Schema.Struct({
  swarms: Schema.Array(AntigravitySwarmSummary),
});
export type AntigravitySwarmListResult = typeof AntigravitySwarmListResult.Type;

export const AntigravitySwarmGetInput = Schema.Struct({
  sessionId: Schema.optionalKey(Schema.String),
  threadId: Schema.optionalKey(ThreadId),
});
export type AntigravitySwarmGetInput = typeof AntigravitySwarmGetInput.Type;

export const AntigravitySwarmGetResult = Schema.Struct({
  swarm: Schema.NullOr(AntigravitySwarmDetail),
});
export type AntigravitySwarmGetResult = typeof AntigravitySwarmGetResult.Type;

export const AntigravitySwarmGetAgentTranscriptInput = Schema.Struct({
  sessionId: Schema.String,
  memberConversationId: Schema.String,
  maxSteps: Schema.optionalKey(Schema.Int),
});
export type AntigravitySwarmGetAgentTranscriptInput =
  typeof AntigravitySwarmGetAgentTranscriptInput.Type;

export const AntigravitySwarmAgentTranscript = Schema.Struct({
  sessionId: Schema.String,
  memberConversationId: Schema.String,
  truncated: Schema.Boolean,
  totalSteps: Schema.Int,
  steps: Schema.Array(AntigravitySwarmAgentStep),
  backgroundTasks: Schema.Array(AntigravitySwarmBackgroundTask),
});
export type AntigravitySwarmAgentTranscript = typeof AntigravitySwarmAgentTranscript.Type;

export const AntigravitySwarmControlAction = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("message_member"),
    memberName: Schema.String,
    conversationId: Schema.optionalKey(Schema.String),
    message: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("post_board"),
    message: Schema.String,
    target: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("message_coordinator"),
    message: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("kill_member"),
    memberName: Schema.String,
    conversationId: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("switch_model"),
    memberName: Schema.String,
    model: Schema.String,
    reason: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("add_worker"),
    name: Schema.String,
    brief: Schema.String,
    model: Schema.optionalKey(Schema.String),
    workspace: Schema.optionalKey(AntigravitySwarmWorkspaceMode),
    count: Schema.optionalKey(Schema.Int),
  }),
  Schema.Struct({
    kind: Schema.Literal("rename_swarm"),
    title: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("request_status"),
  }),
]);
export type AntigravitySwarmControlAction = typeof AntigravitySwarmControlAction.Type;

export const AntigravitySwarmControlInput = Schema.Struct({
  sessionId: Schema.String,
  threadId: Schema.optionalKey(ThreadId),
  action: AntigravitySwarmControlAction,
});
export type AntigravitySwarmControlInput = typeof AntigravitySwarmControlInput.Type;

export const AntigravitySwarmControlResult = Schema.Struct({
  dispatched: Schema.Boolean,
  threadId: Schema.NullOr(ThreadId),
  message: Schema.String,
});
export type AntigravitySwarmControlResult = typeof AntigravitySwarmControlResult.Type;

export class AntigravitySwarmError extends Schema.TaggedError<AntigravitySwarmError>()(
  "AntigravitySwarmError",
  {
    detail: Schema.String,
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  override get message(): string {
    return this.detail;
  }
}
