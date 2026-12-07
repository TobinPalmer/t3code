import "~/index.css";
import {
  EnvironmentId,
  ProjectId,
  ThreadId,
  type AntigravitySwarmAgentTranscript,
  type AntigravitySwarmControlInput,
  type AntigravitySwarmControlResult,
  type AntigravitySwarmDetail,
  type AntigravitySwarmGetResult,
  type AntigravitySwarmListResult,
  type AntigravitySwarmSummary,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { AsyncResult, Atom } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

const ENV_ID = EnvironmentId.make("env-local");
const THREAD_ID = ThreadId.make("thread-swarm-1");
const CHILD_THREAD_ID = ThreadId.make("thread-child-1");
const PROJECT_ID = ProjectId.make("proj-1");

const SWARM_DETAIL: AntigravitySwarmDetail = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  source: "t3-profile",
  kind: "swarm",
  title: "Purdue Campus 10/10 Swarm",
  goalLine: "Build exterior & interior, verify independently",
  createdAt: "2026-12-07T05:00:00Z",
  updatedAt: "2026-12-07T06:10:00Z",
  activeCount: 1,
  waitingCount: 2,
  retiredCount: 1,
  totalMembers: 4,
  boardPostCount: 2,
  latestBoardPost: {
    seq: 2,
    agent: "builder-1",
    preview: "@verifier-1 Ready for grading",
    time: "2026-12-06 21:10:00",
  },
  linkedThreadId: THREAD_ID,
  linkedProjectId: PROJECT_ID,
  canControl: true,
  members: [
    {
      name: "coordinator",
      conversationId: "11111111-1111-4111-8111-111111111111",
      role: "coordinator",
      typeName: "coordinator",
      status: "waiting",
      model: "gemini-4-neon-high",
      desiredModel: "gemini-4-neon-high",
      workspaceMode: "inherit",
      workspacePaths: [],
      taskDescription: null,
      threadGroupId: null,
      lastReadSeq: 2,
      waitSince: 2,
      lastPostSeq: 1,
      lastActivityAt: "2026-12-07T05:03:42Z",
      currentActivity: {
        summary: "swarm: status",
        toolName: "swarm",
        toolSummary: "status",
        stepStatus: "DONE",
        runningTaskCount: 0,
      },
      tokenUsage: { inputTokens: 8_000, cacheReadTokens: 12_000, outputTokens: 600 },
      linkedChildThreadId: null,
    },
    {
      name: "builder-1",
      conversationId: "22222222-2222-4222-8222-222222222222",
      role: "worker",
      typeName: "worker",
      status: "working",
      model: "gemini-4-neon-high",
      desiredModel: "gemini-4-neon-high",
      workspaceMode: "share",
      workspacePaths: ["/repo"],
      taskDescription: "Bell Tower exterior and interior",
      threadGroupId: "t-core",
      lastReadSeq: 1,
      waitSince: null,
      lastPostSeq: 2,
      lastActivityAt: "2026-12-07T06:08:36Z",
      currentActivity: {
        summary: "run_command: Render complete r03 suite",
        toolName: "run_command",
        toolSummary: "Render complete r03 suite",
        stepStatus: "RUNNING",
        runningTaskCount: 1,
      },
      tokenUsage: { inputTokens: 15_000, cacheReadTokens: 250_000, outputTokens: 5_300 },
      linkedChildThreadId: CHILD_THREAD_ID,
    },
    {
      name: "verifier-1",
      conversationId: "33333333-3333-4333-8333-333333333333",
      role: "worker",
      typeName: "worker",
      status: "waiting",
      model: "gemini-4-carbon-high",
      desiredModel: "gemini-4-carbon-high",
      workspaceMode: "inherit",
      workspacePaths: [],
      taskDescription: "Independent 10/10 grading",
      threadGroupId: "t-core",
      lastReadSeq: 2,
      waitSince: 2,
      lastPostSeq: null,
      lastActivityAt: "2026-12-07T05:15:00Z",
      currentActivity: null,
      tokenUsage: null,
      linkedChildThreadId: null,
    },
    {
      name: "old-worker",
      conversationId: "44444444-4444-4444-8444-444444444444",
      role: "worker",
      typeName: "worker",
      status: "killed",
      model: "gemini-4-neon-high",
      desiredModel: "gemini-4-neon-high",
      workspaceMode: "inherit",
      workspacePaths: [],
      taskDescription: "Retired helper",
      threadGroupId: null,
      lastReadSeq: 1,
      waitSince: null,
      lastPostSeq: null,
      lastActivityAt: null,
      currentActivity: null,
      tokenUsage: null,
      linkedChildThreadId: null,
    },
  ],
  board: [
    {
      seq: 1,
      agent: "coordinator",
      text: "@builder-1 build Bell Tower and hand off to @verifier-1",
      time: "2026-12-06 21:03:42",
      kind: "brief",
      mentions: ["builder-1", "verifier-1"],
      screenshots: [],
    },
    {
      seq: 2,
      agent: "builder-1",
      text: "@verifier-1 Ready for grading\nScreenshot: /abs/bell.png | Bell Tower north facade",
      time: "2026-12-06 21:10:00",
      kind: null,
      mentions: ["verifier-1"],
      screenshots: [{ path: "/abs/bell.png", caption: "Bell Tower north facade" }],
    },
  ],
  plan: {
    goalTitle: "Upgrade Tobin buildings to 10/10",
    goalLine: "Build exterior and interior, verify independently",
    threads: [
      {
        id: "t-core",
        title: "Purdue Mall core",
        goal: "Bell Tower hits 10/10",
        tasks: ["builder-1", "verifier-1"],
      },
    ],
  },
  availableModels: [
    { slug: "gemini-4-neon-high", name: "Gemini 4 Neon (High)" },
    { slug: "gemini-4-carbon-high", name: "Gemini 4 Carbon (High)" },
  ],
};

