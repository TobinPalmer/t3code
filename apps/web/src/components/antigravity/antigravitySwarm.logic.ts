import type {
  AntigravitySwarmBoardPost,
  AntigravitySwarmDetail,
  AntigravitySwarmMember,
  AntigravitySwarmMemberStatus,
} from "@t3tools/contracts";

import { msg } from "gt-react";
import { m, type MessageResolver } from "../../i18n/messages";

export type SwarmMemberStatusFilter = "all" | "active" | "waiting" | "retired";
export type SwarmMemberGroupMode = "status" | "plan";

export interface SwarmMemberGroup {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly members: ReadonlyArray<AntigravitySwarmMember>;
  readonly collapsible: boolean;
  readonly defaultCollapsed: boolean;
}

export interface SwarmGraphNode {
  readonly id: string;
  readonly label: string;
  readonly role: AntigravitySwarmMember["role"];
  readonly status: AntigravitySwarmMemberStatus;
  readonly conversationId: string;
  readonly model: string | null;
  readonly postCount: number;
  readonly mentionCount: number;
}

export interface SwarmGraphEdge {
  readonly from: string;
  readonly to: string;
  readonly count: number;
  readonly lastSeq: number;
}

export interface SwarmMentionGraph {
  readonly nodes: ReadonlyArray<SwarmGraphNode>;
  readonly edges: ReadonlyArray<SwarmGraphEdge>;
  readonly activePost: AntigravitySwarmBoardPost | null;
}

export function isMemberRetired(status: AntigravitySwarmMemberStatus): boolean {
  return status === "killed" || status === "stopped";
}

/** Expands a board @mention token (e.g. `@all`, `@builder`, `@builder-1`) to matching roster members. */
export function resolveMentionTargets(
  mention: string,
  members: ReadonlyArray<Pick<AntigravitySwarmMember, "name" | "role">>,
  sender: string,
): ReadonlyArray<string> {
  const token = mention.replace(/^@/, "").trim().toLowerCase();
  if (token.length === 0) return [];
  if (token === "all") {
    return members.filter((m) => m.name !== sender).map((m) => m.name);
  }
  const exact = members.find((m) => m.name.toLowerCase() === token);
  if (exact !== undefined) return [exact.name];
  // Group prefix match: e.g. `@builder` matches `builder-1`, `builder-2`, ...
  const prefix = `${token}-`;
  const groupMatches = members
    .filter((m) => m.name.toLowerCase().startsWith(prefix))
    .map((m) => m.name);
  return groupMatches;
}

