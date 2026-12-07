import type {
  AntigravitySwarmControlAction,
  AntigravitySwarmModelOption,
  AntigravitySwarmWorkspaceMode,
} from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { useState } from "react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { formatCompactModelName } from "./antigravitySwarm.logic";

export function AddSwarmWorkerDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly availableModels: ReadonlyArray<AntigravitySwarmModelOption>;
  readonly busy: boolean;
  readonly onSubmit: (
    action: Extract<AntigravitySwarmControlAction, { readonly kind: "add_worker" }>,
  ) => Promise<boolean>;
}) {
  const gt = useGT();
  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");
  const [model, setModel] = useState("");
  const [workspace, setWorkspace] = useState<AntigravitySwarmWorkspaceMode>("inherit");
  const [count, setCount] = useState("1");

  const parsedCount = Number.parseInt(count, 10);
  const validCount =
    Number.isFinite(parsedCount) && parsedCount >= 1 ? Math.min(parsedCount, 12) : 1;
  const canSubmit = name.trim().length > 0 && brief.trim().length > 0 && !props.busy;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const ok = await props.onSubmit({
      kind: "add_worker",
      name: name.trim().replace(/^@/, ""),
      brief: brief.trim(),
      ...(model.trim().length > 0 ? { model: model.trim() } : {}),
      workspace,
      ...(validCount > 1 ? { count: validCount } : {}),
    });
    if (ok) {
      setName("");
      setBrief("");
      setModel("");
      setWorkspace("inherit");
      setCount("1");
      props.onOpenChange(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            <T>Add swarm worker</T>
          </DialogTitle>
          <DialogDescription>
            <T>Ask the coordinator to spawn a new worker and post its brief on the swarm board.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="ag-swarm-add-name">
                  <T>Worker name</T>
                </Label>
                <Input
                  id="ag-swarm-add-name"
                  size="sm"
                  placeholder={gt`e.g. verifier or api-tests`}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ag-swarm-add-count">
                  <T>Copies</T>
                </Label>
                <Input
                  id="ag-swarm-add-count"
                  size="sm"
                  type="number"
                  min={1}
                  max={12}
                  value={count}
                  onChange={(event) => setCount(event.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>
                  <T>Model</T>
                </Label>
                <Select
                  value={model || "__inherit__"}
                  onValueChange={(value) =>
                    setModel(value === null || value === "__inherit__" ? "" : value)
                  }
                >
                  <SelectTrigger size="sm" aria-label={gt`Model`}>
                    <span className="truncate">
                      {props.availableModels.find((entry) => entry.slug === model)?.name ??
                        gt`Inherit coordinator model`}
                    </span>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    <SelectItem value="__inherit__">{gt`Inherit coordinator model`}</SelectItem>
                    {props.availableModels.map((entry) => (
                      <SelectItem key={entry.slug} value={entry.slug}>
                        {entry.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>
                  <T>Workspace</T>
                </Label>
                <Select
                  value={workspace}
                  onValueChange={(value) => {
                    if (value !== null) setWorkspace(value);
                  }}
                >
                  <SelectTrigger size="sm" aria-label={gt`Workspace`}>
                    <span className="truncate">
                      {workspace === "inherit"
                        ? gt`Inherit (shared workspace)`
                        : workspace === "share"
                          ? gt`Share (isolated working copy)`
                          : gt`Branch (isolated clone)`}
                    </span>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    <SelectItem value="inherit">{gt`Inherit (shared workspace)`}</SelectItem>
                    <SelectItem value="share">{gt`Share (isolated working copy)`}</SelectItem>
                    <SelectItem value="branch">{gt`Branch (isolated clone)`}</SelectItem>
                  </SelectPopup>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ag-swarm-add-brief">
                <T>Assignment brief</T>
              </Label>
              <Textarea
                id="ag-swarm-add-brief"
                size="sm"
                rows={4}
                placeholder={gt`Describe what this worker owns, what it must not touch, and what done looks like...`}
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
              />
            </div>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            size="sm"
            variant="ghost"
            disabled={props.busy}
            onClick={() => props.onOpenChange(false)}
          >
            <T>Cancel</T>
          </Button>
          <Button size="sm" disabled={!canSubmit} onClick={() => void handleSubmit()}>
            <T>Add worker</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function SwitchSwarmModelDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly memberName: string;
  readonly currentModel: string | null;
  readonly availableModels: ReadonlyArray<AntigravitySwarmModelOption>;
  readonly busy: boolean;
  readonly onSubmit: (
    action: Extract<AntigravitySwarmControlAction, { readonly kind: "switch_model" }>,
  ) => Promise<boolean>;
}) {
  const gt = useGT();
  const [selectedModel, setSelectedModel] = useState(
    props.currentModel ?? props.availableModels[0]?.slug ?? "",
  );
  const [customModel, setCustomModel] = useState("");
  const [reason, setReason] = useState("");

  const effectiveModel = customModel.trim() || selectedModel.trim();
  const canSubmit = effectiveModel.length > 0 && !props.busy;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const ok = await props.onSubmit({
      kind: "switch_model",
      memberName: props.memberName,
      model: effectiveModel,
      ...(reason.trim().length > 0 ? { reason: reason.trim() } : {}),
    });
    if (ok) {
      setReason("");
      setCustomModel("");
      props.onOpenChange(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <T>
              Switch model for <Var>@{props.memberName}</Var>
            </T>
          </DialogTitle>
          <DialogDescription>
            <T>
              The worker keeps its conversation history and resumes unfinished work on the new
              model.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3">
            {props.currentModel ? (
              <p className="text-xs text-muted-foreground">
                <T>
                  Current model: <Var>{formatCompactModelName(props.currentModel)}</Var>
                </T>
              </p>
            ) : null}
            {props.availableModels.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <Label>
                  <T>Target model</T>
                </Label>
                <Select
                  value={selectedModel || null}
                  onValueChange={(value) => {
                    if (value !== null) setSelectedModel(value);
                  }}
                >
                  <SelectTrigger size="sm" aria-label={gt`Target model`}>
                    <span className="truncate">
                      {props.availableModels.find((entry) => entry.slug === selectedModel)?.name ??
                        selectedModel}
                    </span>
                  </SelectTrigger>
                  <SelectPopup alignItemWithTrigger={false}>
                    {props.availableModels.map((entry) => (
                      <SelectItem key={entry.slug} value={entry.slug}>
                        {entry.name} ({entry.slug})
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ag-swarm-switch-custom">
                  <T>Model ID</T>
                </Label>
                <Input
                  id="ag-swarm-switch-custom"
                  size="sm"
                  placeholder={gt`e.g. gemini-4-neon-high`}
                  value={customModel}
                  onChange={(event) => setCustomModel(event.target.value)}
                />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ag-swarm-switch-reason">
                <T>Reason (optional)</T>
              </Label>
              <Input
                id="ag-swarm-switch-reason"
                size="sm"
                placeholder={gt`e.g. Quota limit or stronger verification`}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            size="sm"
            variant="ghost"
            disabled={props.busy}
            onClick={() => props.onOpenChange(false)}
          >
            <T>Cancel</T>
          </Button>
          <Button size="sm" disabled={!canSubmit} onClick={() => void handleSubmit()}>
            <T>Switch model</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function KillSwarmMemberDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly isSwarm: boolean;
  readonly memberName: string;
  readonly conversationId: string;
  readonly workspaceMode: string | null;
  readonly busy: boolean;
  readonly onConfirm: () => Promise<boolean>;
}) {
  const hasIsolatedWorkspace = props.workspaceMode === "share" || props.workspaceMode === "branch";

  const handleConfirm = async () => {
    const ok = await props.onConfirm();
    if (ok) props.onOpenChange(false);
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {props.isSwarm ? (
              <T>
                Remove <Var>@{props.memberName}</Var>?
              </T>
            ) : (
              <T>
                Kill subagent <Var>{props.memberName}</Var>?
              </T>
            )}
          </DialogTitle>
          <DialogDescription>
            {hasIsolatedWorkspace ? (
              <T>
                Removing this agent is permanent and deletes its isolated working copy. Make sure
                any edits have been landed first.
              </T>
            ) : (
              <T>
                Removing this agent is permanent and cannot be undone. Its transcript remains
                visible for reference.
              </T>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            size="sm"
            variant="ghost"
            disabled={props.busy}
            onClick={() => props.onOpenChange(false)}
          >
            <T>Cancel</T>
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={props.busy}
            onClick={() => void handleConfirm()}
          >
            <T>Remove permanently</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function RenameSwarmDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly currentTitle: string;
  readonly busy: boolean;
  readonly onSubmit: (title: string) => Promise<boolean>;
}) {
  const gt = useGT();
  const [title, setTitle] = useState(props.currentTitle);
  const canSubmit = title.trim().length > 0 && title.trim() !== props.currentTitle && !props.busy;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const ok = await props.onSubmit(title.trim());
    if (ok) props.onOpenChange(false);
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <T>Rename swarm</T>
          </DialogTitle>
          <DialogDescription>
            <T>Update the swarm title shown across the sidebar and board.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ag-swarm-rename-title">
              <T>Swarm title</T>
            </Label>
            <Input
              id="ag-swarm-rename-title"
              size="sm"
              placeholder={gt`Swarm title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            size="sm"
            variant="ghost"
            disabled={props.busy}
            onClick={() => props.onOpenChange(false)}
          >
            <T>Cancel</T>
          </Button>
          <Button size="sm" disabled={!canSubmit} onClick={() => void handleSubmit()}>
            <T>Save title</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