const SUBAGENTS_DETAIL: AntigravitySwarmDetail = {
  sessionId: "55555555-5555-4555-8555-555555555555",
  source: "cli-home",
  kind: "subagents",
  title: "PurdueKart subagents",
  goalLine: "2 Antigravity subagents",
  createdAt: null,
  updatedAt: "2026-12-07T06:05:00Z",
  activeCount: 1,
  waitingCount: 1,
  retiredCount: 0,
  totalMembers: 3,
  boardPostCount: 0,
  latestBoardPost: null,
  linkedThreadId: null,
  linkedProjectId: null,
  canControl: false,
  members: [
    {
      name: "parent",
      conversationId: "55555555-5555-4555-8555-555555555555",
      role: "coordinator",
      typeName: "parent",
      status: "waiting",
      model: "gemini-4-neon-high",
      desiredModel: null,
      workspaceMode: "inherit",
      workspacePaths: [],
      taskDescription: null,
      threadGroupId: null,
      lastReadSeq: null,
      waitSince: null,
      lastPostSeq: null,
      lastActivityAt: null,
      currentActivity: null,
      tokenUsage: null,
      linkedChildThreadId: null,
    },
    {
      name: "Gemini UI Engineer",
      conversationId: "66666666-6666-4666-8666-666666666666",
      role: "subagent",
      typeName: "self",
      status: "working",
      model: "gemini-4-neon-high",
      desiredModel: null,
      workspaceMode: "branch",
      workspacePaths: ["/home/tobin/.gemini/antigravity-cli/worktrees/abc/ui"],
      taskDescription: "self · Gemini UI Engineer",
      threadGroupId: null,
      lastReadSeq: null,
      waitSince: null,
      lastPostSeq: null,
      lastActivityAt: "2026-12-07T06:05:00Z",
      currentActivity: {
        summary: "edit_file: hud.tsx",
        toolName: "edit_file",
        toolSummary: "hud.tsx",
        stepStatus: "RUNNING",
        runningTaskCount: 0,
      },
      tokenUsage: null,
      linkedChildThreadId: null,
    },
  ],
  board: [],
  plan: null,
  availableModels: [],
};

