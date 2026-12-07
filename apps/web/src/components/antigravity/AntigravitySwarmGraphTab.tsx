import type { AntigravitySwarmDetail, AntigravitySwarmMemberStatus } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon, RadioIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { buildSwarmMentionGraph, formatCompactTimestamp } from "./antigravitySwarm.logic";

const VIEWBOX_WIDTH = 640;
const BASE_VIEWBOX_HEIGHT = 400;
const CENTER_X = VIEWBOX_WIDTH / 2;
const CENTER_Y = BASE_VIEWBOX_HEIGHT / 2;
const PILL_HEIGHT = 30;
const GRID_COLUMNS = 3;
const GRID_COL_CENTERS = [112, 320, 528] as const;
const GRID_START_Y = 128;
const GRID_ROW_STEP = 64;

function nodeFillClass(status: AntigravitySwarmMemberStatus): string {
  switch (status) {
    case "working":
      return "fill-info/15 stroke-info";
    case "waiting":
      return "fill-card stroke-border";
    case "stopped":
    case "killed":
      return "fill-muted/50 stroke-border/60";
  }
}

function statusDotFillClass(status: AntigravitySwarmMemberStatus): string {
  switch (status) {
    case "working":
      return "fill-info";
    case "waiting":
      return "fill-success";
    case "stopped":
    case "killed":
      return "fill-muted-foreground/50";
  }
}

interface PositionedNode {
  readonly id: string;
  readonly label: string;
  readonly role: "coordinator" | "worker" | "subagent";
  readonly status: AntigravitySwarmMemberStatus;
  readonly conversationId: string;
  readonly postCount: number;
  readonly mentionCount: number;
  readonly x: number;
  readonly y: number;
}

interface GraphLayout {
  readonly nodes: ReadonlyArray<PositionedNode>;
  readonly viewBoxHeight: number;
  readonly isGrid: boolean;
}

function layoutNodes(nodes: ReturnType<typeof buildSwarmMentionGraph>["nodes"]): GraphLayout {
  if (nodes.length === 0) {
    return { nodes: [], viewBoxHeight: BASE_VIEWBOX_HEIGHT, isGrid: false };
  }
  const coordinator = nodes.find((n) => n.role === "coordinator");
  const others = nodes.filter((n) => n !== coordinator);
  const positioned: Array<PositionedNode> = [];

  if (others.length <= 6 && coordinator !== undefined) {
    positioned.push({
      ...coordinator,
      x: CENTER_X,
      y: CENTER_Y,
    });
    if (others.length > 0) {
      const radiusX = 215;
      const radiusY = 142;
      others.forEach((node, index) => {
        const angle = (2 * Math.PI * index) / others.length - Math.PI / 2;
        positioned.push({
          ...node,
          x: CENTER_X + radiusX * Math.cos(angle),
          y: CENTER_Y + radiusY * Math.sin(angle),
        });
      });
    }
    return { nodes: positioned, viewBoxHeight: BASE_VIEWBOX_HEIGHT, isGrid: false };
  }

  // Tiered 3-column grid for 7+ workers: mathematically guarantees >=44px horizontal and >=34px vertical clearance.
  if (coordinator !== undefined) {
    positioned.push({
      ...coordinator,
      x: CENTER_X,
      y: 44,
    });
  }

  const startY = coordinator !== undefined ? GRID_START_Y : 52;
  const rows = Math.ceil(others.length / GRID_COLUMNS);
  others.forEach((node, index) => {
    const row = Math.floor(index / GRID_COLUMNS);
    const col = index % GRID_COLUMNS;
    const itemsInRow = row === rows - 1 ? others.length - row * GRID_COLUMNS : GRID_COLUMNS;
    let x: number;
    if (itemsInRow === 1) {
      x = CENTER_X;
    } else if (itemsInRow === 2) {
      x = col === 0 ? 216 : 424;
    } else {
      x = GRID_COL_CENTERS[col] ?? CENTER_X;
    }
    positioned.push({
      ...node,
      x,
      y: startY + row * GRID_ROW_STEP,
    });
  });

  const viewBoxHeight = Math.max(BASE_VIEWBOX_HEIGHT, startY + rows * GRID_ROW_STEP + 36);
  return { nodes: positioned, viewBoxHeight, isGrid: true };
}

