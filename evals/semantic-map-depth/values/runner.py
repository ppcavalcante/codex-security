"""Launch one fresh, source-only study actor without changing shared settings.

Study manifests and outputs belong in a durable private experiment directory.
This module deliberately has no public CLI and never retries an actor.
"""

import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time
import tomllib


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def setting_digests(config):
    return {key: hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()
            for key, value in config.items()}


def toml_inline(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, str):
        return json.dumps(value)
    return "{" + ", ".join(json.dumps(k) + "=" + toml_inline(v) for k, v in value.items()) + "}"


def run_actor(directory, actor):
    directory = Path(directory)
    slot = actor["slot"]
    record_path = directory / (slot + "-execution.json")
    if record_path.exists():
        raise RuntimeError("An execution already exists; preserve it rather than relaunching.")
    for path, digest in actor["inputHashes"].items():
        if sha256(path) != digest:
            raise RuntimeError("Frozen actor input changed: " + path)
    home = Path(actor["accountHome"])
    config_path = home / "config.toml"
    config = tomllib.loads(config_path.read_text())
    if config.get("model_provider") != actor["configuredProvider"]:
        raise RuntimeError("Provider configuration changed; do not reroute the study.")
    plugins = {name: {"enabled": False} for name in config.get("plugins", {})}
    arguments = []
    if actor.get("pluginRoot"):
        plugins["codex-security@" + actor["namespace"]] = {"enabled": True}
        arguments += ["-c", "marketplaces=" + toml_inline({actor["namespace"]: {
            "source_type": "local", "source": actor["marketplace"]}})]
    arguments += ["-c", "plugins=" + toml_inline(plugins),
                  "-c", "projects=" + toml_inline({actor["targetPath"]: {"trust_level": "trusted"}}),
                  "-c", "model_reasoning_effort=" + json.dumps(actor["effort"]),
                  "-c", 'approval_policy="never"']
    if actor.get("disabledMcpServers"):
        arguments += ["-c", "mcp_servers=" + toml_inline({
            name: {"enabled": False} for name in actor["disabledMcpServers"]})]
    command = [actor["codexExecutable"], "--no-daemon", *arguments, "exec",
               "--model", actor["model"], "--sandbox", "read-only", "--no-subagents",
               "--json", "--output-schema", actor["schemaPath"],
               "--output-last-message", str(directory / (slot + "-final.json")),
               "--cd", actor["targetPath"], "-"]
    env = dict(os.environ)
    for name in list(env):
        if name == "CODEX_THREAD_ID" or name.startswith("CODEX_SECURITY_"):
            env.pop(name)
    env.update(CODEX_HOME=str(home))
    env.update(actor.get("environment", {}))
    record = dict(slot=slot, condition=actor["condition"], status="running",
                  model=actor["model"], effort=actor["effort"], command=command,
                  startedUtc=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  sharedConfigBeforeSha256=sha256(config_path),
                  settingDigestsBefore=setting_digests(config),
                  promptSha256=sha256(actor["promptPath"]),
                  enabledPlugins=[k for k, v in plugins.items() if v["enabled"]])

    def save():
        record_path.write_text(json.dumps(record, indent=2) + "\n")

    save()
    started = time.monotonic()
    with open(actor["promptPath"], "rb") as prompt, \
            open(directory / (slot + "-events.jsonl"), "wb") as stdout, \
            open(directory / (slot + "-stderr.log"), "wb") as stderr:
        process = subprocess.Popen(command, stdin=prompt, stdout=stdout, stderr=stderr,
                                   cwd=actor["targetPath"], env=env)
        record["pid"] = process.pid
        save()
        code = process.wait()
    record.update(exitCode=code, wallSeconds=round(time.monotonic() - started, 3),
                  completedUtc=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                  sharedConfigAfterSha256=sha256(config_path))
    terminal = []
    for line in (directory / (slot + "-events.jsonl")).read_text().splitlines():
        event = json.loads(line)
        if event.get("type") == "thread.started":
            record["threadId"] = event["thread_id"]
        if event.get("type") in ("turn.completed", "turn.failed", "error"):
            terminal.append(event)
    record["terminalEvents"] = terminal
    successful = code == 0 and any(e["type"] == "turn.completed" for e in terminal) \
        and not any(e["type"] == "turn.failed" for e in terminal)
    record["status"] = "incomplete-runtime"  # Never read failed or withheld task content.
    if successful:
        final = json.loads((directory / (slot + "-final.json")).read_text())
        record["status"] = "completed" if final.get("status") == "completed" else "incomplete-reported"
        record["finalSha256"] = sha256(directory / (slot + "-final.json"))
    record["sharedConfigUnchanged"] = record["sharedConfigBeforeSha256"] == record["sharedConfigAfterSha256"]
    record["settingDigestsAfter"] = setting_digests(tomllib.loads(config_path.read_text()))
    record["changedTopLevelSettings"] = sorted(key for key in
        set(record["settingDigestsBefore"]) | set(record["settingDigestsAfter"])
        if record["settingDigestsBefore"].get(key) != record["settingDigestsAfter"].get(key))
    record["inputsUnchanged"] = all(sha256(path) == digest for path, digest in actor["inputHashes"].items())
    save()
    return record