const WORKER_TRANSCRIPT: AntigravitySwarmAgentTranscript = {
  sessionId: SWARM_DETAIL.sessionId,
  memberConversationId: "22222222-2222-4222-8222-222222222222",
  truncated: false,
  totalSteps: 2,
  steps: [
    {
      index: 154,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      createdAt: "2026-12-07T06:07:46Z",
      model: "gemini-4-neon-high",
      thinking: "**Initiating render suite**\n\nLaunching full r03 exterior and interior renders.",
      text: null,
      error: null,
      inputTokens: 5492,
      cacheReadTokens: 256885,
      outputTokens: 310,
      toolCalls: [
        {
          name: "run_command",
          summary: "Render complete r03 suite",
          input: '{"CommandLine":"blender --background"}',
        },
      ],
    },
    {
      index: 155,
      source: "MODEL",
      type: "GENERIC",
      status: "RUNNING",
      createdAt: "2026-12-07T06:08:36Z",
      model: null,
      thinking: null,
      text: "Rendering frame 4/8...",
      error: null,
      inputTokens: null,
      cacheReadTokens: null,
      outputTokens: null,
      toolCalls: [],
    },
  ],
  backgroundTasks: [
    {
      taskId: "task-15",
      logTail: "Sample 15/20\nSample 20/20\nRender done",
      updatedAt: "2026-12-07T06:08:36Z",
      sizeBytes: 512,
    },
  ],
};

function makeSummary(detail: AntigravitySwarmDetail): AntigravitySwarmSummary {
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
    membersPreview: detail.members.map((m) => ({
      name: m.name,
      conversationId: m.conversationId,
      role: m.role,
      status: m.status,
      currentActivity: m.currentActivity?.summary ?? null,
      model: m.model,
    })),
  };
}

let currentSwarms: ReadonlyArray<AntigravitySwarmDetail> = [SWARM_DETAIL, SUBAGENTS_DETAIL];
const dispatchedControls: Array<AntigravitySwarmControlInput> = [];

const listSwarmsAtom = () =>
  Atom.make(
    AsyncResult.success<AntigravitySwarmListResult, never>({
      swarms: currentSwarms.map(makeSummary),
    }),
  );

const getSwarmAtom = (target: { readonly input: { readonly sessionId?: string } }) => {
  const match =
    currentSwarms.find((s) => s.sessionId === target.input.sessionId) ?? currentSwarms[0] ?? null;
  return Atom.make(AsyncResult.success<AntigravitySwarmGetResult, never>({ swarm: match }));
};

const getTranscriptAtom = () =>
  Atom.make(AsyncResult.success<AntigravitySwarmAgentTranscript, never>(WORKER_TRANSCRIPT));

const permissionAtom = () => Atom.make(true);

vi.mock(import("../../state/antigravitySwarm"), () => ({
  antigravitySwarmEnvironment: {
    listSwarms: () => listSwarmsAtom(),
    getSwarm: (target: { readonly input: { readonly sessionId?: string } }) => getSwarmAtom(target),
    getSwarmSnapshot: (target: { readonly input: { readonly sessionId?: string } }) =>
      getSwarmAtom(target),
    getAgentTranscript: () => getTranscriptAtom(),
    getAgentTranscriptSnapshot: () => getTranscriptAtom(),
    controlSwarm: {
      permissionAtom: () => permissionAtom(),
    },
  } as never,
}));

vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => async (arg: { readonly input: AntigravitySwarmControlInput }) => {
    dispatchedControls.push(arg.input);
    return {
      _tag: "Success" as const,
      value: {
        dispatched: true,
        threadId: THREAD_ID,
        message: "Dispatched to coordinator (steered).",
      } satisfies AntigravitySwarmControlResult,
    };
  }) as never,
}));

vi.mock(import("../../state/environments"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    usePrimaryEnvironmentId: () => ENV_ID,
  };
});

import { render } from "../../../test/render";
import { useRightPanelStore } from "../../rightPanelStore";
import { SidebarAntigravitySwarms } from "../sidebar/SidebarAntigravitySwarms";
import { AntigravitySwarmPanel } from "./AntigravitySwarmPanel";

function setup(swarms: ReadonlyArray<AntigravitySwarmDetail> = [SWARM_DETAIL, SUBAGENTS_DETAIL]) {
  currentSwarms = swarms;
  dispatchedControls.length = 0;
}