export function filterSwarmMembers(
  members: ReadonlyArray<AntigravitySwarmMember>,
  query: string,
  statusFilter: SwarmMemberStatusFilter,
): ReadonlyArray<AntigravitySwarmMember> {
  const normalizedQuery = query.trim().toLowerCase();
  return members.filter((member) => {
    if (statusFilter === "active" && member.status !== "working") return false;
    if (statusFilter === "waiting" && member.status !== "waiting") return false;
    if (statusFilter === "retired" && !isMemberRetired(member.status)) return false;
    if (normalizedQuery.length === 0) return true;
    const haystack = [
      member.name,
      member.role,
      member.typeName ?? "",
      member.model ?? "",
      member.taskDescription ?? "",
      member.currentActivity?.summary ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export function groupSwarmMembers(
  detail: Pick<AntigravitySwarmDetail, "kind" | "plan">,
  members: ReadonlyArray<AntigravitySwarmMember>,
  mode: SwarmMemberGroupMode,
  resolve: MessageResolver = m,
): ReadonlyArray<SwarmMemberGroup> {
  if (mode === "plan" && detail.plan !== null && detail.plan.threads.length > 0) {
    const byName = new Map(members.map((m) => [m.name, m]));
    const assigned = new Set<string>();
    const groups: Array<SwarmMemberGroup> = [];

    const coordinators = members.filter((m) => m.role === "coordinator");
    if (coordinators.length > 0) {
      for (const m of coordinators) assigned.add(m.name);
      groups.push({
        id: "coordinator",
        title: detail.kind === "swarm" ? resolve(msg("Coordinator")) : resolve(msg("Parent")),
        subtitle: null,
        members: coordinators,
        collapsible: false,
        defaultCollapsed: false,
      });
    }

    for (const thread of detail.plan.threads) {
      const threadMembers = thread.tasks
        .map((taskName) => byName.get(taskName))
        .filter((m): m is AntigravitySwarmMember => m !== undefined);
      for (const m of threadMembers) assigned.add(m.name);
      if (threadMembers.length > 0) {
        groups.push({
          id: `plan:${thread.id}`,
          title: thread.title,
          subtitle: thread.goal || null,
          members: threadMembers,
          collapsible: true,
          defaultCollapsed: false,
        });
      }
    }

    const unassigned = members.filter((m) => !assigned.has(m.name));
    if (unassigned.length > 0) {
      groups.push({
        id: "other",
        title: resolve(msg("Other agents")),
        subtitle: null,
        members: unassigned,
        collapsible: true,
        defaultCollapsed: false,
      });
    }
    return groups;
  }

  const coordinators = members.filter((m) => m.role === "coordinator");
  const active = members.filter((m) => m.role !== "coordinator" && m.status === "working");
  const waiting = members.filter((m) => m.role !== "coordinator" && m.status === "waiting");
  const retired = members.filter((m) => m.role !== "coordinator" && isMemberRetired(m.status));

  const groups: Array<SwarmMemberGroup> = [];
  if (coordinators.length > 0) {
    groups.push({
      id: "coordinator",
      title: detail.kind === "swarm" ? resolve(msg("Coordinator")) : resolve(msg("Parent")),
      subtitle: null,
      members: coordinators,
      collapsible: false,
      defaultCollapsed: false,
    });
  }
  if (active.length > 0) {
    groups.push({
      id: "active",
      title: resolve(msg({ context: "swarm member group" })`Active`),
      subtitle: null,
      members: active,
      collapsible: false,
      defaultCollapsed: false,
    });
  }
  if (waiting.length > 0) {
    groups.push({
      id: "waiting",
      title: resolve(msg("Standing by")),
      subtitle: null,
      members: waiting,
      collapsible: false,
      defaultCollapsed: false,
    });
  }
  if (retired.length > 0) {
    groups.push({
      id: "retired",
      title: resolve(msg({ context: "swarm member group" })`Retired`),
      subtitle: null,
      members: retired,
      collapsible: true,
      defaultCollapsed: true,
    });
  }
  return groups;
}

export function filterBoardPosts(
  posts: ReadonlyArray<AntigravitySwarmBoardPost>,
  members: ReadonlyArray<Pick<AntigravitySwarmMember, "name" | "role">>,
  options: {
    readonly query: string;
    readonly fromAgent: string | null;
    readonly toAgent: string | null;
  },
): ReadonlyArray<AntigravitySwarmBoardPost> {
  const normalizedQuery = options.query.trim().toLowerCase().replace(/^@/, "");
  return posts.filter((post) => {
    if (options.fromAgent !== null && post.agent !== options.fromAgent) return false;
    if (options.toAgent !== null) {
      const resolved = post.mentions.flatMap((mention) =>
        resolveMentionTargets(mention, members, post.agent),
      );
      if (!resolved.includes(options.toAgent)) return false;
    }
    if (normalizedQuery.length === 0) return true;
    const mentionTokens = post.mentions.map((m) => `@${m} ${m}`).join(" ");
    const haystack = `@${post.agent} ${post.agent} ${post.text} ${mentionTokens}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

/** Computes the directed @mention (or parent->subagent delegation) graph up to `throughSeq`. */
export function buildSwarmMentionGraph(
  detail: Pick<AntigravitySwarmDetail, "kind" | "members" | "board">,
  throughSeq: number | null,
): SwarmMentionGraph {
  const posts =
    throughSeq === null ? detail.board : detail.board.filter((post) => post.seq <= throughSeq);
  const activePost = posts[posts.length - 1] ?? null;

  const postCountByAgent = new Map<string, number>();
  const mentionCountByAgent = new Map<string, number>();
  const edgeMap = new Map<string, { from: string; to: string; count: number; lastSeq: number }>();

  const memberNames = new Set(detail.members.map((m) => m.name));

  for (const post of posts) {
    postCountByAgent.set(post.agent, (postCountByAgent.get(post.agent) ?? 0) + 1);
    const targets = new Set<string>();
    for (const mention of post.mentions) {
      for (const target of resolveMentionTargets(mention, detail.members, post.agent)) {
        if (target !== post.agent && memberNames.has(target)) {
          targets.add(target);
        }
      }
    }
    for (const target of targets) {
      mentionCountByAgent.set(target, (mentionCountByAgent.get(target) ?? 0) + 1);
      const key = `${post.agent}->${target}`;
      const existing = edgeMap.get(key);
      if (existing === undefined) {
        edgeMap.set(key, { from: post.agent, to: target, count: 1, lastSeq: post.seq });
      } else {
        existing.count += 1;
        if (post.seq > existing.lastSeq) existing.lastSeq = post.seq;
      }
    }
  }

  // For non-swarm subagents with no board messages, show parent -> subagent delegation edges.
  if (detail.kind === "subagents" && edgeMap.size === 0) {
    const parent = detail.members.find((m) => m.role === "coordinator");
    if (parent !== undefined) {
      for (const member of detail.members) {
        if (member.name === parent.name) continue;
        edgeMap.set(`${parent.name}->${member.name}`, {
          from: parent.name,
          to: member.name,
          count: 1,
          lastSeq: 0,
        });
      }
    }
  }

  const nodes: Array<SwarmGraphNode> = detail.members.map((member) => ({
    id: member.name,
    label: member.role === "subagent" ? member.name : `@${member.name}`,
    role: member.role,
    status: member.status,
    conversationId: member.conversationId,
    model: member.model,
    postCount: postCountByAgent.get(member.name) ?? 0,
    mentionCount: mentionCountByAgent.get(member.name) ?? 0,
  }));

  return {
    nodes,
    edges: [...edgeMap.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from)),
    activePost,
  };
}

export function formatCompactModelName(model: string | null | undefined): string {
  if (!model) return "";
  return model
    .replace(/^gemini-/, "Gemini ")
    .replace(/^claude-/, "Claude ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatCompactTokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return String(count);
}

export function formatCompactTimestamp(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return "";
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  // Normalize nanosecond ISO strings (e.g. 2026-12-07T07:44:13.201791161Z) for JS Date parsing.
  const normalized = trimmed.replace(/(\.\d{3})\d+(Z|[+-]\d{2}:\d{2})$/, "$1$2");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return trimmed;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
