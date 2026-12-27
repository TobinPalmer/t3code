// @effect-diagnostics nodeBuiltinImport:off -- Read-only symlink-safe inspection of Antigravity brain files.
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import {
  AntigravitySwarmError,
  CommandId,
  MessageId,
  ProviderDriverKind,
  type AntigravitySwarmAgentStep,
  type AntigravitySwarmAgentTranscript,
  type AntigravitySwarmBackgroundTask,
  type AntigravitySwarmBoardPost,
  type AntigravitySwarmControlAction,
  type AntigravitySwarmControlInput,
  type AntigravitySwarmControlResult,
  type AntigravitySwarmDetail,
  type AntigravitySwarmGetAgentTranscriptInput,
  type AntigravitySwarmGetInput,
  type AntigravitySwarmGetResult,
  type AntigravitySwarmListResult,
  type AntigravitySwarmMember,
  type AntigravitySwarmMemberActivity,
  type AntigravitySwarmMemberRole,
  type AntigravitySwarmMemberStatus,
  type AntigravitySwarmModelOption,
  type AntigravitySwarmPlan,
  type AntigravitySwarmScreenshot,
  type AntigravitySwarmSessionKind,
  type AntigravitySwarmSource,
  type AntigravitySwarmSummary,
  type AntigravitySwarmTokenUsage,
  type AntigravitySwarmToolCall,
  type ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as ServerConfig from "../config.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "./ProviderRegistry.ts";

const NATIVE_ID = /^[A-Za-z0-9-]{1,64}$/;
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_BOARD_BYTES = 2 * 1024 * 1024;
const SUMMARY_TRANSCRIPT_TAIL_BYTES = 64 * 1024;
const DETAIL_TRANSCRIPT_TAIL_BYTES = 512 * 1024;
const TASK_LOG_TAIL_BYTES = 24 * 1024;
const MAX_SWARM_SESSIONS = 40;
const MAX_BOARD_POSTS = 400;
const MAX_SUBAGENT_FILES = 128;
const MAX_MESSAGE_FILES = 128;
const MAX_TASK_LOGS = 12;
const MAX_STEP_TEXT_CHARS = 6_000;
const MAX_TOOL_INPUT_CHARS = 1_200;
const MAX_POST_PREVIEW_CHARS = 180;
const MAX_PREVIEW_MEMBERS = 24;
const MAX_THREAD_SCAN = 80;

const ANTIGRAVITY_DRIVER = ProviderDriverKind.make("antigravity");

const SwarmMetaSchema = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.optional(Schema.Number),
    backend: Schema.optional(Schema.String),
    swarm_id: Schema.optional(Schema.String),
    created_at: Schema.optional(Schema.String),
  }),
);
const decodeSwarmMeta = Schema.decodeUnknownOption(SwarmMetaSchema);

const SwarmMemberEntrySchema = Schema.Struct({
  conversation_id: Schema.optional(Schema.String),
  role: Schema.optional(Schema.String),
  desired_state: Schema.optional(Schema.String),
  desired_model: Schema.optional(Schema.String),
  applied_model: Schema.optional(Schema.String),
  workspace_mode: Schema.optional(Schema.String),
  phase: Schema.optional(Schema.String),
  wake_mode: Schema.optional(Schema.String),
  wait_since: Schema.optional(Schema.Number),
  last_read_seq: Schema.optional(Schema.Number),
  last_nudged_seq: Schema.optional(Schema.Number),
  killed: Schema.optional(Schema.Boolean),
  model: Schema.optional(Schema.String),
});

const SwarmMembersFileSchema = Schema.fromJsonString(
  Schema.Struct({
    title: Schema.optional(Schema.String),
    members: Schema.optional(Schema.Record(Schema.String, SwarmMemberEntrySchema)),
  }),
);
const decodeSwarmMembers = Schema.decodeUnknownOption(SwarmMembersFileSchema);

const SwarmPlanFileSchema = Schema.fromJsonString(
  Schema.Struct({
    goal: Schema.optional(
      Schema.Struct({
        title: Schema.optional(Schema.String),
        line: Schema.optional(Schema.String),
      }),
    ),
    tasks: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    threads: Schema.optional(
      Schema.Array(
        Schema.Struct({
          id: Schema.String,
          title: Schema.String,
          goal: Schema.optional(Schema.String),
          tasks: Schema.optional(Schema.Array(Schema.String)),
        }),
      ),
    ),
  }),
);
const decodeSwarmPlan = Schema.decodeUnknownOption(SwarmPlanFileSchema);

const SwarmBoardLineSchema = Schema.fromJsonString(
  Schema.Struct({
    seq: Schema.Number,
    agent: Schema.String,
    text: Schema.String,
    time: Schema.optional(Schema.String),
    kind: Schema.optional(Schema.String),
  }),
);
const decodeSwarmBoardLine = Schema.decodeUnknownOption(SwarmBoardLineSchema);

const SubagentFileSchema = Schema.fromJsonString(
  Schema.Struct({
    conversationId: Schema.optional(Schema.String),
    subagentDescriptor: Schema.optional(
      Schema.Struct({
        typeName: Schema.optional(Schema.String),
        role: Schema.optional(Schema.String),
      }),
    ),
    state: Schema.optional(Schema.String),
    spawnStepIndex: Schema.optional(Schema.Number),
    workspaceUris: Schema.optional(Schema.Array(Schema.String)),
  }),
);
const decodeSubagentFile = Schema.decodeUnknownOption(SubagentFileSchema);

const TranscriptToolCallSchema = Schema.Struct({
  name: Schema.String,
  args: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

const TranscriptLineSchema = Schema.fromJsonString(
  Schema.Struct({
    step_index: Schema.optional(Schema.Number),
    source: Schema.optional(Schema.String),
    type: Schema.optional(Schema.String),
    status: Schema.optional(Schema.String),
    created_at: Schema.optional(Schema.String),
    model: Schema.optional(Schema.String),
    thinking: Schema.optional(Schema.String),
    content: Schema.optional(Schema.String),
    error: Schema.optional(Schema.Unknown),
    input_tokens: Schema.optional(Schema.Number),
    cache_read_tokens: Schema.optional(Schema.Number),
    output_tokens: Schema.optional(Schema.Number),
    tool_calls: Schema.optional(Schema.Array(TranscriptToolCallSchema)),
  }),
);
const decodeTranscriptLine = Schema.decodeUnknownOption(TranscriptLineSchema);

const InboxMessageSchema = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.optional(Schema.String),
    sender: Schema.optional(Schema.String),
    recipient: Schema.optional(Schema.String),
    priority: Schema.optional(Schema.String),
    timestamp: Schema.optional(Schema.String),
    hideFromUser: Schema.optional(Schema.Boolean),
    content: Schema.optional(Schema.String),
  }),
);
const decodeInboxMessage = Schema.decodeUnknownOption(InboxMessageSchema);

const ReadReceiptsSchema = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Boolean));
const decodeReadReceipts = Schema.decodeUnknownOption(ReadReceiptsSchema);

interface BrainRoot {
  readonly path: string;
  readonly source: AntigravitySwarmSource;
}

interface ThreadLinkInfo {
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly childThreadsByConversationId: ReadonlyMap<string, ThreadId>;
}

interface ParsedSubagentRecord {
  readonly conversationId: string;
  readonly typeName: string | null;
  readonly role: string | null;
  readonly state: string | null;
  readonly workspacePaths: ReadonlyArray<string>;
}

interface TranscriptTailSummary {
  readonly steps: ReadonlyArray<AntigravitySwarmAgentStep>;
  readonly truncated: boolean;
  readonly lastModel: string | null;
  readonly lastActivityAt: string | null;
  readonly currentActivity: AntigravitySwarmMemberActivity | null;
  readonly tokenUsage: AntigravitySwarmTokenUsage | null;
  readonly isActivelyRunning: boolean;
}

