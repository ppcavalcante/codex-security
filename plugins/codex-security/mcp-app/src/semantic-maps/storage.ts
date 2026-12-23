import { chmod, mkdir, open } from "node:fs/promises";
import { dirname } from "node:path";

/** Preserve owner access when a caller's umask removes it (including 0777). */
export async function privateDirectory(path: string): Promise<void> {
  try {
    await mkdir(path, { mode: 0o700 });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") return;
    if (code !== "ENOENT") throw error;
    await privateDirectory(dirname(path));
    return privateDirectory(path);
  }
  if ((process.umask() & 0o700) !== 0) await chmod(path, 0o700);
}

export async function privateFile(path: string, content: string | Buffer) {
  const file = await open(path, "wx", 0o600);
  try {
    if ((process.umask() & 0o600) !== 0) await file.chmod(0o600);
    await file.writeFile(content);
  } finally {
    await file.close();
  }
}
