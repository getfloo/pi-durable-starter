import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const cli = fileURLToPath(new URL("../src/cli.mjs", import.meta.url));
  pi.registerCommand("floo", {
    description: "Review a repository on floo, resume a project, or stop it",
    handler: async (input, ctx) => {
      const [action, project, ...message] = input.trim().split(/\s+/);
      if (!["start", "resume", "stop"].includes(action)) {
        ctx.ui.notify("/floo start demo | start <repo-url> | resume <project-id> <prompt> | stop <project-id>", "info");
        return;
      }
      ctx.ui.setStatus("floo", "Running on floo…");
      try {
        const args = [cli, action, ...(project ? [project] : []), ...message];
        const result = await pi.exec("node", args, { timeout: 15 * 60_000 });
        const text = result.code === 0 ? result.stdout.trim() : [result.stderr, result.stdout].filter(Boolean).join("\n").trim();
        pi.sendMessage({ customType: "floo", content: text || "floo exited with code " + result.code, display: true });
      } finally {
        ctx.ui.setStatus("floo", undefined);
      }
    },
  });
}
