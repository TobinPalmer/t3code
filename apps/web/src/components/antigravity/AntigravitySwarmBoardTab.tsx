import type {
  AntigravitySwarmBoardPost,
  AntigravitySwarmControlAction,
  AntigravitySwarmDetail,
  AntigravitySwarmMember,
} from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import {
  ArrowDownToLineIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  ImageIcon,
  SearchIcon,
  SendHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { toastManager } from "../ui/toast";
import { filterBoardPosts, formatCompactTimestamp } from "./antigravitySwarm.logic";

const LONG_POST_THRESHOLD = 420;

export function AntigravitySwarmBoardTab(props: {
  readonly detail: AntigravitySwarmDetail;
  readonly selectedMember: AntigravitySwarmMember | null;
  readonly canControl: boolean;
  readonly busy: boolean;
  readonly onSelectMemberByName: (name: string) => void;
  readonly onDispatchControl: (action: AntigravitySwarmControlAction) => Promise<boolean>;
}) {
  const gt = useGT();
  const { copyToClipboard } = useCopyToClipboard();
  const [query, setQuery] = useState("");
  const [fromAgent, setFromAgent] = useState<string | null>(null);
  const [toAgent, setToAgent] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [expandedSeqs, setExpandedSeqs] = useState<ReadonlySet<number>>(() => new Set());
  const [target, setTarget] = useState("all");
  const [draft, setDraft] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const filteredPosts = filterBoardPosts(props.detail.board, props.detail.members, {
    query,
    fromAgent,
    toAgent,
  });
  const unreadThreshold = props.selectedMember?.lastReadSeq ?? null;
  const latestSeq = filteredPosts[filteredPosts.length - 1]?.seq ?? null;
  const activeSeq = selectedSeq ?? latestSeq;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls DOM viewport to newest board post while Follow is enabled
  useEffect(() => {
    if (!follow || latestSeq === null) return;
    endRef.current?.scrollIntoView({ block: "end" });
  }, [follow, latestSeq]);

  const toggleExpand = (seq: number) => {
    setExpandedSeqs((prev) => {
      const next = new Set(prev);
      if (next.has(seq)) next.delete(seq);
      else next.add(seq);
      return next;
    });
  };

  const handleFeedKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (filteredPosts.length === 0) return;
    const currentIndex = filteredPosts.findIndex((p) => p.seq === activeSeq);
    if (event.key === "j" || event.key === "ArrowDown") {
      event.preventDefault();
      const next = filteredPosts[Math.min(filteredPosts.length - 1, currentIndex + 1)];
      if (next !== undefined) setSelectedSeq(next.seq);
    } else if (event.key === "k" || event.key === "ArrowUp") {
      event.preventDefault();
      const prev = filteredPosts[Math.max(0, currentIndex - 1)];
      if (prev !== undefined) setSelectedSeq(prev.seq);
    } else if (event.key === "f") {
      event.preventDefault();
      setFollow((prev) => !prev);
    } else if (event.key === " ") {
      if (activeSeq !== null) {
        event.preventDefault();
        toggleExpand(activeSeq);
      }
    } else if (event.key === "p") {
      const active = filteredPosts[currentIndex];
      if (active !== undefined) {
        event.preventDefault();
        setFromAgent((prev) => (prev === active.agent ? null : active.agent));
      }
    } else if (event.key === "Escape") {
      if (fromAgent !== null || toAgent !== null || query.length > 0) {
        event.preventDefault();
        setFromAgent(null);
        setToAgent(null);
        setQuery("");
      }
    }
  };

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (trimmed.length === 0 || props.busy) return;
    if (!props.canControl) {
      const command = target === "all" ? `@all ${trimmed}` : `@${target} ${trimmed}`;
      copyToClipboard(command);
      toastManager.add({
        type: "info",
        title: gt`Copied command for external session`,
      });
      return;
    }
    const ok = await props.onDispatchControl(
      props.detail.kind === "swarm"
        ? { kind: "post_board", target, message: trimmed }
        : { kind: "message_coordinator", message: trimmed },
    );
    if (ok) setDraft("");
  };

  const memberNames = props.detail.members.map((m) => m.name);

  return (
    <div
      ref={containerRef}
      data-keybinding-capture=""
      className="flex min-h-0 flex-1 flex-col overflow-hidden outline-none"
      tabIndex={0}
      onKeyDown={handleFeedKeyDown}
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 px-3 py-2">
        <div className="min-w-[140px] flex-1">
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              size="sm"
              type="search"
              aria-label={gt`Search board posts`}
              placeholder={gt`Search posts...`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </InputGroup>
        </div>

        <Select
          value={fromAgent ?? "__any__"}
          onValueChange={(value) =>
            setFromAgent(value === null || value === "__any__" ? null : value)
          }
        >
          <SelectTrigger
            size="compact"
            className="w-auto min-w-0"
            aria-label={gt`Filter by sender`}
          >
            <span className="truncate">
              {fromAgent !== null ? `@${fromAgent}` : gt`From: anyone`}
            </span>
          </SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            <SelectItem value="__any__">{gt`From: anyone`}</SelectItem>
            {memberNames.map((name) => (
              <SelectItem key={name} value={name}>
                @{name}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        {props.detail.kind === "swarm" ? (
          <Select
            value={toAgent ?? "__any__"}
            onValueChange={(value) =>
              setToAgent(value === null || value === "__any__" ? null : value)
            }
          >
            <SelectTrigger
              size="compact"
              className="w-auto min-w-0"
              aria-label={gt`Filter by recipient`}
            >
              <span className="truncate">{toAgent !== null ? `@${toAgent}` : gt`To: anyone`}</span>
            </SelectTrigger>
            <SelectPopup alignItemWithTrigger={false}>
              <SelectItem value="__any__">{gt`To: anyone`}</SelectItem>
              {memberNames.map((name) => (
                <SelectItem key={name} value={name}>
                  @{name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : null}

        <Button
          size="xs"
          variant={follow ? "secondary" : "ghost"}
          onClick={() => setFollow((prev) => !prev)}
        >
          <ArrowDownToLineIcon className="size-3.5" />
          <T>Follow</T>
        </Button>
      </div>

      {fromAgent !== null || toAgent !== null ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/50 bg-muted/20 px-3 py-1.5 text-xs">
          {fromAgent !== null ? (
            <Badge size="sm" variant="secondary">
              <span>
                <T>
                  From <Var>@{fromAgent}</Var>
                </T>
              </span>
              <button
                type="button"
                aria-label={gt`Clear sender filter`}
                className="ml-0.5 cursor-pointer opacity-70 hover:opacity-100"
                onClick={() => setFromAgent(null)}
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ) : null}
          {toAgent !== null ? (
            <Badge size="sm" variant="secondary">
              <span>
                <T>
                  To <Var>@{toAgent}</Var>
                </T>
              </span>
              <button
                type="button"
                aria-label={gt`Clear recipient filter`}
                className="ml-0.5 cursor-pointer opacity-70 hover:opacity-100"
                onClick={() => setToAgent(null)}
              >
                <XIcon className="size-3" />
              </button>
            </Badge>
          ) : null}
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        {filteredPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 p-8 text-center text-xs text-muted-foreground">
            {props.detail.board.length === 0 ? (
              <T>No board posts yet.</T>
            ) : (
              <T>No posts match the current filters.</T>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2 p-3">
            {filteredPosts.map((post, index) => {
              const previous = filteredPosts[index - 1];
              const showNewDivider =
                unreadThreshold !== null &&
                post.seq > unreadThreshold &&
                (previous === undefined || previous.seq <= unreadThreshold);
              const isLong = post.text.length > LONG_POST_THRESHOLD;
              const isExpanded = !isLong || expandedSeqs.has(post.seq);
              const isSelected = activeSeq === post.seq;
              return (
                <div key={post.seq} className="flex flex-col gap-2">
                  {showNewDivider ? (
                    <div className="flex items-center gap-2 py-0.5 text-2xs font-medium text-info">
                      <div className="h-px flex-1 bg-info/40" />
                      <span>
                        <T>New</T>
                      </span>
                      <div className="h-px flex-1 bg-info/40" />
                    </div>
                  ) : null}
                  <BoardPostCard
                    post={post}
                    selected={isSelected}
                    isLong={isLong}
                    expanded={isExpanded}
                    onSelect={() => {
                      setSelectedSeq(post.seq);
                      containerRef.current?.focus({ preventScroll: true });
                    }}
                    onToggleExpand={() => toggleExpand(post.seq)}
                    onFilterFrom={() =>
                      setFromAgent((prev) => (prev === post.agent ? null : post.agent))
                    }
                    onClickMention={(mention) => {
                      if (mention === "all") return;
                      const match = props.detail.members.find(
                        (m) => m.name.toLowerCase() === mention.toLowerCase(),
                      );
                      if (match !== undefined) {
                        props.onSelectMemberByName(match.name);
                      } else {
                        setQuery(`@${mention}`);
                      }
                    }}
                    onCopyPath={(path) => {
                      copyToClipboard(path);
                      toastManager.add({ type: "info", title: gt`Copied screenshot path` });
                    }}
                  />
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </ScrollArea>

      <div className="border-t border-border/70 bg-background/80 p-2.5">
        <div className="flex items-center gap-1.5">
          {props.detail.kind === "swarm" ? (
            <Select
              value={target}
              onValueChange={(value) => {
                if (value !== null) setTarget(value);
              }}
            >
              <SelectTrigger
                size="compact"
                className="w-auto min-w-0 shrink-0"
                aria-label={gt`Board post recipient`}
              >
                <span className="truncate font-mono">@{target}</span>
              </SelectTrigger>
              <SelectPopup side="top" alignItemWithTrigger={false}>
                <SelectItem value="all">@all</SelectItem>
                {memberNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    @{name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ) : null}
          <Input
            size="compact"
            placeholder={
              props.canControl
                ? props.detail.kind === "swarm"
                  ? gt`Post to board via coordinator...`
                  : gt`Send instruction to parent agent...`
                : gt`Compose @mention to copy for external CLI...`
            }
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void handleSend();
              }
            }}
          />
          <Button
            size="icon-xs"
            variant={props.canControl ? "default" : "outline"}
            disabled={draft.trim().length === 0 || props.busy}
            aria-label={props.canControl ? gt`Send to board` : gt`Copy board command`}
            onClick={() => void handleSend()}
          >
            {props.canControl ? <SendHorizontalIcon /> : <CopyIcon />}
          </Button>
        </div>
      </div>
    </div>
  );
}

function BoardPostCard(props: {
  readonly post: AntigravitySwarmBoardPost;
  readonly selected: boolean;
  readonly isLong: boolean;
  readonly expanded: boolean;
  readonly onSelect: () => void;
  readonly onToggleExpand: () => void;
  readonly onFilterFrom: () => void;
  readonly onClickMention: (mention: string) => void;
  readonly onCopyPath: (path: string) => void;
}) {
  const { post } = props;
  const gt = useGT();
  const displayText = props.expanded
    ? post.text
    : `${post.text.slice(0, LONG_POST_THRESHOLD).trimEnd()}…`;

  return (
    <article
      onClick={props.onSelect}
      className={cn(
        "rounded-lg border p-2.5 text-xs transition-colors",
        props.selected
          ? "border-primary/40 bg-accent/35"
          : "border-border/70 bg-card/50 hover:border-border",
      )}
    >
      <header className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge size="sm" variant="secondary">
            #{post.seq}
          </Badge>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              props.onFilterFrom();
            }}
            className="cursor-pointer font-mono font-semibold text-foreground hover:underline"
          >
            @{post.agent}
          </button>
          {post.kind === "brief" ? (
            <Badge size="sm" variant="info">
              <T>Brief</T>
            </Badge>
          ) : null}
          {post.mentions.slice(0, 6).map((mention) => (
            <button
              key={mention}
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                props.onClickMention(mention);
              }}
              className="cursor-pointer rounded-sm bg-info/10 px-1 py-0.5 font-mono text-2xs text-info-foreground hover:bg-info/20"
            >
              @{mention}
            </button>
          ))}
        </div>
        {post.time ? (
          <span className="font-mono text-2xs text-muted-foreground">
            {formatCompactTimestamp(post.time)}
          </span>
        ) : null}
      </header>

      <p className="whitespace-pre-wrap break-words leading-relaxed text-foreground/90">
        {displayText}
      </p>

      {props.isLong ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            props.onToggleExpand();
          }}
          className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-2xs font-medium text-muted-foreground hover:text-foreground"
        >
          {props.expanded ? (
            <>
              <ChevronDownIcon className="size-3" />
              <T>Collapse</T>
            </>
          ) : (
            <>
              <ChevronRightIcon className="size-3" />
              <T>Show full post</T>
            </>
          )}
        </button>
      ) : null}

      {post.screenshots.length > 0 ? (
        <div className="mt-2 flex flex-col gap-1">
          {post.screenshots.map((shot) => (
            <div
              key={shot.path}
              className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background/70 px-2 py-1"
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <ImageIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate font-medium text-foreground">
                  {shot.caption || shot.path.split("/").pop()}
                </span>
              </div>
              <Button
                size="icon-tiny"
                variant="ghost"
                aria-label={gt`Copy screenshot path`}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onCopyPath(shot.path);
                }}
              >
                <CopyIcon />
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
