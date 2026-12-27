import type { AntigravitySwarmDetail, AntigravitySwarmMemberStatus } from "@t3tools/contracts";
import { T, Var } from "gt-react";
import { ArrowRightIcon, CheckCircle2Icon, TargetIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { ScrollArea } from "../ui/scroll-area";

function dotClass(status: AntigravitySwarmMemberStatus): string {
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

export function AntigravitySwarmPlanTab(props: {
  readonly detail: AntigravitySwarmDetail;
  readonly onInspectMember: (conversationId: string) => void;
}) {
  const { detail } = props;
  const plan = detail.plan;
  const memberByName = new Map(detail.members.map((member) => [member.name, member]));
  const screenshots = detail.board.flatMap((post) =>
    post.screenshots.map((shot) => ({ ...shot, seq: post.seq, agent: post.agent })),
  );

  if (plan === null) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        <T>No structured swarm plan has been published for this session.</T>
      </div>
    );
  }

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col gap-3 p-3">
        {plan.goalTitle || plan.goalLine ? (
          <div className="rounded-lg border border-border/70 bg-card/60 p-3">
            <div className="flex items-start gap-2">
              <TargetIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
              <div className="min-w-0 flex-1">
                {plan.goalTitle ? (
                  <h3 className="text-sm font-medium text-foreground">{plan.goalTitle}</h3>
                ) : null}
                {plan.goalLine ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">{plan.goalLine}</p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5">
          {plan.threads.map((track) => {
            const members = track.tasks.map((taskName) => ({
              name: taskName,
              member: memberByName.get(taskName) ?? null,
            }));
            const workingCount = members.filter((m) => m.member?.status === "working").length;
            return (
              <section key={track.id} className="rounded-lg border border-border/70 bg-card/40 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="truncate text-xs font-semibold text-foreground">
                      {track.title}
                    </h4>
                    {track.goal ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">{track.goal}</p>
                    ) : null}
                  </div>
                  <Badge size="sm" variant={workingCount > 0 ? "info" : "secondary"}>
                    {workingCount > 0 ? (
                      <T>
                        <Var>{workingCount}</Var> active
                      </T>
                    ) : members.length === 1 ? (
                      <T>1 member</T>
                    ) : (
                      <T>
                        <Var>{members.length}</Var> members
                      </T>
                    )}
                  </Badge>
                </div>

                <div className="flex flex-col gap-1">
                  {members.map(({ name, member }) => (
                    <button
                      key={name}
                      type="button"
                      disabled={member === null}
                      onClick={() => {
                        if (member !== null) props.onInspectMember(member.conversationId);
                      }}
                      className={cn(
                        "group flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                        member !== null
                          ? "cursor-pointer hover:bg-accent/60"
                          : "cursor-default opacity-60",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-1.5 size-2 shrink-0 rounded-full",
                          member ? dotClass(member.status) : "bg-muted-foreground/40",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-medium text-foreground">
                            @{name}
                          </span>
                          {member?.taskDescription ? (
                            <span className="truncate text-xs text-muted-foreground">
                              {member.taskDescription}
                            </span>
                          ) : null}
                        </div>
                        {member?.currentActivity?.summary ? (
                          <p className="mt-0.5 truncate font-mono text-2xs text-muted-foreground/85">
                            {member.currentActivity.summary}
                          </p>
                        ) : null}
                      </div>
                      {member !== null ? (
                        <ArrowRightIcon
                          aria-hidden
                          className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-foreground"
                        />
                      ) : null}
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {screenshots.length > 0 ? (
          <section className="rounded-lg border border-border/70 bg-card/40 p-3">
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <CheckCircle2Icon aria-hidden className="size-3.5 text-success" />
              <T>
                Board milestones (<Var>{screenshots.length}</Var>)
              </T>
            </h4>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {screenshots.map((shot) => (
                <li
                  key={`${shot.seq}:${shot.path}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background/60 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-foreground">
                      {shot.caption || shot.path.split("/").pop()}
                    </span>
                    <p className="truncate font-mono text-2xs text-muted-foreground">
                      #{shot.seq} · @{shot.agent} · {shot.path}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </ScrollArea>
  );
}
