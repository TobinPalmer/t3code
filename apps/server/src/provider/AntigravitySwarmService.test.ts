// @effect-diagnostics nodeBuiltinImport:off -- Creates isolated temporary Antigravity brain fixtures.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import {
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
  type AntigravitySwarmControlAction,
} from "@t3tools/contracts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { describe, expect, it } from "@effect/vitest";

import * as ServerConfig from "../config.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "./ProviderRegistry.ts";
import * as AntigravitySwarmService from "./AntigravitySwarmService.ts";

const makeTempBrain = async () => {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-ag-swarm-test-"));
  const brainDir = NodePath.join(dir, "brain");
  await NodeFSP.mkdir(brainDir, { recursive: true });
  return { dir, brainDir };
};

async function writeJson(filePath: string, value: unknown) {
  await NodeFSP.mkdir(NodePath.dirname(filePath), { recursive: true });
  await NodeFSP.writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

async function writeText(filePath: string, content: string) {
  await NodeFSP.mkdir(NodePath.dirname(filePath), { recursive: true });
  await NodeFSP.writeFile(filePath, content, "utf8");
}

describe("AntigravitySwarmService", () => {
  it("extracts board mentions and screenshot lines accurately", () => {
    const text = [
      "@builder-1 and @verifier-1 please check (@committer) and @all!",
      "Screenshot: /abs/path/hero.png | Exterior north facade updated",
      "Screenshot: /abs/path/interior.png",
    ].join("\n");
    expect(AntigravitySwarmService.extractBoardMentions(text)).toEqual([
      "builder-1",
      "verifier-1",
      "committer",
      "all",
    ]);
    expect(AntigravitySwarmService.extractBoardScreenshots(text)).toEqual([
      { path: "/abs/path/hero.png", caption: "Exterior north facade updated" },
      { path: "/abs/path/interior.png", caption: "" },
    ]);
  });

  it("builds accurate control prompts for every swarm and subagent action", () => {
    const cases: ReadonlyArray<{
      readonly action: AntigravitySwarmControlAction;
      readonly kind: "swarm" | "subagents";
      readonly includes: ReadonlyArray<string>;
    }> = [
      {
        action: {
          kind: "message_member",
          memberName: "builder-1",
          message: "Check window alignment",
        },
        kind: "swarm",
        includes: ["@builder-1", "send_message", "Check window alignment"],
      },
      {
        action: {
          kind: "message_member",
          memberName: "Gemini UI Engineer",
          conversationId: "conv-ui-1",
          message: "Use semantic tokens",
        },
        kind: "subagents",
        includes: ["Gemini UI Engineer", "conv-ui-1", "Use semantic tokens"],
      },
      {
        action: { kind: "post_board", target: "verifier-1", message: "Ready for re-review" },
        kind: "swarm",
        includes: ["post_message", "@verifier-1 Ready for re-review"],
      },
      {
        action: { kind: "kill_member", memberName: "builder-2" },
        kind: "swarm",
        includes: ['action="kill"', 'name="builder-2"'],
      },
      {
        action: { kind: "kill_member", memberName: "Luna Auditor", conversationId: "conv-auditor" },
        kind: "subagents",
        includes: ["manage_subagents", "conv-auditor"],
      },
      {
        action: {
          kind: "switch_model",
          memberName: "builder-1",
          model: "gemini-4-neon-high",
          reason: "Need stronger reasoning",
        },
        kind: "swarm",
        includes: ['action="model"', 'name="builder-1"', 'model="gemini-4-neon-high"'],
      },
      {
        action: {
          kind: "add_worker",
          name: "docs",
          brief: "Update user docs",
          model: "gemini-4-carbon-medium",
          workspace: "share",
          count: 2,
        },
        kind: "swarm",
        includes: ['action="add"', 'name="docs"', 'workspace="share"', "n=2", "Update user docs"],
      },
      {
        action: { kind: "rename_swarm", title: "Release prep swarm" },
        kind: "swarm",
        includes: ['action="title"', 'title="Release prep swarm"'],
      },
      {
        action: { kind: "request_status" },
        kind: "swarm",
        includes: ['action="status"'],
      },
    ];
    for (const entry of cases) {
      const prompt = AntigravitySwarmService.buildSwarmControlPrompt(entry.action, entry.kind);
      for (const expected of entry.includes) {
        expect(prompt).toContain(expected);
      }
    }
  });

  it.live(
    "discovers swarms and subagent sessions, reads live transcripts and tasks, and dispatches controls",
    () =>
      Effect.gen(function* () {
        const { dir, brainDir } = yield* Effect.promise(makeTempBrain);

        yield* Effect.ensuring(
          Effect.gen(function* () {
            const swarmRootId = "11111111-1111-4111-8111-111111111111";
            const worker1Id = "22222222-2222-4222-8222-222222222222";
            const worker2Id = "33333333-3333-4333-8333-333333333333";
            const killedId = "44444444-4444-4444-8444-444444444444";

            yield* Effect.promise(async () => {
              await writeJson(
                NodePath.join(brainDir, swarmRootId, ".system_generated", "swarm", "swarm.json"),
                {
                  version: 1,
                  backend: "local",
                  swarm_id: swarmRootId,
                  created_at: "2026-12-07T05:00:00Z",
                },
              );
              await writeJson(
                NodePath.join(brainDir, swarmRootId, ".system_generated", "swarm", "members.json"),
                {
                  title: "Campus build swarm",
                  members: {
                    coordinator: {
                      conversation_id: swarmRootId,
                      role: "coordinator",
                      desired_state: "RUNNING",
                      applied_model: "gemini-4-neon-high",
                      workspace_mode: "inherit",
                      phase: "RUNNING",
                      wake_mode: "mentions",
                      last_read_seq: 2,
                      killed: false,
                    },
                    "builder-1": {
                      conversation_id: worker1Id,
                      role: "worker",
                      desired_state: "RUNNING",
                      applied_model: "gemini-4-neon-high",
                      workspace_mode: "share",
                      phase: "RUNNING",
                      wake_mode: "working",
                      last_read_seq: 1,
                      killed: false,
                    },
                    "verifier-1": {
                      conversation_id: worker2Id,
                      role: "worker",
                      desired_state: "RUNNING",
                      applied_model: "gemini-4-carbon-high",
                      workspace_mode: "inherit",
                      phase: "RUNNING",
                      wake_mode: "mentions",
                      last_read_seq: 2,
                      killed: false,
                    },
                    "old-worker": {
                      conversation_id: killedId,
                      role: "worker",
                      desired_state: "KILLED",
                      applied_model: "gemini-4-neon-high",
                      workspace_mode: "inherit",
                      phase: "KILLED",
                      wake_mode: "mentions",
                      killed: true,
                    },
                  },
                },
              );
              await writeJson(
                NodePath.join(brainDir, swarmRootId, ".system_generated", "swarm", "plan.json"),
                {
                  goal: { title: "Campus build", line: "Build and verify all modules" },
                  tasks: {
                    "builder-1": "Build Bell Tower",
                    "verifier-1": "Verify Bell Tower",
                  },
                  threads: [
                    {
                      id: "t-core",
                      title: "Core track",
                      goal: "Complete Bell Tower",
                      tasks: ["builder-1", "verifier-1"],
                    },
                  ],
                },
              );
              await writeText(
                NodePath.join(brainDir, swarmRootId, ".system_generated", "swarm", "board.jsonl"),
                [
                  JSON.stringify({
                    seq: 1,
                    agent: "coordinator",
                    text: "@builder-1 build the Bell Tower and ping @verifier-1",
                    time: "2026-12-06 21:00:00",
                    kind: "brief",
                  }),
                  JSON.stringify({
                    seq: 2,
                    agent: "builder-1",
                    text: "@verifier-1 Ready for grading\nScreenshot: /tmp/bell.png | North elevation",
                    time: "2026-12-06 21:10:00",
                  }),
                ].join("\n") + "\n",
              );
              await writeText(
                NodePath.join(brainDir, worker1Id, ".system_generated", "logs", "transcript.jsonl"),
                [
                  JSON.stringify({
                    step_index: 1,
                    source: "MODEL",
                    type: "PLANNER_RESPONSE",
                    status: "DONE",
                    created_at: "2026-12-07T05:05:00Z",
                    model: "gemini-4-neon-high",
                    input_tokens: 1200,
                    cache_read_tokens: 400,
                    output_tokens: 150,
                    thinking: "**Rendering Bell Tower**\n\nLaunching render script now.",
                    tool_calls: [
                      {
                        name: "run_command",
                        args: {
                          CommandLine: '"blender --background"',
                          toolSummary: '"Render Bell Tower views"',
                        },
                      },
                    ],
                  }),
                  JSON.stringify({
                    step_index: 2,
                    source: "MODEL",
                    type: "GENERIC",
                    status: "RUNNING",
                    created_at: "2026-12-07T05:06:00Z",
                    content: "Rendering frame 1/8...",
                  }),
                ].join("\n") + "\n",
              );
              await writeText(
                NodePath.join(brainDir, worker1Id, ".system_generated", "tasks", "task-15.log"),
                "Sample 10/20\nSample 20/20\n",
              );
            });

            // Non-swarm subagents session
            const subParentId = "55555555-5555-4555-8555-555555555555";
            const subChildId = "66666666-6666-4666-8666-666666666666";
            yield* Effect.promise(async () => {
              await writeJson(
                NodePath.join(
                  brainDir,
                  subParentId,
                  ".system_generated",
                  "subagents",
                  `${subChildId}.json`,
                ),
                {
                  conversationId: subChildId,
                  subagentDescriptor: { typeName: "self", role: "Gemini UI Engineer" },
                  state: "SUBAGENT_STATE_ALIVE",
                  workspaceUris: [
                    "file:///home/tobin/.gemini/antigravity-cli/worktrees/abc/subagent-ui-PurdueKart",
                  ],
                },
              );
              await writeText(
                NodePath.join(
                  brainDir,
                  subChildId,
                  ".system_generated",
                  "logs",
                  "transcript.jsonl",
                ),
                JSON.stringify({
                  step_index: 0,
                  source: "MODEL",
                  type: "PLANNER_RESPONSE",
                  status: "DONE",
                  created_at: "2026-12-07T05:07:00Z",
                  model: "gemini-4-neon-high",
                  thinking: "**Inspecting HUD**",
                  tool_calls: [{ name: "read_file", args: { Path: '"/repo/hud.tsx"' } }],
                }) + "\n",
              );
            });

            const linkedThreadId = ThreadId.make("thread-swarm-1");
            const linkedProjectId = ProjectId.make("proj-1");
            const linkedChildThreadId = ThreadId.make("thread-child-1");
            const sentMessages: Array<{ threadId: ThreadId; text: string }> = [];

            const testLayer = AntigravitySwarmService.layer.pipe(
              Layer.provide(
                Layer.succeed(ServerConfig.ServerConfig, {
                  stateDir: dir,
                } as ServerConfig.ServerConfig["Service"]),
              ),
              Layer.provide(
                Layer.mock(ProviderRegistry.ProviderRegistry)({
                  getProviders: Effect.succeed([
                    {
                      instanceId: ProviderInstanceId.make("antigravity"),
                      driver: ProviderDriverKind.make("antigravity"),
                      models: [
                        { slug: "gemini-4-neon-high", name: "Gemini 4 Neon (High)" },
                        { slug: "gemini-4-carbon-high", name: "Gemini 4 Carbon (High)" },
                      ],
                    } as never,
                  ]),
                }),
              ),
              Layer.provide(
                Layer.mock(ThreadManagement.ThreadManagementService)({
                  getShellSnapshot: () =>
                    Effect.succeed({
                      threads: [
                        {
                          id: linkedThreadId,
                          projectId: linkedProjectId,
                          title: "Campus build thread",
                          lineage: { relationshipToParent: null },
                          modelSelection: {
                            instanceId: ProviderInstanceId.make("antigravity"),
                            model: "gemini-4-neon-high",
                          },
                        },
                      ],
                    } as never),
                  getThreadRecords: () =>
                    Effect.succeed({
                      thread: {
                        id: linkedThreadId,
                        projectId: linkedProjectId,
                        title: "Campus build thread",
                      },
                      providerThreads: [
                        {
                          nativeThreadRef: {
                            driver: ProviderDriverKind.make("antigravity"),
                            nativeId: swarmRootId,
                          },
                        },
                      ],
                      attempts: [],
                      runs: [],
                      subagents: [
                        {
                          nativeTaskRef: { nativeId: `swarm:${worker1Id}` },
                          childThreadId: linkedChildThreadId,
                        },
                      ],
                    } as never),
                  getThreadShell: (threadId) =>
                    Effect.succeed(
                      threadId === linkedThreadId
                        ? ({ id: linkedThreadId, projectId: linkedProjectId } as never)
                        : null,
                    ),
                  sendToThread: (input) => {
                    sentMessages.push({ threadId: input.threadId, text: input.text });
                    return Effect.succeed({ delivery: "steered" } as never);
                  },
                }),
              ),
              Layer.provide(NodeCrypto.layer),
            );
            const configLayer = ConfigProvider.layer(
              ConfigProvider.fromEnv({ env: { T3CODE_ANTIGRAVITY_BRAIN_DIRS: brainDir } }),
            );

            const result = yield* Effect.gen(function* () {
              const service = yield* AntigravitySwarmService.AntigravitySwarmService;
              const listed = yield* service.listSwarms();
              const detail = yield* service.getSwarm({ sessionId: swarmRootId });
              const byThread = yield* service.getSwarm({ threadId: linkedThreadId });
              const transcript = yield* service.getSwarmAgentTranscript({
                sessionId: swarmRootId,
                memberConversationId: worker1Id,
              });
              const unrelatedTranscript = yield* service.getSwarmAgentTranscript({
                sessionId: swarmRootId,
                memberConversationId: subChildId,
              });
              const controlRes = yield* service.controlSwarm({
                sessionId: swarmRootId,
                action: {
                  kind: "message_member",
                  memberName: "builder-1",
                  conversationId: worker1Id,
                  message: "Prioritize the clock faces",
                },
              });
              const externalWithUnrelatedThread = yield* service.getSwarm({
                sessionId: subParentId,
                threadId: linkedThreadId,
              });
              const externalControlErr = yield* Effect.flip(
                service.controlSwarm({
                  sessionId: subParentId,
                  threadId: linkedThreadId,
                  action: { kind: "request_status" },
                }),
              );
              return {
                listed,
                detail,
                byThread,
                transcript,
                unrelatedTranscript,
                controlRes,
                externalWithUnrelatedThread,
                externalControlErr,
              };
            }).pipe(Effect.provide(Layer.merge(testLayer, configLayer)));

            expect(result.listed.swarms).toHaveLength(2);
            const swarmSummary = result.listed.swarms.find((s) => s.sessionId === swarmRootId);
            const subSummary = result.listed.swarms.find((s) => s.sessionId === subParentId);
            expect(swarmSummary).toBeDefined();
            expect(swarmSummary?.kind).toBe("swarm");
            expect(swarmSummary?.activeCount).toBe(1);
            expect(swarmSummary?.waitingCount).toBe(2);
            expect(swarmSummary?.retiredCount).toBe(1);
            expect(swarmSummary?.canControl).toBe(true);
            expect(swarmSummary?.linkedThreadId).toBe(linkedThreadId);
            expect(subSummary?.kind).toBe("subagents");
            expect(subSummary?.canControl).toBe(false);

            expect(result.detail.swarm?.title).toBe("Campus build swarm");
            expect(result.detail.swarm?.plan?.threads).toHaveLength(1);
            expect(result.detail.swarm?.board).toHaveLength(2);
            expect(result.detail.swarm?.board[1]?.screenshots).toHaveLength(1);
            const builder1 = result.detail.swarm?.members.find((m) => m.name === "builder-1");
            expect(builder1?.status).toBe("working");
            expect(builder1?.linkedChildThreadId).toBe(linkedChildThreadId);
            expect(builder1?.currentActivity?.summary).toBe("run_command: Render Bell Tower views");
            expect(builder1?.tokenUsage).toEqual({
              inputTokens: 1200,
              cacheReadTokens: 400,
              outputTokens: 150,
            });

            expect(result.byThread.swarm?.sessionId).toBe(swarmRootId);

            expect(result.transcript.steps).toHaveLength(2);
            expect(result.transcript.backgroundTasks).toHaveLength(1);
            expect(result.transcript.backgroundTasks[0]?.taskId).toBe("task-15");
            expect(result.transcript.backgroundTasks[0]?.logTail).toContain("Sample 20/20");

            expect(result.unrelatedTranscript.steps).toHaveLength(0);

            expect(result.controlRes.dispatched).toBe(true);
            expect(sentMessages).toHaveLength(1);
            expect(sentMessages[0]?.threadId).toBe(linkedThreadId);
            expect(sentMessages[0]?.text).toContain("Prioritize the clock faces");
            expect(result.externalWithUnrelatedThread.swarm?.canControl).toBe(false);
            expect(result.externalWithUnrelatedThread.swarm?.linkedThreadId).toBeNull();
            expect(result.externalControlErr.detail).toContain("read-only");
          }),
          Effect.promise(async () => {
            await NodeFSP.rm(dir, { recursive: true, force: true });
          }),
        );
      }),
  );
});
