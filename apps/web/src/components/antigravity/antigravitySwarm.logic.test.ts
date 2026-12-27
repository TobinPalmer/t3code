import type {
  AntigravitySwarmBoardPost,
  AntigravitySwarmDetail,
  AntigravitySwarmMember,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  buildSwarmMentionGraph,
  filterBoardPosts,
  filterSwarmMembers,
  formatCompactModelName,
  formatCompactTokens,
  groupSwarmMembers,
  resolveMentionTargets,
} from "./antigravitySwarm.logic";

const makeMember = (overrides: Partial<AntigravitySwarmMember>): AntigravitySwarmMember => ({
  name: "builder-1",
  conversationId: "conv-1",
  role: "worker",
  typeName: "worker",
  status: "working",
  model: "gemini-4-neon-high",
  desiredModel: "gemini-4-neon-high",
  workspaceMode: "inherit",
  workspacePaths: [],
  taskDescription: "Build Bell Tower",
  threadGroupId: "t-core",
  lastReadSeq: 2,
  waitSince: null,
  lastPostSeq: 2,
  lastActivityAt: "2026-12-07T05:10:00Z",
  currentActivity: {
    summary: "edit_file: bell_tower.py",
    toolName: "edit_file",
    toolSummary: "bell_tower.py",
    stepStatus: "RUNNING",
    runningTaskCount: 1,
  },
  tokenUsage: { inputTokens: 1200, cacheReadTokens: 800, outputTokens: 200 },
  linkedChildThreadId: null,
  ...overrides,
});

const SAMPLE_MEMBERS: ReadonlyArray<AntigravitySwarmMember> = [
  makeMember({
    name: "coordinator",
    conversationId: "root",
    role: "coordinator",
    status: "waiting",
  }),
  makeMember({ name: "builder-1", conversationId: "b1", status: "working" }),
  makeMember({ name: "builder-2", conversationId: "b2", status: "waiting" }),
  makeMember({ name: "verifier-1", conversationId: "v1", status: "waiting" }),
  makeMember({ name: "old-agent", conversationId: "k1", status: "killed" }),
];

const SAMPLE_BOARD: ReadonlyArray<AntigravitySwarmBoardPost> = [
  {
    seq: 1,
    agent: "coordinator",
    text: "@builder Build your modules and ping @verifier-1",
    time: "2026-12-06 21:00:00",
    kind: "brief",
    mentions: ["builder", "verifier-1"],
    screenshots: [],
  },
  {
    seq: 2,
    agent: "builder-1",
    text: "@verifier-1 ready for review",
    time: "2026-12-06 21:10:00",
    kind: null,
    mentions: ["verifier-1"],
    screenshots: [],
  },
  {
    seq: 3,
    agent: "verifier-1",
    text: "@all Verified 10/10!",
    time: "2026-12-06 21:20:00",
    kind: null,
    mentions: ["all"],
    screenshots: [],
  },
];

describe("antigravitySwarm.logic", () => {
  it("expands @group and @all mentions accurately", () => {
    expect(resolveMentionTargets("builder", SAMPLE_MEMBERS, "coordinator")).toEqual([
      "builder-1",
      "builder-2",
    ]);
    expect(resolveMentionTargets("@verifier-1", SAMPLE_MEMBERS, "builder-1")).toEqual([
      "verifier-1",
    ]);
    expect(resolveMentionTargets("all", SAMPLE_MEMBERS, "verifier-1")).toEqual([
      "coordinator",
      "builder-1",
      "builder-2",
      "old-agent",
    ]);
  });

  it("filters and groups members by status or plan workstreams", () => {
    expect(filterSwarmMembers(SAMPLE_MEMBERS, "", "active").map((m) => m.name)).toEqual([
      "builder-1",
    ]);
    expect(filterSwarmMembers(SAMPLE_MEMBERS, "", "retired").map((m) => m.name)).toEqual([
      "old-agent",
    ]);
    expect(filterSwarmMembers(SAMPLE_MEMBERS, "bell_tower", "all").length).toBeGreaterThan(0);

    const detail: Pick<AntigravitySwarmDetail, "kind" | "plan"> = {
      kind: "swarm",
      plan: {
        goalTitle: "Campus upgrade",
        goalLine: "Build all",
        threads: [
          {
            id: "t-core",
            title: "Core",
            goal: "Core buildings",
            tasks: ["builder-1", "verifier-1"],
          },
        ],
      },
    };
    const byStatus = groupSwarmMembers(detail, SAMPLE_MEMBERS, "status");
    expect(byStatus.map((g) => g.id)).toEqual(["coordinator", "active", "waiting", "retired"]);
    expect(byStatus.find((g) => g.id === "retired")?.defaultCollapsed).toBe(true);

    const byPlan = groupSwarmMembers(detail, SAMPLE_MEMBERS, "plan");
    expect(byPlan.map((g) => g.id)).toEqual(["coordinator", "plan:t-core", "other"]);
  });

  it("filters board posts by sender, resolved recipient, and query", () => {
    expect(
      filterBoardPosts(SAMPLE_BOARD, SAMPLE_MEMBERS, {
        query: "",
        fromAgent: "builder-1",
        toAgent: null,
      }).map((p) => p.seq),
    ).toEqual([2]);

    // Group mention @builder in post #1 should match toAgent: builder-2
    expect(
      filterBoardPosts(SAMPLE_BOARD, SAMPLE_MEMBERS, {
        query: "",
        fromAgent: null,
        toAgent: "builder-2",
      }).map((p) => p.seq),
    ).toEqual([1, 3]);
  });

  it("builds mention graph incrementally for replay and synthesizes delegation edges for subagents", () => {
    const step1 = buildSwarmMentionGraph(
      { kind: "swarm", members: SAMPLE_MEMBERS, board: SAMPLE_BOARD },
      1,
    );
    expect(step1.activePost?.seq).toBe(1);
    expect(step1.edges.map((e) => `${e.from}->${e.to}`)).toEqual([
      "coordinator->builder-1",
      "coordinator->builder-2",
      "coordinator->verifier-1",
    ]);

    const full = buildSwarmMentionGraph(
      { kind: "swarm", members: SAMPLE_MEMBERS, board: SAMPLE_BOARD },
      null,
    );
    expect(full.activePost?.seq).toBe(3);
    expect(full.edges.some((e) => e.from === "builder-1" && e.to === "verifier-1")).toBe(true);

    const subagentGraph = buildSwarmMentionGraph(
      {
        kind: "subagents",
        members: [
          makeMember({ name: "parent", role: "coordinator" }),
          makeMember({ name: "Gemini UI Engineer", role: "subagent" }),
        ],
        board: [],
      },
      null,
    );
    expect(subagentGraph.edges).toEqual([
      { from: "parent", to: "Gemini UI Engineer", count: 1, lastSeq: 0 },
    ]);
  });

  it("formats model names and token counts cleanly", () => {
    expect(formatCompactModelName("gemini-4-neon-high")).toBe("Gemini 4 Neon High");
    expect(formatCompactTokens(450)).toBe("450");
    expect(formatCompactTokens(12_500)).toBe("12.5k");
    expect(formatCompactTokens(1_400_000)).toBe("1.4M");
  });
});