export function AntigravitySwarmGraphTab(props: {
  readonly detail: AntigravitySwarmDetail;
  readonly selectedMemberId: string | null;
  readonly onSelectMember: (conversationId: string) => void;
}) {
  const gt = useGT();
  const maxSeq = props.detail.board[props.detail.board.length - 1]?.seq ?? 0;
  const [replaySeq, setReplaySeq] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const effectiveSeq = replaySeq === null ? null : Math.min(replaySeq, maxSeq);
  const isLive = effectiveSeq === null;
  const graph = buildSwarmMentionGraph(props.detail, effectiveSeq);
  const layout = layoutNodes(graph.nodes);
  const positionedNodes = layout.nodes;
  const nodeById = new Map(positionedNodes.map((node) => [node.id, node]));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advances timeline replay interval while user plays the board graph
  useEffect(() => {
    if (!playing || maxSeq <= 0) return;
    const timer = window.setInterval(() => {
      setReplaySeq((prev) => {
        const next = (prev ?? 0) + 1;
        if (next >= maxSeq) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 1_100);
    return () => window.clearInterval(timer);
  }, [playing, maxSeq]);

  const stepBack = () => {
    setPlaying(false);
    if (maxSeq <= 0) return;
    const current = effectiveSeq ?? maxSeq;
    setReplaySeq(Math.max(1, current - 1));
  };

  const stepForward = () => {
    setPlaying(false);
    if (maxSeq <= 0) return;
    if (effectiveSeq === null) return;
    if (effectiveSeq + 1 >= maxSeq) setReplaySeq(null);
    else setReplaySeq(effectiveSeq + 1);
  };

  const togglePlay = () => {
    if (maxSeq <= 0) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (effectiveSeq === null || effectiveSeq >= maxSeq) {
      setReplaySeq(1);
    }
    setPlaying(true);
  };

  const goLive = () => {
    setPlaying(false);
    setReplaySeq(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
      {maxSeq > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-2.5 py-1.5">
          <div className="flex items-center gap-1">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={playing ? gt`Pause replay` : gt`Play replay`}
              onClick={togglePlay}
            >
              {playing ? <PauseIcon /> : <PlayIcon />}
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Previous post`}
              disabled={effectiveSeq === 1}
              onClick={stepBack}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Next post`}
              disabled={isLive}
              onClick={stepForward}
            >
              <ChevronRightIcon />
            </Button>
            <input
              type="range"
              aria-label={gt`Replay post timeline`}
              min={1}
              max={maxSeq}
              value={effectiveSeq ?? maxSeq}
              onChange={(event) => {
                setPlaying(false);
                const val = Number.parseInt(event.target.value, 10);
                setReplaySeq(val >= maxSeq ? null : val);
              }}
              className="mx-1.5 h-1.5 w-28 accent-primary sm:w-40"
            />
            <span className="font-mono text-xs text-muted-foreground">
              #{effectiveSeq ?? maxSeq}/{maxSeq}
            </span>
          </div>
          <Button size="xs" variant={isLive ? "secondary" : "outline"} onClick={goLive}>
            <RadioIcon className={cn("size-3", isLive && "text-success")} />
            <T>Live</T>
          </Button>
        </div>
      ) : null}

      <div className="relative min-h-[260px] flex-1 overflow-hidden rounded-lg border border-border/70 bg-card/50">
        <ScrollArea className="h-full w-full">
          <svg
            viewBox={`0 0 ${VIEWBOX_WIDTH} ${layout.viewBoxHeight}`}
            className={cn("w-full select-none", layout.isGrid ? "h-auto min-h-full" : "h-full")}
            role="img"
            aria-label={gt`Swarm communication graph`}
          >
            <defs>
              <marker
                id="ag-swarm-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-muted-foreground/70" />
              </marker>
              <marker
                id="ag-swarm-arrow-active"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" className="fill-info" />
              </marker>
            </defs>

            {graph.edges
              .slice()
              .sort((a, b) => {
                const aActive =
                  graph.activePost !== null &&
                  a.lastSeq === graph.activePost.seq &&
                  a.from === graph.activePost.agent;
                const bActive =
                  graph.activePost !== null &&
                  b.lastSeq === graph.activePost.seq &&
                  b.from === graph.activePost.agent;
                return Number(aActive) - Number(bActive);
              })
              .map((edge) => {
                const from = nodeById.get(edge.from);
                const to = nodeById.get(edge.to);
                if (from === undefined || to === undefined) return null;
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const dist = Math.hypot(dx, dy) || 1;
                const pad = layout.isGrid ? 20 : 28;
                const sx = from.x + (dx / dist) * pad;
                const sy = from.y + (dy / dist) * pad;
                const ex = to.x - (dx / dist) * pad;
                const ey = to.y - (dy / dist) * pad;
                const curve = layout.isGrid ? 12 : 16;
                const midX = (sx + ex) / 2 - (dy / dist) * curve;
                const midY = (sy + ey) / 2 + (dx / dist) * curve;
                const isActiveEdge =
                  graph.activePost !== null &&
                  edge.lastSeq === graph.activePost.seq &&
                  edge.from === graph.activePost.agent;
                const strokeWidth = isActiveEdge
                  ? Math.min(3.5, 1.8 + Math.log2(edge.count + 1) * 0.7)
                  : layout.isGrid
                    ? 1.2
                    : Math.min(3.2, 1.2 + Math.log2(edge.count + 1) * 0.8);
                return (
                  <g key={`${edge.from}->${edge.to}`}>
                    <path
                      d={`M ${sx} ${sy} Q ${midX} ${midY} ${ex} ${ey}`}
                      fill="none"
                      strokeWidth={strokeWidth}
                      className={cn(
                        isActiveEdge
                          ? "stroke-info"
                          : layout.isGrid
                            ? "stroke-muted-foreground/25"
                            : "stroke-muted-foreground/45",
                      )}
                      markerEnd={
                        isActiveEdge ? "url(#ag-swarm-arrow-active)" : "url(#ag-swarm-arrow)"
                      }
                    />
                    {isActiveEdge || (!layout.isGrid && edge.count > 1) ? (
                      <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                          x={-11}
                          y={-8}
                          width={22}
                          height={16}
                          rx={8}
                          className="fill-background stroke-border"
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="fill-muted-foreground text-3xs font-medium"
                        >
                          {edge.count}
                        </text>
                      </g>
                    ) : null}
                  </g>
                );
              })}

            {positionedNodes.map((node) => {
              const isSelected = props.selectedMemberId === node.conversationId;
              const maxChars = layout.isGrid ? 19 : 16;
              const truncatedLabel =
                node.label.length > maxChars ? `${node.label.slice(0, maxChars - 1)}…` : node.label;
              const pillWidth = layout.isGrid
                ? Math.max(96, Math.min(164, truncatedLabel.length * 6.8 + 26))
                : Math.max(82, Math.min(132, truncatedLabel.length * 6.8 + 26));
              return (
                <g
                  key={node.conversationId}
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-pointer"
                  onClick={() => props.onSelectMember(node.conversationId)}
                >
                  <rect
                    x={-pillWidth / 2}
                    y={-PILL_HEIGHT / 2}
                    width={pillWidth}
                    height={PILL_HEIGHT}
                    rx={9}
                    strokeWidth={isSelected ? 2 : 1.2}
                    className={cn(nodeFillClass(node.status), isSelected && "stroke-primary")}
                  />
                  <circle
                    cx={-pillWidth / 2 + 12}
                    cy={0}
                    r={3.5}
                    className={statusDotFillClass(node.status)}
                  />
                  <text
                    x={-pillWidth / 2 + 22}
                    y={0}
                    dominantBaseline="central"
                    className="fill-foreground text-2xs font-medium"
                  >
                    {truncatedLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </ScrollArea>

        <div className="pointer-events-none absolute right-2.5 bottom-2.5 flex items-center gap-2 rounded-md border border-border/60 bg-background/85 px-2 py-1 text-2xs text-muted-foreground backdrop-blur-xs">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-info" />
            <T>Active</T>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-success" />
            <T>Waiting</T>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-muted-foreground/50" />
            <T>Retired</T>
          </span>
        </div>
      </div>

      {graph.activePost !== null ? (
        <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Badge size="sm" variant="secondary">
                #{graph.activePost.seq}
              </Badge>
              <span className="font-medium text-foreground">@{graph.activePost.agent}</span>
              {graph.activePost.mentions.length > 0 ? (
                <span className="text-muted-foreground">
                  → {graph.activePost.mentions.map((m) => `@${m}`).join(", ")}
                </span>
              ) : null}
            </div>
            {graph.activePost.time ? (
              <span className="font-mono text-2xs text-muted-foreground">
                {formatCompactTimestamp(graph.activePost.time)}
              </span>
            ) : null}
          </div>
          <p className="line-clamp-2 whitespace-pre-wrap text-muted-foreground">
            {graph.activePost.text}
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          <T>
            Click any agent node to inspect its live transcript. <Var>{graph.nodes.length}</Var>{" "}
            agents shown.
          </T>
        </p>
      )}
    </div>
  );
}
