import { spawn } from "node:child_process";
import { resolveTrustedExecutable } from "../trusted-executable.js";

export async function runEngine(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const child = spawn(command, args, {
    cwd,
    env,
    shell: false,
    windowsHide: true,
    signal,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output: Buffer[] = [],
    errors: Buffer[] = [];
  child.stdout.on("data", (part: Buffer) => output.push(part));
  child.stderr.on("data", (part: Buffer) => errors.push(part));
  const code = await new Promise<number | null>((accept, reject) => {
    child.on("error", reject);
    child.on("close", (code, killed) => {
      if (killed)
        reject(
          new Error(
            `Opengrep terminated with ${killed}: ${Buffer.concat(errors)}`,
          ),
        );
      else accept(code);
    });
  });
  return {
    code,
    stdout: Buffer.concat(output).toString(),
    stderr: Buffer.concat(errors).toString(),
  };
}

export async function findEngine(
  targetPath: string,
  requiredVersion: string,
  signal?: AbortSignal,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const executable = await resolveTrustedExecutable(
    "opengrep",
    environment,
    targetPath,
  );
  if (!executable)
    return {
      available: false as const,
      requiredVersion,
      reason:
        "Install the pinned Opengrep distribution outside the target and put it on PATH. On Windows, keep its companion DLLs beside opengrep.exe.",
    };
  const result = await runEngine(
    executable.executable,
    ["--version"],
    process.cwd(),
    executable.environment,
    signal,
  );
  const version = result.stdout.trim();
  return {
    available: result.code === 0 && version === requiredVersion,
    requiredVersion,
    version,
    executable: executable.executable,
    environment: executable.environment,
    reason:
      result.code !== 0
        ? result.stderr
        : version === requiredVersion
          ? undefined
          : `Opengrep ${requiredVersion} is required; found ${version}.`,
  };
}
