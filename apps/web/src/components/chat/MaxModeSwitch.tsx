import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";
import { T } from "gt-react";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Switch } from "../ui/switch";

export function MaxModeSwitch({
  environmentId,
  threadId,
  available,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly available: boolean;
}) {
  const enabled = useEnvironmentSettings(
    environmentId,
    (settings) => settings.maxModeThreads[threadId] === true,
  );
  const canUpdateSettings = useAtomValue(
    serverEnvironment.updateSettings.permissionAtom(environmentId),
  );
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, "save Max Mode");
  const [saving, setSaving] = useState(false);

  if (!canUpdateSettings || (!available && !enabled)) return null;

  return (
    <label className="pointer-events-auto flex w-fit items-center gap-2 py-1 text-xs text-muted-foreground">
      <Switch
        size="sm"
        checked={enabled}
        disabled={saving}
        onCheckedChange={async (checked) => {
          setSaving(true);
          try {
            await updateSettings({
              environmentId,
              input: {
                patch: {
                  maxModeThreads: { [threadId]: checked ? true : null },
                },
              },
            });
          } finally {
            setSaving(false);
          }
        }}
      />
      <T>Max Mode</T>
    </label>
  );
}
