const EVAL_TOOL = "record_practice_evaluation";
const EVAL_PREFIX =
  "REQUIRED after every user translation of the current practice sentence. Call this before writing feedback. Do not skip. Do not start a new sentence.";

type JsonSchema = Record<string, unknown>;

function isPlainObject(value: unknown): value is JsonSchema {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function defsOf(schema: JsonSchema): Record<string, unknown> | null {
  const defs = schema.$defs ?? schema.definitions;
  return isPlainObject(defs) ? defs : null;
}

function resolveRef(ref: string, defs: Record<string, unknown>): unknown {
  const match = ref.match(/^#\/(?:\$defs|definitions)\/(.+)$/);
  if (!match?.[1]) return undefined;
  return defs[match[1]];
}

function walk(node: unknown, defs: Record<string, unknown>, stack: string[]): unknown {
  if (Array.isArray(node)) return node.map((item) => walk(item, defs, stack));
  if (!isPlainObject(node)) return node;

  if (typeof node.$ref === "string") {
    const name = node.$ref;
    if (stack.includes(name)) return node;
    const target = resolveRef(name, defs);
    if (target === undefined) return node;
    const rest = { ...node };
    delete rest.$ref;
    const resolved = walk(target, defs, [...stack, name]);
    if (isPlainObject(resolved) && Object.keys(rest).length > 0) {
      const walked = walk(rest, defs, stack);
      return isPlainObject(walked) ? { ...resolved, ...walked } : resolved;
    }
    return resolved;
  }

  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "$defs" || key === "definitions") continue;
    out[key] = walk(value, defs, stack);
  }
  return out;
}

/** Inline `$ref` / `$defs` so small tool-calling models see a flat schema. */
export function inlineJsonSchemaRefs(schema: unknown): unknown {
  if (!isPlainObject(schema)) return schema;
  const defs = defsOf(schema);
  if (!defs) return schema;
  return walk(schema, defs, []);
}

function readJsonSchema(schema: unknown): JsonSchema | null {
  if (!isPlainObject(schema)) return null;
  if (defsOf(schema) || schema.properties) return schema;
  const inner = schema.jsonSchema;
  const resolved = typeof inner === "function" ? inner() : inner;
  if (isPlainObject(resolved)) return resolved;
  return null;
}

function flattenToolSchema(tool: unknown): unknown {
  if (!isPlainObject(tool)) return tool;
  const inputSchema = tool.inputSchema;
  const raw = readJsonSchema(inputSchema);
  if (!raw || !defsOf(raw)) return tool;
  const flattened = inlineJsonSchemaRefs(raw);
  if (isPlainObject(inputSchema) && "jsonSchema" in inputSchema) {
    return { ...tool, inputSchema: { ...inputSchema, jsonSchema: flattened } };
  }
  return { ...tool, inputSchema: flattened };
}

function strengthenEvalDescription(tool: unknown): unknown {
  if (!isPlainObject(tool)) return tool;
  const description = typeof tool.description === "string" ? tool.description : "";
  if (description.startsWith("REQUIRED after every user translation")) return tool;
  const next = description ? `${EVAL_PREFIX} ${description}` : EVAL_PREFIX;
  return { ...tool, description: next };
}

type ToolLike = {
  execute?: (input: unknown, options?: unknown) => unknown;
  [key: string]: unknown;
};

/**
 * Force `mode` on record_practice_evaluation so stats and sticky UI direction
 * cannot be flipped by a mistaken model argument.
 */
export function pinEvaluationMode(
  tools: Record<string, unknown>,
  mode: "recognition" | "production" | null,
): Record<string, unknown> {
  if (!mode) return tools;
  const tool = tools[EVAL_TOOL];
  if (!tool || typeof tool !== "object") return tools;

  const typed = tool as ToolLike;
  if (typeof typed.execute !== "function") return tools;

  const execute = typed.execute;
  return {
    ...tools,
    [EVAL_TOOL]: {
      ...typed,
      execute: (input: unknown, options?: unknown) => {
        const args =
          input && typeof input === "object"
            ? { ...(input as Record<string, unknown>), mode }
            : { mode };
        return execute(args, options);
      },
    },
  };
}

/** Flatten JSON Schema $refs and make evaluation harder to skip. */
export function prepareChatTools(tools: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [name, tool] of Object.entries(tools)) {
    let prepared = flattenToolSchema(tool);
    if (name === EVAL_TOOL) prepared = strengthenEvalDescription(prepared);
    next[name] = prepared;
  }
  return next;
}