async function safeSubpath(
  root: string,
  segments: ReadonlyArray<string>,
  kind: "file" | "directory",
): Promise<{ readonly path: string; readonly info: NodeFS.Stats } | undefined> {
  const canonicalRoot = await NodeFSP.realpath(root).catch(() => undefined);
  if (canonicalRoot === undefined) return undefined;
  let current = canonicalRoot;
  let info: NodeFS.Stats | undefined;
  for (const [index, segment] of segments.entries()) {
    if (segment === "." || segment === ".." || segment.includes("/") || segment.includes("\\")) {
      return undefined;
    }
    current = NodePath.join(current, segment);
    info = await NodeFSP.lstat(current).catch(() => undefined);
    const expectFile = kind === "file" && index === segments.length - 1;
    if (
      info === undefined ||
      info.isSymbolicLink() ||
      (expectFile ? !info.isFile() : !info.isDirectory())
    ) {
      return undefined;
    }
  }
  if (info === undefined) return undefined;
  const resolved = await NodeFSP.realpath(current).catch(() => undefined);
  if (resolved !== current) return undefined;
  return { path: current, info };
}

async function readBoundedFile(
  root: string,
  segments: ReadonlyArray<string>,
  maxBytes: number,
): Promise<{ readonly text: string; readonly mtimeIso: string } | undefined> {
  const entry = await safeSubpath(root, segments, "file");
  if (entry === undefined || entry.info.size > maxBytes) return undefined;
  const handle = await NodeFSP.open(
    entry.path,
    NodeFS.constants.O_RDONLY | (NodeFS.constants.O_NOFOLLOW ?? 0),
  ).catch(() => undefined);
  if (handle === undefined) return undefined;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxBytes) return undefined;
    const buffer = Buffer.alloc(stat.size);
    const { bytesRead } = await handle.read(buffer, 0, stat.size, 0);
    return {
      text: buffer.toString("utf8", 0, bytesRead),
      mtimeIso: stat.mtime.toISOString(),
    };
  } catch {
    return undefined;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

async function readFileTail(
  root: string,
  segments: ReadonlyArray<string>,
  maxBytes: number,
): Promise<
  | {
      readonly text: string;
      readonly truncated: boolean;
      readonly sizeBytes: number;
      readonly mtimeIso: string;
    }
  | undefined
> {
  const entry = await safeSubpath(root, segments, "file");
  if (entry === undefined) return undefined;
  const handle = await NodeFSP.open(
    entry.path,
    NodeFS.constants.O_RDONLY | (NodeFS.constants.O_NOFOLLOW ?? 0),
  ).catch(() => undefined);
  if (handle === undefined) return undefined;
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return undefined;
    const start = Math.max(0, stat.size - maxBytes);
    const length = stat.size - start;
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, start);
    return {
      text: buffer.toString("utf8", 0, bytesRead),
      truncated: start > 0,
      sizeBytes: stat.size,
      mtimeIso: stat.mtime.toISOString(),
    };
  } catch {
    return undefined;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

function stripQuotedString(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === "string") return parsed;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function summarizeToolCall(
  name: string,
  args: Readonly<Record<string, unknown>> | undefined,
): AntigravitySwarmToolCall {
  let summary: string | null = null;
  if (args !== undefined) {
    const toolSummary = stripQuotedString(args.toolSummary);
    const pathArg =
      stripQuotedString(args.Path) ||
      stripQuotedString(args.path) ||
      stripQuotedString(args.AbsolutePath);
    const commandArg = stripQuotedString(args.CommandLine);
    const queryArg = stripQuotedString(args.query) || stripQuotedString(args.Query);
    const actionArg = stripQuotedString(args.action);
    const targetName = stripQuotedString(args.name);
    if (toolSummary.length > 0) {
      summary = toolSummary;
    } else if (pathArg.length > 0) {
      summary = NodePath.basename(pathArg);
    } else if (commandArg.length > 0) {
      summary = commandArg.slice(0, 96);
    } else if (queryArg.length > 0) {
      summary = queryArg.slice(0, 96);
    } else if (name === "swarm" && actionArg.length > 0) {
      summary = targetName.length > 0 ? `${actionArg} ${targetName}` : actionArg;
    }
  }
  let rawInput = "";
  if (args !== undefined) {
    try {
      rawInput = JSON.stringify(args);
    } catch {
      rawInput = "";
    }
  }
  if (rawInput.length > MAX_TOOL_INPUT_CHARS) {
    rawInput = `${rawInput.slice(0, MAX_TOOL_INPUT_CHARS)}…`;
  }
  return { name, summary, input: rawInput };
}

function extractThinkingHeading(thinking: string | undefined): string | null {
  if (thinking === undefined) return null;
  const trimmed = thinking.trim();
  if (trimmed.length === 0) return null;
  const boldMatch = /\*\*([^*\n]{2,120})\*\*/.exec(trimmed);
  if (boldMatch?.[1] !== undefined) return boldMatch[1].trim();
  const firstLine = trimmed.split("\n")[0]?.trim() ?? "";
  return firstLine.length > 0 ? firstLine.slice(0, 120) : null;
}

function formatErrorValue(error: unknown): string | null {
  if (error === undefined || error === null) return null;
  if (typeof error === "string") return error.slice(0, MAX_STEP_TEXT_CHARS);
  try {
    return JSON.stringify(error).slice(0, MAX_STEP_TEXT_CHARS);
  } catch {
    return String(error).slice(0, MAX_STEP_TEXT_CHARS);
  }
}

export function extractBoardMentions(text: string): ReadonlyArray<string> {
  const matches = new Set<string>();
  const regex = /(?:^|[\s([{"'])@([a-zA-Z0-9][a-zA-Z0-9_-]{0,31})/g;
  for (const match of text.matchAll(regex)) {
    const token = match[1];
    if (token !== undefined) matches.add(token);
  }
  return [...matches];
}

export function extractBoardScreenshots(text: string): ReadonlyArray<AntigravitySwarmScreenshot> {
  const screenshots: Array<AntigravitySwarmScreenshot> = [];
  for (const line of text.split("\n")) {
    const match = /^\s*Screenshot:\s*([^|\n]+?)(?:\s*\|\s*(.+))?$/.exec(line);
    if (match?.[1] === undefined) continue;
    const rawPath = match[1].trim();
    if (rawPath.length === 0) continue;
    screenshots.push({
      path: rawPath,
      caption: match[2]?.trim() ?? "",
    });
  }
  return screenshots;
}

function parseWorkspacePath(uri: string): string {
  const trimmed = uri.trim();
  if (trimmed.startsWith("file://")) {
    try {
      return NodeURL.fileURLToPath(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function inferWorkspaceMode(paths: ReadonlyArray<string>): string {
  return paths.some((p) => p.includes("/worktrees/") || p.includes("\\worktrees\\"))
    ? "branch"
    : "inherit";
}

function parseTranscriptSteps(
  rawText: string,
  truncated: boolean,
  maxSteps: number,
): TranscriptTailSummary {
  const rawLines = rawText.split("\n");
  const startLine = truncated ? 1 : 0;
  const parsed: Array<AntigravitySwarmAgentStep> = [];
  let lastModel: string | null = null;
  let lastActivityAt: string | null = null;
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let hasTokenUsage = false;

  for (let i = startLine; i < rawLines.length; i += 1) {
    const line = rawLines[i]?.trim();
    if (!line) continue;
    const decoded = Option.getOrUndefined(decodeTranscriptLine(line));
    if (decoded === undefined) continue;
    const index =
      decoded.step_index !== undefined && Number.isFinite(decoded.step_index)
        ? Math.trunc(decoded.step_index)
        : parsed.length;
    const model = decoded.model?.trim() || null;
    if (model !== null) lastModel = model;
    const createdAt = decoded.created_at?.trim() || null;
    if (createdAt !== null) lastActivityAt = createdAt;
    if (
      decoded.input_tokens !== undefined ||
      decoded.cache_read_tokens !== undefined ||
      decoded.output_tokens !== undefined
    ) {
      hasTokenUsage = true;
      inputTokens += Math.trunc(decoded.input_tokens ?? 0);
      cacheReadTokens += Math.trunc(decoded.cache_read_tokens ?? 0);
      outputTokens += Math.trunc(decoded.output_tokens ?? 0);
    }
    const rawContent = decoded.content?.trim() ?? "";
    const text =
      rawContent.length > 0
        ? rawContent.length > MAX_STEP_TEXT_CHARS
          ? `${rawContent.slice(0, MAX_STEP_TEXT_CHARS)}…`
          : rawContent
        : null;
    const rawThinking = decoded.thinking?.trim() ?? "";
    const thinking =
      rawThinking.length > 0
        ? rawThinking.length > MAX_STEP_TEXT_CHARS
          ? `${rawThinking.slice(0, MAX_STEP_TEXT_CHARS)}…`
          : rawThinking
        : null;
    const toolCalls = (decoded.tool_calls ?? []).map((call) =>
      summarizeToolCall(call.name, call.args),
    );
    parsed.push({
      index,
      source: decoded.source ?? "MODEL",
      type: decoded.type ?? "GENERIC",
      status: decoded.status ?? null,
      createdAt,
      model,
      thinking,
      text,
      error: formatErrorValue(decoded.error),
      inputTokens: decoded.input_tokens !== undefined ? Math.trunc(decoded.input_tokens) : null,
      cacheReadTokens:
        decoded.cache_read_tokens !== undefined ? Math.trunc(decoded.cache_read_tokens) : null,
      outputTokens: decoded.output_tokens !== undefined ? Math.trunc(decoded.output_tokens) : null,
      toolCalls,
    });
  }

  let latestToolName: string | null = null;
  let latestToolSummary: string | null = null;
  let latestHeading: string | null = null;
  let latestStatus: string | null = null;
  let isActivelyRunning = false;

  const lastStep = parsed[parsed.length - 1];
  if (lastStep !== undefined) {
    latestStatus = lastStep.status;
    if (lastStep.status === "RUNNING") {
      isActivelyRunning = true;
    }
  }

  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    const step = parsed[i]!;
    if (latestToolName === null && step.toolCalls.length > 0) {
      const lastCall = step.toolCalls[step.toolCalls.length - 1]!;
      latestToolName = lastCall.name;
      latestToolSummary = lastCall.summary;
    }
    if (latestHeading === null && step.thinking !== null) {
      latestHeading = extractThinkingHeading(step.thinking);
    }
    if (latestToolName !== null && latestHeading !== null) break;
  }

  const activitySummary =
    latestToolName !== null
      ? latestToolSummary !== null
        ? `${latestToolName}: ${latestToolSummary}`
        : latestToolName
      : latestHeading;

  const sliced = parsed.length > maxSteps ? parsed.slice(parsed.length - maxSteps) : parsed;
  const currentActivity: AntigravitySwarmMemberActivity | null =
    activitySummary !== null || latestStatus !== null
      ? {
          summary: activitySummary,
          toolName: latestToolName,
          toolSummary: latestToolSummary,
          stepStatus: latestStatus,
          runningTaskCount: 0,
        }
      : null;

  return {
    steps: sliced,
    truncated: truncated || parsed.length > maxSteps,
    lastModel,
    lastActivityAt,
    currentActivity,
    tokenUsage: hasTokenUsage ? { inputTokens, cacheReadTokens, outputTokens } : null,
    isActivelyRunning,
  };
}

async function hasUnreadHighPriorityMessage(
  brainRoot: string,
  conversationId: string,
): Promise<boolean> {
  const dirSegments = [conversationId, ".system_generated", "messages"];
  const dir = await safeSubpath(brainRoot, dirSegments, "directory");
  if (dir === undefined) return false;
  const entries = await NodeFSP.readdir(dir.path).catch(() => undefined);
  if (entries === undefined) return false;
  const files = entries.filter((name) => name.endsWith(".json") && name !== "read.json");
  if (files.length === 0 || files.length > MAX_MESSAGE_FILES) return false;
  let readReceipts: Readonly<Record<string, boolean>> = {};
  if (entries.includes("read.json")) {
    const receiptFile = await readBoundedFile(
      brainRoot,
      [...dirSegments, "read.json"],
      MAX_JSON_BYTES,
    );
    if (receiptFile !== undefined) {
      readReceipts = Option.getOrUndefined(decodeReadReceipts(receiptFile.text)) ?? {};
    }
  }
  for (const name of files) {
    const fileId = name.slice(0, -5);
    if (readReceipts[fileId] === true) continue;
    const raw = await readBoundedFile(brainRoot, [...dirSegments, name], MAX_JSON_BYTES);
    if (raw === undefined) continue;
    const decoded = Option.getOrUndefined(decodeInboxMessage(raw.text));
    if (decoded === undefined) continue;
    if (decoded.id !== undefined && readReceipts[decoded.id] === true) continue;
    if (decoded.priority === "MESSAGE_PRIORITY_HIGH") return true;
  }
  return false;
}

async function readBackgroundTasks(
  brainRoot: string,
  conversationId: string,
  includeTail: boolean,
): Promise<ReadonlyArray<AntigravitySwarmBackgroundTask>> {
  const dirSegments = [conversationId, ".system_generated", "tasks"];
  const dir = await safeSubpath(brainRoot, dirSegments, "directory");
  if (dir === undefined) return [];
  const entries = await NodeFSP.readdir(dir.path).catch(() => undefined);
  if (entries === undefined) return [];
  const logFiles = entries.filter((name) => name.endsWith(".log"));
  const withStats: Array<{
    readonly name: string;
    readonly mtimeMs: number;
    readonly mtimeIso: string;
    readonly sizeBytes: number;
  }> = [];
  for (const name of logFiles) {
    const file = await safeSubpath(brainRoot, [...dirSegments, name], "file");
    if (file === undefined) continue;
    withStats.push({
      name,
      mtimeMs: file.info.mtimeMs,
      mtimeIso: file.info.mtime.toISOString(),
      sizeBytes: file.info.size,
    });
  }
  withStats.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const top = withStats.slice(0, MAX_TASK_LOGS);
  if (!includeTail) {
    return top.map((item) => ({
      taskId: item.name.slice(0, -4),
      logTail: "",
      updatedAt: item.mtimeIso,
      sizeBytes: item.sizeBytes,
    }));
  }
  const results: Array<AntigravitySwarmBackgroundTask> = [];
  for (const item of top) {
    const tail = await readFileTail(brainRoot, [...dirSegments, item.name], TASK_LOG_TAIL_BYTES);
    results.push({
      taskId: item.name.slice(0, -4),
      logTail: tail?.text ?? "",
      updatedAt: item.mtimeIso,
      sizeBytes: item.sizeBytes,
    });
  }
  return results;
}

async function readSubagentRecords(
  brainRoot: string,
  sessionId: string,
): Promise<ReadonlyArray<ParsedSubagentRecord>> {
  const dirSegments = [sessionId, ".system_generated", "subagents"];
  const dir = await safeSubpath(brainRoot, dirSegments, "directory");
  if (dir === undefined) return [];
  const entries = await NodeFSP.readdir(dir.path).catch(() => undefined);
  if (entries === undefined) return [];
  const jsonFiles = entries.filter((name) => name.endsWith(".json")).slice(0, MAX_SUBAGENT_FILES);
  const records: Array<ParsedSubagentRecord> = [];
  for (const name of jsonFiles) {
    const fallbackId = name.slice(0, -5);
    if (!NATIVE_ID.test(fallbackId)) continue;
    const raw = await readBoundedFile(brainRoot, [...dirSegments, name], MAX_JSON_BYTES);
    if (raw === undefined) continue;
    const decoded = Option.getOrUndefined(decodeSubagentFile(raw.text));
    if (decoded === undefined) continue;
    const conversationId = decoded.conversationId ?? fallbackId;
    if (!NATIVE_ID.test(conversationId)) continue;
    records.push({
      conversationId,
      typeName: decoded.subagentDescriptor?.typeName?.trim() || null,
      role: decoded.subagentDescriptor?.role?.trim() || null,
      state: decoded.state?.trim() || null,
      workspacePaths: (decoded.workspaceUris ?? []).map(parseWorkspacePath),
    });
  }
  return records;
}

async function readBoardPosts(
  brainRoot: string,
  sessionId: string,
): Promise<{
  readonly posts: ReadonlyArray<AntigravitySwarmBoardPost>;
  readonly mtimeIso: string | null;
}> {
  const file = await readBoundedFile(
    brainRoot,
    [sessionId, ".system_generated", "swarm", "board.jsonl"],
    MAX_BOARD_BYTES,
  );
  if (file === undefined) return { posts: [], mtimeIso: null };
  const posts: Array<AntigravitySwarmBoardPost> = [];
  for (const rawLine of file.text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const decoded = Option.getOrUndefined(decodeSwarmBoardLine(line));
    if (decoded === undefined) continue;
    posts.push({
      seq: Math.trunc(decoded.seq),
      agent: decoded.agent,
      text: decoded.text,
      time: decoded.time ?? "",
      kind: decoded.kind ?? null,
      mentions: [...extractBoardMentions(decoded.text)],
      screenshots: [...extractBoardScreenshots(decoded.text)],
    });
  }
  posts.sort((a, b) => a.seq - b.seq);
  const bounded =
    posts.length > MAX_BOARD_POSTS ? posts.slice(posts.length - MAX_BOARD_POSTS) : posts;
  return { posts: bounded, mtimeIso: file.mtimeIso };
}

async function readSubagentInboxAsBoardPosts(
  brainRoot: string,
  sessionId: string,
  nameByConversationId: ReadonlyMap<string, string>,
): Promise<ReadonlyArray<AntigravitySwarmBoardPost>> {
  const dirSegments = [sessionId, ".system_generated", "messages"];
  const dir = await safeSubpath(brainRoot, dirSegments, "directory");
  if (dir === undefined) return [];
  const entries = await NodeFSP.readdir(dir.path).catch(() => undefined);
  if (entries === undefined) return [];
  const files = entries
    .filter((name) => name.endsWith(".json") && name !== "read.json")
    .slice(0, MAX_MESSAGE_FILES);
  const messages: Array<{
    readonly sender: string;
    readonly text: string;
    readonly time: string;
  }> = [];
  for (const name of files) {
    const raw = await readBoundedFile(brainRoot, [...dirSegments, name], MAX_JSON_BYTES);
    if (raw === undefined) continue;
    const decoded = Option.getOrUndefined(decodeInboxMessage(raw.text));
    if (decoded === undefined || decoded.hideFromUser === true) continue;
    const content = decoded.content?.trim() ?? "";
    if (content.length === 0) continue;
    const senderId = decoded.sender ?? "system";
    if (senderId.includes("/task-")) continue;
    const senderName = nameByConversationId.get(senderId) ?? senderId;
    messages.push({
      sender: senderName,
      text: content.slice(0, MAX_STEP_TEXT_CHARS),
      time: decoded.timestamp ?? "",
    });
  }
  messages.sort((a, b) => a.time.localeCompare(b.time));
  return messages.map((msg, idx) => ({
    seq: idx + 1,
    agent: msg.sender,
    text: msg.text,
    time: msg.time,
    kind: "message",
    mentions: ["parent"],
    screenshots: [...extractBoardScreenshots(msg.text)],
  }));
}

async function inspectMemberTranscriptSummary(
  brainRoot: string,
  conversationId: string,
): Promise<TranscriptTailSummary | null> {
  if (!NATIVE_ID.test(conversationId)) return null;
  const tail = await readFileTail(
    brainRoot,
    [conversationId, ".system_generated", "logs", "transcript.jsonl"],
    SUMMARY_TRANSCRIPT_TAIL_BYTES,
  );
  if (tail === undefined) return null;
  return parseTranscriptSteps(tail.text, tail.truncated, 8);
}

function statusSortRank(
  role: AntigravitySwarmMemberRole,
  status: AntigravitySwarmMemberStatus,
): number {
  if (role === "coordinator") return 0;
  switch (status) {
    case "working":
      return 1;
    case "waiting":
      return 2;
    case "stopped":
      return 3;
    case "killed":
      return 4;
  }
}

function deriveSwarmMemberStatus(input: {
  readonly killed: boolean;
  readonly desiredState: string | undefined;
  readonly phase: string | undefined;
  readonly wakeMode: string | undefined;
  readonly transcriptRunning: boolean;
  readonly unreadHighPriority: boolean;
}): AntigravitySwarmMemberStatus {
  if (input.killed || input.desiredState === "KILLED" || input.phase === "KILLED") {
    return "killed";
  }
  if (input.desiredState === "STOPPED" || input.phase === "STOPPED") {
    return "stopped";
  }
  if (input.wakeMode === "working" || input.transcriptRunning || input.unreadHighPriority) {
    return "working";
  }
  return "waiting";
}

function deriveSubagentStatus(input: {
  readonly state: string | null;
  readonly transcriptRunning: boolean;
  readonly unreadHighPriority: boolean;
}): AntigravitySwarmMemberStatus {
  if (input.state === "SUBAGENT_STATE_KILLED") return "killed";
  if (input.state === "SUBAGENT_STATE_STOPPED") return "stopped";
  if (input.transcriptRunning || input.unreadHighPriority) return "working";
  return "waiting";
}

function latestIso(values: ReadonlyArray<string | null | undefined>): string | null {
  let latest: string | null = null;
  for (const value of values) {
    if (!value) continue;
    if (latest === null || value > latest) latest = value;
  }
  return latest;
}

function makePostPreview(post: AntigravitySwarmBoardPost): string {
  const oneLine = post.text.replace(/\s+/g, " ").trim();
  return oneLine.length > MAX_POST_PREVIEW_CHARS
    ? `${oneLine.slice(0, MAX_POST_PREVIEW_CHARS)}…`
    : oneLine;
}

async function readSessionDetail(input: {
  readonly brainRoot: BrainRoot;
  readonly sessionId: string;
  readonly threadLink: ThreadLinkInfo | undefined;
  readonly availableModels: ReadonlyArray<AntigravitySwarmModelOption>;
}): Promise<AntigravitySwarmDetail | null> {
  const { brainRoot, sessionId, threadLink, availableModels } = input;
  if (!NATIVE_ID.test(sessionId)) return null;

  const swarmMembersFile = await readBoundedFile(
    brainRoot.path,
    [sessionId, ".system_generated", "swarm", "members.json"],
    MAX_JSON_BYTES,
  );
  const subagentRecords = await readSubagentRecords(brainRoot.path, sessionId);
  const subagentsByConversationId = new Map<string, ParsedSubagentRecord>(
    subagentRecords.map((record) => [record.conversationId, record]),
  );

  if (swarmMembersFile === undefined && subagentRecords.length === 0) {
    return null;
  }

  const kind: AntigravitySwarmSessionKind = swarmMembersFile !== undefined ? "swarm" : "subagents";
  const timestamps: Array<string | null | undefined> = [swarmMembersFile?.mtimeIso];

  if (kind === "swarm" && swarmMembersFile !== undefined) {
    const decodedMembers = Option.getOrUndefined(decodeSwarmMembers(swarmMembersFile.text));
    if (decodedMembers?.members === undefined) return null;

    const swarmMetaFile = await readBoundedFile(
      brainRoot.path,
      [sessionId, ".system_generated", "swarm", "swarm.json"],
      MAX_JSON_BYTES,
    );
    const swarmMeta = swarmMetaFile
      ? Option.getOrUndefined(decodeSwarmMeta(swarmMetaFile.text))
      : undefined;

    const planFile = await readBoundedFile(
      brainRoot.path,
      [sessionId, ".system_generated", "swarm", "plan.json"],
      MAX_JSON_BYTES,
    );
    const decodedPlan = planFile
      ? Option.getOrUndefined(decodeSwarmPlan(planFile.text))
      : undefined;

    const { posts: board, mtimeIso: boardMtime } = await readBoardPosts(brainRoot.path, sessionId);
    timestamps.push(boardMtime, planFile?.mtimeIso, swarmMeta?.created_at);

    const lastPostSeqByAgent = new Map<string, number>();
    for (const post of board) {
      const prev = lastPostSeqByAgent.get(post.agent);
      if (prev === undefined || post.seq > prev) {
        lastPostSeqByAgent.set(post.agent, post.seq);
      }
    }

    const threadGroupByTask = new Map<string, string>();
    const planThreads = (decodedPlan?.threads ?? []).map((thread) => {
      const tasks = [...(thread.tasks ?? [])];
      for (const taskName of tasks) {
        threadGroupByTask.set(taskName, thread.id);
      }
      return {
        id: thread.id,
        title: thread.title,
        goal: thread.goal ?? "",
        tasks,
      };
    });

    const plan: AntigravitySwarmPlan | null =
      decodedPlan !== undefined
        ? {
            goalTitle: decodedPlan.goal?.title?.trim() || null,
            goalLine: decodedPlan.goal?.line?.trim() || null,
            threads: planThreads,
          }
        : null;

    const members: Array<AntigravitySwarmMember> = [];
    for (const [name, entry] of Object.entries(decodedMembers.members)) {
      const conversationId =
        entry.conversation_id ?? (entry.role === "coordinator" ? sessionId : "");
      if (!NATIVE_ID.test(conversationId)) continue;
      const role: AntigravitySwarmMemberRole =
        entry.role === "coordinator" ? "coordinator" : "worker";
      const subagentRecord = subagentsByConversationId.get(conversationId);
      const [transcript, unreadWake, tasks] = await Promise.all([
        inspectMemberTranscriptSummary(brainRoot.path, conversationId),
        hasUnreadHighPriorityMessage(brainRoot.path, conversationId),
        readBackgroundTasks(brainRoot.path, conversationId, false),
      ]);
      timestamps.push(transcript?.lastActivityAt);
      const status = deriveSwarmMemberStatus({
        killed: entry.killed === true,
        desiredState: entry.desired_state,
        phase: entry.phase,
        wakeMode: entry.wake_mode,
        transcriptRunning: transcript?.isActivelyRunning === true,
        unreadHighPriority: unreadWake,
      });
      const currentActivity =
        transcript?.currentActivity !== null && transcript?.currentActivity !== undefined
          ? {
              ...transcript.currentActivity,
              runningTaskCount: tasks.filter((task) => task.sizeBytes > 0).length,
            }
          : null;
      members.push({
        name,
        conversationId,
        role,
        typeName: subagentRecord?.typeName ?? (role === "coordinator" ? "coordinator" : "worker"),
        status,
        model: entry.applied_model ?? entry.model ?? transcript?.lastModel ?? null,
        desiredModel: entry.desired_model ?? null,
        workspaceMode: entry.workspace_mode ?? null,
        workspacePaths: [...(subagentRecord?.workspacePaths ?? [])],
        taskDescription: decodedPlan?.tasks?.[name] ?? null,
        threadGroupId: threadGroupByTask.get(name) ?? null,
        lastReadSeq: entry.last_read_seq !== undefined ? Math.trunc(entry.last_read_seq) : null,
        waitSince: entry.wait_since !== undefined ? Math.trunc(entry.wait_since) : null,
        lastPostSeq: lastPostSeqByAgent.get(name) ?? null,
        lastActivityAt: transcript?.lastActivityAt ?? null,
        currentActivity,
        tokenUsage: transcript?.tokenUsage ?? null,
        linkedChildThreadId: threadLink?.childThreadsByConversationId.get(conversationId) ?? null,
      });
    }

    members.sort(
      (a, b) =>
        statusSortRank(a.role, a.status) - statusSortRank(b.role, b.status) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );

    const activeCount = members.filter((m) => m.status === "working").length;
    const waitingCount = members.filter((m) => m.status === "waiting").length;
    const retiredCount = members.filter(
      (m) => m.status === "killed" || m.status === "stopped",
    ).length;
    const latestPost = board[board.length - 1];

    return {
      sessionId,
      source: brainRoot.source,
      kind: "swarm",
      title:
        decodedMembers.title?.trim() ||
        plan?.goalTitle ||
        threadLink?.title ||
        `Swarm ${sessionId.slice(0, 8)}`,
      goalLine: plan?.goalLine ?? null,
      createdAt: swarmMeta?.created_at ?? null,
      updatedAt: latestIso(timestamps),
      activeCount,
      waitingCount,
      retiredCount,
      totalMembers: members.length,
      boardPostCount: board.length,
      latestBoardPost:
        latestPost !== undefined
          ? {
              seq: latestPost.seq,
              agent: latestPost.agent,
              preview: makePostPreview(latestPost),
              time: latestPost.time,
            }
          : null,
      linkedThreadId: threadLink?.threadId ?? null,
      linkedProjectId: threadLink?.projectId ?? null,
      canControl: threadLink !== undefined,
      members,
      board: [...board],
      plan,
      availableModels: [...availableModels],
    };
  }

  // Non-swarm Antigravity subagents session.
  const nameByConversationId = new Map<string, string>([[sessionId, "parent"]]);
  const usedNames = new Map<string, number>();
  const resolvedSubagentNames = new Map<string, string>();
  for (const record of subagentRecords) {
    const baseName =
      record.role || record.typeName || `subagent-${record.conversationId.slice(0, 6)}`;
    const count = (usedNames.get(baseName) ?? 0) + 1;
    usedNames.set(baseName, count);
    const uniqueName = count === 1 ? baseName : `${baseName} (${count})`;
    resolvedSubagentNames.set(record.conversationId, uniqueName);
    nameByConversationId.set(record.conversationId, uniqueName);
  }

  const [parentTranscript, parentUnread, parentTasks] = await Promise.all([
    inspectMemberTranscriptSummary(brainRoot.path, sessionId),
    hasUnreadHighPriorityMessage(brainRoot.path, sessionId),
    readBackgroundTasks(brainRoot.path, sessionId, false),
  ]);
  timestamps.push(parentTranscript?.lastActivityAt);

  const members: Array<AntigravitySwarmMember> = [
    {
      name: "parent",
      conversationId: sessionId,
      role: "coordinator",
      typeName: "parent",
      status: deriveSubagentStatus({
        state: "SUBAGENT_STATE_ALIVE",
        transcriptRunning: parentTranscript?.isActivelyRunning === true,
        unreadHighPriority: parentUnread,
      }),
      model: parentTranscript?.lastModel ?? null,
      desiredModel: null,
      workspaceMode: "inherit",
      workspacePaths: [],
      taskDescription: threadLink?.title ?? null,
      threadGroupId: null,
      lastReadSeq: null,
      waitSince: null,
      lastPostSeq: null,
      lastActivityAt: parentTranscript?.lastActivityAt ?? null,
      currentActivity:
        parentTranscript?.currentActivity !== null &&
        parentTranscript?.currentActivity !== undefined
          ? {
              ...parentTranscript.currentActivity,
              runningTaskCount: parentTasks.filter((t) => t.sizeBytes > 0).length,
            }
          : null,
      tokenUsage: parentTranscript?.tokenUsage ?? null,
      linkedChildThreadId: threadLink?.threadId ?? null,
    },
  ];

  let workspaceLabel: string | null = null;
  for (const record of subagentRecords) {
    const memberName =
      resolvedSubagentNames.get(record.conversationId) ?? record.conversationId.slice(0, 8);
    if (workspaceLabel === null) {
      const nonAttachment = record.workspacePaths.find((p) => !p.includes("/attachments"));
      if (nonAttachment !== undefined) {
        const rawBase = NodePath.basename(nonAttachment);
        const cleaned = rawBase.replace(/^subagent-.+-[0-9a-f]{6,12}-/i, "");
        workspaceLabel = cleaned.length > 0 ? cleaned : rawBase;
      }
    }
    const [transcript, unreadWake, tasks] = await Promise.all([
      inspectMemberTranscriptSummary(brainRoot.path, record.conversationId),
      hasUnreadHighPriorityMessage(brainRoot.path, record.conversationId),
      readBackgroundTasks(brainRoot.path, record.conversationId, false),
    ]);
    timestamps.push(transcript?.lastActivityAt);
    const status = deriveSubagentStatus({
      state: record.state,
      transcriptRunning: transcript?.isActivelyRunning === true,
      unreadHighPriority: unreadWake,
    });
    members.push({
      name: memberName,
      conversationId: record.conversationId,
      role: "subagent",
      typeName: record.typeName,
      status,
      model: transcript?.lastModel ?? null,
      desiredModel: null,
      workspaceMode: inferWorkspaceMode(record.workspacePaths),
      workspacePaths: [...record.workspacePaths],
      taskDescription:
        record.role !== null && record.typeName !== null
          ? `${record.typeName} · ${record.role}`
          : record.role,
      threadGroupId: null,
      lastReadSeq: null,
      waitSince: null,
      lastPostSeq: null,
      lastActivityAt: transcript?.lastActivityAt ?? null,
      currentActivity:
        transcript?.currentActivity !== null && transcript?.currentActivity !== undefined
          ? {
              ...transcript.currentActivity,
              runningTaskCount: tasks.filter((t) => t.sizeBytes > 0).length,
            }
          : null,
      tokenUsage: transcript?.tokenUsage ?? null,
      linkedChildThreadId:
        threadLink?.childThreadsByConversationId.get(record.conversationId) ?? null,
    });
  }

  members.sort(
    (a, b) =>
      statusSortRank(a.role, a.status) - statusSortRank(b.role, b.status) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );

  const board = await readSubagentInboxAsBoardPosts(
    brainRoot.path,
    sessionId,
    nameByConversationId,
  );
  const activeCount = members.filter((m) => m.status === "working").length;
  const waitingCount = members.filter((m) => m.status === "waiting").length;
  const retiredCount = members.filter(
    (m) => m.status === "killed" || m.status === "stopped",
  ).length;
  const latestPost = board[board.length - 1];

  return {
    sessionId,
    source: brainRoot.source,
    kind: "subagents",
    title:
      threadLink?.title ||
      (workspaceLabel !== null
        ? `${workspaceLabel} subagents`
        : `Subagents ${sessionId.slice(0, 8)}`),
    goalLine:
      subagentRecords.length === 1
        ? "1 Antigravity subagent"
        : `${subagentRecords.length} Antigravity subagents`,
    createdAt: null,
    updatedAt: latestIso(timestamps),
    activeCount,
    waitingCount,
    retiredCount,
    totalMembers: members.length,
    boardPostCount: board.length,
    latestBoardPost:
      latestPost !== undefined
        ? {
            seq: latestPost.seq,
            agent: latestPost.agent,
            preview: makePostPreview(latestPost),
            time: latestPost.time,
          }
        : null,
    linkedThreadId: threadLink?.threadId ?? null,
    linkedProjectId: threadLink?.projectId ?? null,
    canControl: threadLink !== undefined,
    members,
    board: [...board],
    plan: null,
    availableModels: [...availableModels],
  };
}

async function isMemberOfSession(
  brainRoot: string,
  sessionId: string,
  memberConversationId: string,
): Promise<boolean> {
  const sessionDir = await safeSubpath(brainRoot, [sessionId], "directory");
  if (sessionDir === undefined) return false;
  if (memberConversationId === sessionId) {
    const swarmMeta = await safeSubpath(
      brainRoot,
      [sessionId, ".system_generated", "swarm", "swarm.json"],
      "file",
    );
    if (swarmMeta !== undefined) return true;
    const subagentsDir = await safeSubpath(
      brainRoot,
      [sessionId, ".system_generated", "subagents"],
      "directory",
    );
    return subagentsDir !== undefined;
  }

  // Fast path 1: check swarm/members.json
  const membersRaw = await readBoundedFile(
    brainRoot,
    [sessionId, ".system_generated", "swarm", "members.json"],
    MAX_JSON_BYTES,
  );
  if (membersRaw !== undefined) {
    const parsed = Option.getOrUndefined(decodeSwarmMembers(membersRaw.text));
    if (parsed?.members !== undefined) {
      for (const entry of Object.values(parsed.members)) {
        if (entry.conversation_id === memberConversationId) return true;
      }
    }
  }

  // Fast path 2: check subagents/<memberConversationId>.json
  const directSubagent = await safeSubpath(
    brainRoot,
    [sessionId, ".system_generated", "subagents", `${memberConversationId}.json`],
    "file",
  );
  if (directSubagent !== undefined) return true;

  // Fallback: scan subagent metadata files if filename doesn't match conversationId
  const records = await readSubagentRecords(brainRoot, sessionId);
  return records.some((record) => record.conversationId === memberConversationId);
}

function toSummary(detail: AntigravitySwarmDetail): AntigravitySwarmSummary {
  return {
    sessionId: detail.sessionId,
    source: detail.source,
    kind: detail.kind,
    title: detail.title,
    goalLine: detail.goalLine,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    activeCount: detail.activeCount,
    waitingCount: detail.waitingCount,
    retiredCount: detail.retiredCount,
    totalMembers: detail.totalMembers,
    boardPostCount: detail.boardPostCount,
    latestBoardPost: detail.latestBoardPost,
    linkedThreadId: detail.linkedThreadId,
    linkedProjectId: detail.linkedProjectId,
    canControl: detail.canControl,
    membersPreview: detail.members.slice(0, MAX_PREVIEW_MEMBERS).map((member) => ({
      name: member.name,
      conversationId: member.conversationId,
      role: member.role,
      status: member.status,
      currentActivity: member.currentActivity?.summary ?? null,
      model: member.model,
    })),
  };
}

export function buildSwarmControlPrompt(
  action: AntigravitySwarmControlAction,
  kind: AntigravitySwarmSessionKind,
): string {
  switch (action.kind) {
    case "message_member": {
      const target = action.memberName.replace(/^@/, "").trim();
      if (kind === "swarm") {
        const convNote = action.conversationId ? ` (conversationId: ${action.conversationId})` : "";
        return `Direct message to swarm member @${target}${convNote}: please deliver this message directly to @${target} via send_message (or post to @${target} on the swarm board if appropriate):\n\n${action.message.trim()}`;
      }
      const convNote = action.conversationId ? ` (conversationId: ${action.conversationId})` : "";
      return `Please deliver this direct message to subagent "${target}"${convNote} using send_message:\n\n${action.message.trim()}`;
    }
    case "post_board": {
      const target = action.target?.replace(/^@/, "").trim();
      const prefix = target ? `@${target} ` : "@all ";
      return `Please post the following update to the swarm board using post_message:\n\n${prefix}${action.message.trim()}`;
    }
    case "message_coordinator":
      return action.message.trim();
    case "kill_member": {
      const target = action.memberName.replace(/^@/, "").trim();
      if (kind === "swarm") {
        return `Please remove swarm worker @${target} now by calling swarm(action="kill", name="${target}").`;
      }
      const id = action.conversationId?.trim();
      return id
        ? `Please kill subagent "${target}" (${id}) using manage_subagents(action="kill", ConversationIds=["${id}"]).`
        : `Please kill subagent "${target}" using manage_subagents.`;
    }
    case "switch_model": {
      const target = action.memberName.replace(/^@/, "").trim();
      const reason = action.reason?.trim() || "Requested by user from T3 Code Swarm Viewer.";
      return `Please switch swarm member @${target} to model "${action.model.trim()}" using swarm(action="model", name="${target}", model="${action.model.trim()}"). Reason: ${reason}`;
    }
    case "add_worker": {
      const name = action.name.replace(/^@/, "").trim();
      const parts = [
        `action="add"`,
        `name="${name}"`,
        ...(action.model ? [`model="${action.model.trim()}"`] : []),
        ...(action.workspace ? [`workspace="${action.workspace}"`] : []),
        ...(action.count !== undefined && action.count > 1
          ? [`n=${Math.trunc(action.count)}`]
          : []),
      ];
      return `Please add a new swarm worker using swarm(${parts.join(", ")}) with the following brief:\n\n${action.brief.trim()}`;
    }
    case "rename_swarm":
      return `Please rename this swarm to "${action.title.trim()}" using swarm(action="title", title="${action.title.trim()}").`;
    case "request_status":
      return kind === "swarm"
        ? `Please check swarm(action="status") and give a concise status update covering what each worker is currently doing, completed work, and any blockers.`
        : `Please check manage_subagents(action="list") and give a concise status update on each subagent's current progress and any blockers.`;
  }
}

async function discoverBrainRoots(
  stateDir: string,
  extraEnvValue: string | undefined,
): Promise<ReadonlyArray<BrainRoot>> {
  const roots: Array<BrainRoot> = [];
  const seen = new Set<string>();
  const addRoot = async (candidate: string, source: AntigravitySwarmSource) => {
    const resolved = await NodeFSP.realpath(candidate).catch(() => undefined);
    if (resolved === undefined || seen.has(resolved)) return;
    const stat = await NodeFSP.stat(resolved).catch(() => undefined);
    if (stat?.isDirectory() !== true) return;
    seen.add(resolved);
    roots.push({ path: resolved, source });
  };

  if (extraEnvValue !== undefined && extraEnvValue.trim().length > 0) {
    for (const entry of extraEnvValue.split(NodePath.delimiter)) {
      const trimmed = entry.trim();
      if (trimmed.length > 0) await addRoot(trimmed, "cli-home");
    }
    return roots;
  }

  const antigravityProfilesDir = NodePath.join(stateDir, "providers", "antigravity");
  const profileEntries = await NodeFSP.readdir(antigravityProfilesDir).catch(() => []);
  for (const entry of profileEntries) {
    await addRoot(
      NodePath.join(antigravityProfilesDir, entry, "antigravity-acp", "brain"),
      "t3-profile",
    );
  }

  const homeDir = NodeOS.homedir();
  if (homeDir) {
    await addRoot(NodePath.join(homeDir, ".gemini", "antigravity-cli", "brain"), "cli-home");
    await addRoot(NodePath.join(homeDir, ".gemini", "antigravity-acp", "brain"), "cli-home");
  }
  return roots;
}

async function discoverCandidateSessions(roots: ReadonlyArray<BrainRoot>): Promise<
  ReadonlyArray<{
    readonly brainRoot: BrainRoot;
    readonly sessionId: string;
    readonly mtimeMs: number;
  }>
> {
  const candidates: Array<{
    readonly brainRoot: BrainRoot;
    readonly sessionId: string;
    readonly mtimeMs: number;
  }> = [];
  const seenSessionIds = new Set<string>();

  for (const brainRoot of roots) {
    const entries = await NodeFSP.readdir(brainRoot.path).catch(() => []);
    for (const sessionId of entries) {
      if (!NATIVE_ID.test(sessionId) || seenSessionIds.has(sessionId)) continue;
      const swarmFile = await safeSubpath(
        brainRoot.path,
        [sessionId, ".system_generated", "swarm", "members.json"],
        "file",
      );
      if (swarmFile !== undefined) {
        seenSessionIds.add(sessionId);
        candidates.push({ brainRoot, sessionId, mtimeMs: swarmFile.info.mtimeMs });
        continue;
      }
      const subagentsDir = await safeSubpath(
        brainRoot.path,
        [sessionId, ".system_generated", "subagents"],
        "directory",
      );
      if (subagentsDir !== undefined) {
        const subFiles = await NodeFSP.readdir(subagentsDir.path).catch(() => []);
        if (subFiles.some((name) => name.endsWith(".json"))) {
          seenSessionIds.add(sessionId);
          candidates.push({ brainRoot, sessionId, mtimeMs: subagentsDir.info.mtimeMs });
        }
      }
    }
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates.slice(0, MAX_SWARM_SESSIONS);
}

export class AntigravitySwarmService extends Context.Service<
  AntigravitySwarmService,
  {
    readonly listSwarms: () => Effect.Effect<AntigravitySwarmListResult, AntigravitySwarmError>;
    readonly getSwarm: (
      input: AntigravitySwarmGetInput,
    ) => Effect.Effect<AntigravitySwarmGetResult, AntigravitySwarmError>;
    readonly getSwarmAgentTranscript: (
      input: AntigravitySwarmGetAgentTranscriptInput,
    ) => Effect.Effect<AntigravitySwarmAgentTranscript, AntigravitySwarmError>;
    readonly controlSwarm: (
      input: AntigravitySwarmControlInput,
    ) => Effect.Effect<AntigravitySwarmControlResult, AntigravitySwarmError>;
  }
>()("t3/provider/AntigravitySwarmService") {}

const make = Effect.gen(function* () {
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
  const random = yield* SecureRandom.SecureRandom;

  const readExtraBrainDirs = Effect.fnUntraced(function* () {
    return yield* Config.option(Config.String("T3CODE_ANTIGRAVITY_BRAIN_DIRS")).pipe(
      Effect.map(Option.getOrUndefined),
      Effect.orElseSucceed(() => undefined),
    );
  });

  const getAntigravityProviders = Effect.fnUntraced(function* () {
    const providers = yield* providerRegistry.getProviders.pipe(Effect.orElseSucceed(() => []));
    return providers.filter((provider) => provider.driver === ANTIGRAVITY_DRIVER);
  });

  const getAvailableAntigravityModels = Effect.fnUntraced(function* () {
    const providers = yield* getAntigravityProviders();
    const models: Array<AntigravitySwarmModelOption> = [];
    const seen = new Set<string>();
    for (const provider of providers) {
      for (const model of provider.models) {
        if (seen.has(model.slug)) continue;
        seen.add(model.slug);
        models.push({ slug: model.slug, name: model.name });
      }
    }
    return models;
  });

  const buildThreadLinkMap = Effect.fnUntraced(function* () {
    const byNativeSessionId = new Map<string, ThreadLinkInfo>();
    const [snapshot, antigravityProviders] = yield* Effect.all([
      threads.getShellSnapshot().pipe(Effect.orElseSucceed(() => null)),
      getAntigravityProviders(),
    ]);
    if (snapshot === null) return byNativeSessionId;

    const antigravityInstanceIds = new Set(antigravityProviders.map((p) => p.instanceId));
    const antigravityThreads = snapshot.threads
      .filter(
        (thread) =>
          thread.lineage.relationshipToParent !== "subagent" &&
          (antigravityInstanceIds.size === 0 ||
            antigravityInstanceIds.has(thread.modelSelection.instanceId)),
      )
      .slice(0, MAX_THREAD_SCAN);

    for (const shell of antigravityThreads) {
      const records = yield* threads
        .getThreadRecords(shell.id, ["providerThreads", "subagents", "runs", "attempts"])
        .pipe(Effect.orElseSucceed(() => null));
      if (records === null) continue;

      const childThreadsByConversationId = new Map<string, ThreadId>();
      for (const subagent of records.subagents) {
        const nativeId = subagent.nativeTaskRef?.nativeId;
        if (nativeId && subagent.childThreadId !== null) {
          const convId = nativeId.startsWith("swarm:") ? nativeId.slice("swarm:".length) : nativeId;
          if (NATIVE_ID.test(convId)) {
            childThreadsByConversationId.set(convId, subagent.childThreadId);
          }
        }
      }

      const nativeIds = new Set<string>();
      for (const pt of records.providerThreads) {
        if (pt.nativeThreadRef?.driver === ANTIGRAVITY_DRIVER && pt.nativeThreadRef.nativeId) {
          nativeIds.add(pt.nativeThreadRef.nativeId);
        }
      }
      for (const attempt of records.attempts) {
        if (attempt.nativeThreadId) nativeIds.add(attempt.nativeThreadId);
      }

      const info: ThreadLinkInfo = {
        threadId: shell.id,
        projectId: shell.projectId,
        title: shell.title,
        childThreadsByConversationId,
      };
      for (const nativeId of nativeIds) {
        byNativeSessionId.set(nativeId, info);
      }
    }
    return byNativeSessionId;
  });

  const resolveThreadNativeSessionIds = Effect.fnUntraced(function* (threadId: ThreadId) {
    const records = yield* threads
      .getThreadRecords(threadId, ["providerThreads", "runs", "attempts", "subagents"])
      .pipe(Effect.orElseSucceed(() => null));
    if (records === null) return { sessionIds: [] as ReadonlyArray<string>, link: undefined };

    const sessionIds: Array<string> = [];
    const seen = new Set<string>();
    // Prefer latest attempt nativeThreadId, then providerThreads.
    for (let i = records.attempts.length - 1; i >= 0; i -= 1) {
      const id = records.attempts[i]?.nativeThreadId;
      if (id && !seen.has(id)) {
        seen.add(id);
        sessionIds.push(id);
      }
    }
    for (let i = records.providerThreads.length - 1; i >= 0; i -= 1) {
      const pt = records.providerThreads[i];
      const id =
        pt?.nativeThreadRef?.driver === ANTIGRAVITY_DRIVER
          ? pt.nativeThreadRef.nativeId
          : undefined;
      if (id && !seen.has(id)) {
        seen.add(id);
        sessionIds.push(id);
      }
    }

    const childThreadsByConversationId = new Map<string, ThreadId>();
    for (const subagent of records.subagents) {
      const nativeId = subagent.nativeTaskRef?.nativeId;
      if (nativeId && subagent.childThreadId !== null) {
        const convId = nativeId.startsWith("swarm:") ? nativeId.slice("swarm:".length) : nativeId;
        if (NATIVE_ID.test(convId)) {
          childThreadsByConversationId.set(convId, subagent.childThreadId);
        }
      }
    }

    return {
      sessionIds,
      link: {
        threadId: records.thread.id,
        projectId: records.thread.projectId,
        title: records.thread.title,
        childThreadsByConversationId,
      } satisfies ThreadLinkInfo,
    };
  });

  const listSwarms = Effect.fn("AntigravitySwarmService.listSwarms")(function* () {
    const extraBrainDirs = yield* readExtraBrainDirs();
    const [roots, threadLinks, availableModels] = yield* Effect.all([
      Effect.tryPromise({
        try: () => discoverBrainRoots(stateDir, extraBrainDirs),
        catch: (cause) =>
          new AntigravitySwarmError({
            detail: "Failed to locate Antigravity brain directories.",
            cause,
          }),
      }),
      buildThreadLinkMap(),
      getAvailableAntigravityModels(),
    ]);

    const candidates = yield* Effect.tryPromise({
      try: () => discoverCandidateSessions(roots),
      catch: (cause) =>
        new AntigravitySwarmError({
          detail: "Failed to scan Antigravity swarm sessions.",
          cause,
        }),
    });

    const summaries = yield* Effect.tryPromise({
      try: async () => {
        const results: Array<AntigravitySwarmSummary> = [];
        for (const candidate of candidates) {
          const detail = await readSessionDetail({
            brainRoot: candidate.brainRoot,
            sessionId: candidate.sessionId,
            threadLink: threadLinks.get(candidate.sessionId),
            availableModels,
          });
          if (detail !== null) {
            results.push(toSummary(detail));
          }
        }
        results.sort((a, b) => {
          const aActive = a.activeCount > 0 ? 1 : 0;
          const bActive = b.activeCount > 0 ? 1 : 0;
          if (aActive !== bActive) return bActive - aActive;
          if (a.kind !== b.kind) return a.kind === "swarm" ? -1 : 1;
          return (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
        });
        return results;
      },
      catch: (cause) =>
        new AntigravitySwarmError({
          detail: "Failed to read Antigravity swarm summaries.",
          cause,
        }),
    });

    return { swarms: summaries } satisfies AntigravitySwarmListResult;
  });

  const getSwarm = Effect.fn("AntigravitySwarmService.getSwarm")(function* (
    input: AntigravitySwarmGetInput,
  ) {
    const extraBrainDirs = yield* readExtraBrainDirs();
    const [roots, availableModels] = yield* Effect.all([
      Effect.tryPromise({
        try: () => discoverBrainRoots(stateDir, extraBrainDirs),
        catch: (cause) =>
          new AntigravitySwarmError({
            detail: "Failed to locate Antigravity brain directories.",
            cause,
          }),
      }),
      getAvailableAntigravityModels(),
    ]);

    let targetSessionIds: ReadonlyArray<string> = [];
    let directLink: ThreadLinkInfo | undefined;
    let directLinkSessionIds: ReadonlySet<string> = new Set();

    if (input.sessionId !== undefined && NATIVE_ID.test(input.sessionId)) {
      targetSessionIds = [input.sessionId];
    }

    if (input.threadId !== undefined) {
      const resolved = yield* resolveThreadNativeSessionIds(input.threadId);
      directLink = resolved.link;
      directLinkSessionIds = new Set(resolved.sessionIds);
      if (targetSessionIds.length === 0) {
        targetSessionIds = resolved.sessionIds;
      }
    }

    const needThreadLinkMap =
      directLink === undefined ||
      targetSessionIds.some((sessionId) => !directLinkSessionIds.has(sessionId));
    const threadLinks = needThreadLinkMap
      ? yield* buildThreadLinkMap()
      : new Map<string, ThreadLinkInfo>();

    const swarm = yield* Effect.tryPromise({
      try: async (): Promise<AntigravitySwarmDetail | null> => {
        for (const sessionId of targetSessionIds) {
          const verifiedLink =
            directLink !== undefined && directLinkSessionIds.has(sessionId)
              ? directLink
              : threadLinks.get(sessionId);
          for (const brainRoot of roots) {
            const detail = await readSessionDetail({
              brainRoot,
              sessionId,
              threadLink: verifiedLink,
              availableModels,
            });
            if (detail !== null) return detail;
          }
        }
        return null;
      },
      catch: (cause) =>
        new AntigravitySwarmError({
          detail: "Failed to read Antigravity swarm details.",
          cause,
        }),
    });

    return { swarm } satisfies AntigravitySwarmGetResult;
  });

  const getSwarmAgentTranscript = Effect.fn("AntigravitySwarmService.getSwarmAgentTranscript")(
    function* (input: AntigravitySwarmGetAgentTranscriptInput) {
      if (!NATIVE_ID.test(input.sessionId) || !NATIVE_ID.test(input.memberConversationId)) {
        return yield* new AntigravitySwarmError({
          detail: "Invalid Antigravity session or member conversation id.",
        });
      }
      const maxSteps = Math.max(1, Math.min(input.maxSteps ?? 120, 300));
      const extraBrainDirs = yield* readExtraBrainDirs();
      const roots = yield* Effect.tryPromise({
        try: () => discoverBrainRoots(stateDir, extraBrainDirs),
        catch: (cause) =>
          new AntigravitySwarmError({
            detail: "Failed to locate Antigravity brain directories.",
            cause,
          }),
      });

      return yield* Effect.tryPromise({
        try: async (): Promise<AntigravitySwarmAgentTranscript> => {
          for (const brainRoot of roots) {
            const belongsToSession = await isMemberOfSession(
              brainRoot.path,
              input.sessionId,
              input.memberConversationId,
            );
            if (!belongsToSession) continue;

            const [tail, backgroundTasks] = await Promise.all([
              readFileTail(
                brainRoot.path,
                [input.memberConversationId, ".system_generated", "logs", "transcript.jsonl"],
                DETAIL_TRANSCRIPT_TAIL_BYTES,
              ),
              readBackgroundTasks(brainRoot.path, input.memberConversationId, true),
            ]);
            if (tail === undefined) {
              return {
                sessionId: input.sessionId,
                memberConversationId: input.memberConversationId,
                truncated: false,
                totalSteps: 0,
                steps: [],
                backgroundTasks: [...backgroundTasks],
              };
            }
            const parsed = parseTranscriptSteps(tail.text, tail.truncated, maxSteps);
            return {
              sessionId: input.sessionId,
              memberConversationId: input.memberConversationId,
              truncated: parsed.truncated,
              totalSteps: parsed.steps.length,
              steps: [...parsed.steps],
              backgroundTasks: [...backgroundTasks],
            };
          }
          return {
            sessionId: input.sessionId,
            memberConversationId: input.memberConversationId,
            truncated: false,
            totalSteps: 0,
            steps: [],
            backgroundTasks: [],
          };
        },
        catch: (cause) =>
          new AntigravitySwarmError({
            detail: "Failed to read Antigravity agent transcript.",
            cause,
          }),
      });
    },
  );

  const controlSwarm = Effect.fn("AntigravitySwarmService.controlSwarm")(function* (
    input: AntigravitySwarmControlInput,
  ) {
    if (!NATIVE_ID.test(input.sessionId)) {
      return yield* new AntigravitySwarmError({ detail: "Invalid Antigravity session id." });
    }
    const detailResult = yield* getSwarm({
      sessionId: input.sessionId,
      ...(input.threadId !== undefined ? { threadId: input.threadId } : {}),
    });
    const swarm = detailResult.swarm;
    const threadId = swarm?.linkedThreadId ?? null;
    if (threadId === null) {
      return yield* new AntigravitySwarmError({
        detail:
          "This Antigravity session is running outside T3 Code and is read-only here. Control it from the terminal or Antigravity session that started it.",
      });
    }

    const shell = yield* threads.getThreadShell(threadId).pipe(
      Effect.mapError(
        (cause) =>
          new AntigravitySwarmError({
            detail: "Failed to load the linked T3 Code thread for this swarm.",
            cause,
          }),
      ),
    );
    if (shell === null) {
      return yield* new AntigravitySwarmError({
        detail: "The linked T3 Code thread for this swarm no longer exists.",
      });
    }

    const kind: AntigravitySwarmSessionKind = swarm?.kind ?? "swarm";
    const prompt = buildSwarmControlPrompt(input.action, kind);
    const commandId = CommandId.make(`swarm-control:${yield* random.uuidV4()}`);
    const messageId = MessageId.make(`swarm-msg:${yield* random.uuidV4()}`);

    const sent = yield* threads
      .sendToThread({
        projectId: shell.projectId,
        commandId,
        threadId: shell.id,
        messageId,
        text: prompt,
        attachments: [],
        mode: "auto",
        createdBy: "user",
        creationSource: "web",
      })
      .pipe(
        Effect.mapError(
          (cause) =>
            new AntigravitySwarmError({
              detail: "Failed to dispatch swarm control command to the coordinator thread.",
              cause,
            }),
        ),
      );

    return {
      dispatched: true,
      threadId: shell.id,
      message: `Dispatched to coordinator (${sent.delivery}).`,
    } satisfies AntigravitySwarmControlResult;
  });

  return AntigravitySwarmService.of({
    listSwarms,
    getSwarm,
    getSwarmAgentTranscript,
    controlSwarm,
  });
});

export const layer = Layer.effect(AntigravitySwarmService, make);
