import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { FlooClient } from "floo-sandbox";

const [command, target, ...words] = process.argv.slice(2);
const usage = "start [demo|https://github.com/owner/repo] [prompt], resume <project-id> <prompt>, or stop <project-id>";
const prompt = words.join(" ").trim();
const repo = command === "start" && target && target !== "demo" ? target : undefined;
const root = "/work/pi-starter";
const marker = root + "/format";
const cwd = "/work/repo";
const ttl = 2 * 60 * 60_000;

async function exec(box, argv) {
  const proc = await box.exec(argv);
  const [out, err, code] = await Promise.all([proc.stdout.readText(), proc.stderr.readText(), proc.wait()]);
  if (code !== 0) throw new Error(code === 75 ? "This project is already running a turn." : err.trim() || out.trim() || "Command exited " + code);
  return out.trim();
}

async function start(client) {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../worker/run.mjs", import.meta.url))],
    platform: "node", format: "esm", target: "node24", minify: true, bundle: true, write: false,
    banner: { js: 'import {createRequire as makeRequire} from "node:module"; const require = makeRequire(import.meta.url);' },
  });
  const app = await client.apps.fromName("pi-durable-starter", { createIfMissing: true });
  const image = client.images.fromRegistry("node:24-bookworm");
  const box = await client.sandboxes.create(app, image, { timeoutMs: ttl });
  console.error("Project " + box.sandboxId);
  try {
    await box.filesystem.writeBytes(bundle.outputFiles[0].contents, root + "/worker.mjs");
    if (repo) {
      await exec(box, ["git", "clone", "--depth", "1", "--", repo, cwd]);
    } else {
      for (const file of ["cart.py", "test_cart.py"]) {
        await box.filesystem.writeBytes(await readFile(new URL("../example/" + file, import.meta.url)), cwd + "/" + file);
      }
    }
    await box.filesystem.writeText("pi-durable-starter/v1", marker);
    return box;
  } catch (error) {
    await box.terminate();
    throw error;
  }
}

async function main() {
  if (!["start", "resume", "stop"].includes(command) || (command !== "start" && !target) ||
      (command === "resume" && !prompt) || (command === "stop" && words.length)) throw new Error(usage);
  if (repo && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(repo)) throw new Error("Use a public GitHub repository URL.");
  const client = new FlooClient();
  try {
    const box = command === "start" ? await start(client) : await client.sandboxes.fromId(target);
    if (command !== "start" && await box.filesystem.readText(marker) !== "pi-durable-starter/v1") throw new Error("Unknown project format.");
    if (command === "stop") {
      await box.terminate();
      console.log("Stopped project " + target);
      return;
    }
    const input = prompt || (repo ? "Review this repository. Identify one concrete correctness issue and explain how to test it. Leave the files unchanged." :
      "Review cart.py and run python3 -m unittest -v. Explain the failing case and leave the files unchanged.");
    console.log(await exec(box, ["flock", "-n", "-E", "75", root + "/turn.lock", "node", root + "/worker.mjs", input]));
    console.log("\nProject " + box.sandboxId);
  } finally {
    client.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
