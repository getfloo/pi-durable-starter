import { randomUUID } from "node:crypto";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { createModels, createProvider, envApiKeyAuth } from "@earendil-works/pi-ai";
import { lazyApi } from "@earendil-works/pi-ai/api/lazy";
import * as responses from "@earendil-works/pi-ai/api/openai-responses";
import { OPENAI_MODELS } from "@earendil-works/pi-ai/providers/openai.models";
import { AssistantEntry, createRegistry, Harness } from "@earendil-works/pi-durable";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { JsonlStorage } from "@earendil-works/pi-durable/storage/jsonl";
import { createCodingTools } from "@earendil-works/pi-durable/tools";

const cwd = "/work/repo";
const modelId = "openai/gpt-6.1-sol";
const baseUrl = process.env.FLOO_AI_BASE_URL;
if (!baseUrl || !process.env.FLOO_AI_API_KEY) throw new Error("Missing the floo sandbox model credentials");
const models = createModels();
models.setProvider(createProvider({
  id: "floo", name: "floo", baseUrl,
  auth: { apiKey: envApiKeyAuth("floo", ["FLOO_AI_API_KEY"]) },
  models: [{ ...OPENAI_MODELS["gpt-6.1-sol"], id: modelId, provider: "floo", baseUrl }],
  api: { "openai-responses": lazyApi(async () => responses) },
}));
const registry = createRegistry();
registry.install(createCodingTools());
const env = new NodeExecutionEnv({ cwd });
const storage = await JsonlStorage.open("/work/pi-session", env, context);
const harness = await Harness.open(storage, { models, registry, env: () => env }, context);
try {
  const root = await harness.root(context, { agent: { cwd, model: { provider: "floo", modelId }, maxTurns: 16 } });
  harness.resume();
  const submission = await root.submit({ type: "input", content: process.argv[2], requestId: randomUUID() }, context);
  const result = await submission.wait(context);
  if (result.status !== "done" || result.type !== "input") throw new Error("Pi ended the turn: " + JSON.stringify(result));
  const entry = await root.commit(tx => tx.entry(AssistantEntry, result.answer), context);
  const answer = entry?.model?.flatMap(message => Array.isArray(message.content)
    ? message.content.filter(part => part.type === "text").map(part => part.text) : []).join("\n");
  if (!answer?.trim()) throw new Error("Pi returned no written answer");
  console.log(answer);
} finally {
  await harness.close(context);
}