it("renders full swarm viewer across Agents, Board, Graph, Plan tabs and dispatches Antigravity controls", async () => {
  setup();
  const threadRef = scopeThreadRef(ENV_ID, THREAD_ID);
  await using screen = await render(
    <div className="flex h-[760px] w-[960px] flex-col">
      <AntigravitySwarmPanel
        environmentId={ENV_ID}
        threadRef={threadRef}
        initialSessionId={SWARM_DETAIL.sessionId}
        initialMemberId="22222222-2222-4222-8222-222222222222"
      />
    </div>,
  );

  // Agents tab shows live activity and background tasks for builder-1
  await expect.element(screen.getByText("Render complete r03 suite").first()).toBeVisible();
  await expect.element(screen.getByText("Rendering frame 4/8...")).toBeVisible();

  // Switch to Background Tasks sub-tab
  await screen.getByRole("tab", { name: /Tasks/ }).click();
  await expect.element(screen.getByText(/Sample 20\/20/)).toBeVisible();

  // Send direct message to @builder-1
  const directInput = screen.getByPlaceholder("Direct message @builder-1...");
  await userEvent.type(directInput, "Check bell spacing{Enter}");
  expect(dispatchedControls).toContainEqual(
    expect.objectContaining({
      sessionId: SWARM_DETAIL.sessionId,
      action: expect.objectContaining({
        kind: "message_member",
        memberName: "builder-1",
        message: "Check bell spacing",
      }),
    }),
  );

  // Open Add Worker dialog and dispatch add_worker
  await screen.getByRole("button", { name: "Add worker" }).click();
  const dialog = page.getByRole("dialog");
  await userEvent.type(dialog.getByLabelText("Worker name"), "docs");
  await userEvent.type(dialog.getByLabelText("Assignment brief"), "Write architecture docs");
  await dialog.getByRole("button", { name: "Add worker" }).click();
  expect(dispatchedControls).toContainEqual(
    expect.objectContaining({
      action: expect.objectContaining({
        kind: "add_worker",
        name: "docs",
        brief: "Write architecture docs",
      }),
    }),
  );

  // Switch to Board tab, verify posts, New divider, and screenshot entry
  await screen.getByRole("tab", { name: /Board/ }).click();
  await expect.element(screen.getByText("Bell Tower north facade")).toBeVisible();
  await expect.element(screen.getByText("New", { exact: true })).toBeVisible();

  // Switch to Graph tab and verify SVG communication graph & replay controls
  await screen.getByRole("tab", { name: /Graph/ }).click();
  await expect
    .element(screen.getByRole("img", { name: "Swarm communication graph" }))
    .toBeVisible();
  await expect.element(screen.getByRole("slider", { name: "Replay post timeline" })).toBeVisible();

  // Switch to Plan tab and verify workstream card
  await screen.getByRole("tab", { name: /Plan/ }).click();
  await expect.element(screen.getByText("Purdue Mall core")).toBeVisible();
});

it("supports non-swarm Antigravity subagents and external read-only mode gracefully", async () => {
  setup([SUBAGENTS_DETAIL]);
  const threadRef = scopeThreadRef(ENV_ID, THREAD_ID);
  await using screen = await render(
    <div className="flex h-[700px] w-[760px] flex-col">
      <AntigravitySwarmPanel
        environmentId={ENV_ID}
        threadRef={threadRef}
        initialSessionId={SUBAGENTS_DETAIL.sessionId}
      />
    </div>,
  );

  await expect.element(screen.getByText("PurdueKart subagents")).toBeVisible();
  await expect.element(screen.getByText("External · Read only")).toBeVisible();
  await expect.element(screen.getByText("Gemini UI Engineer").first()).toBeVisible();
  await expect.element(screen.getByRole("tab", { name: /Messages/ })).toBeVisible();
});

it("renders live Antigravity swarms in the left sidebar and opens the right-panel viewer on click", async () => {
  setup();
  const threadRef = scopeThreadRef(ENV_ID, THREAD_ID);
  await using screen = await render(
    <div className="w-[280px] bg-sidebar p-2">
      <SidebarAntigravitySwarms activeThreadRef={threadRef} />
    </div>,
  );

  await expect.element(screen.getByText("Antigravity Swarms")).toBeVisible();
  await expect.element(screen.getByText("Purdue Campus 10/10 Swarm")).toBeVisible();

  // Expand inline mini-roster and click builder-1
  await screen.getByRole("button", { name: "Expand swarm agents" }).first().click();
  const builderRow = screen.getByRole("button", { name: /@builder-1/ }).last();
  await expect.element(builderRow).toBeVisible();
  await builderRow.click();

  const panelState = useRightPanelStore.getState().byThreadKey[`${ENV_ID}:${THREAD_ID}`];
  expect(panelState?.isOpen).toBe(true);
  expect(panelState?.activeSurfaceId).toBe("antigravity-swarm");
});
