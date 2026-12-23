import { randomUUID } from "node:crypto";
import { readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { privateDirectory, privateFile } from "./storage.js";

export async function writeSemanticMapContext(path: string, context: object) {
  await privateDirectory(dirname(path));
  const temporary = `${path}.${randomUUID()}.tmp`;
  await privateFile(temporary, JSON.stringify(context));
  await rename(temporary, path);
}

export function preparationPath(state: string, id: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(id)
  )
    throw new Error("Invalid semantic preparation ID.");
  return join(state, "semantic-maps", "preparations", `${id}.json`);
}

export async function readSemanticMapPreparation(state: string, id: string) {
  const context = JSON.parse(
    await readFile(preparationPath(state, id), "utf8"),
  ) as Record<string, unknown>;
  if (context.status === "preparing") {
    try {
      process.kill(context.preparationProcessId as number, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      return {
        ...context,
        status: "unavailable",
        diagnostic:
          "The mapping host exited before preparation finished. Continue source review; reload managed context or prepare current mapping when needed.",
      };
    }
  }
  return context;
}
