import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from runner import run_actor, sha256


class ActorBoundaryTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        (self.root / "config.toml").write_text('[plugins."other@shared"]\nenabled=true\n')
        (self.root / "prompt.txt").write_text("Assigned source task")
        (self.root / "schema.json").write_text("{}")
        self.fake = self.root / "fake-codex"
        self.fake.write_text("""#!/usr/bin/env python3
import json,os,sys
from pathlib import Path
assert 'CODEX_THREAD_ID' not in os.environ
assert os.environ.get('CODEX_SECURITY_SCAN_ID') is None
assert sys.argv[sys.argv.index('--model')+1]=='provider/model-next'
assert 'model_reasoning_effort="future-effort"' in sys.argv
assert 'plugins={"other@shared"={"enabled"=false}}' in sys.argv
assert sys.stdin.read()=='Assigned source task'
Path(sys.argv[sys.argv.index('--output-last-message')+1]).write_text(json.dumps({'status':'completed'}))
print(json.dumps({'type':'thread.started','thread_id':'owned-test-thread'}))
print(json.dumps({'type':'turn.completed','usage':{'input_tokens':7,'output_tokens':3}}))
""")
        self.fake.chmod(0o700)
        self.actor = dict(slot="test", condition="test", accountHome=str(self.root),
                          configuredProvider=None, model="provider/model-next", effort="future-effort",
                          codexExecutable=str(self.fake), targetPath=str(self.root),
                          schemaPath=str(self.root / "schema.json"), promptPath=str(self.root / "prompt.txt"),
                          inputHashes={str(self.root / "prompt.txt"): sha256(self.root / "prompt.txt")})

    def test_child_settings_and_no_duplicate(self):
        with patch.dict(os.environ, {"CODEX_THREAD_ID": "unrelated", "CODEX_SECURITY_SCAN_ID": "unrelated"}):
            record = run_actor(self.root, self.actor)
        self.assertEqual(record["status"], "completed")
        self.assertEqual(record["threadId"], "owned-test-thread")
        self.assertTrue(record["sharedConfigUnchanged"])
        self.assertTrue(record["inputsUnchanged"])
        self.assertEqual(record["changedTopLevelSettings"], [])
        with self.assertRaisesRegex(RuntimeError, "already exists"):
            run_actor(self.root, self.actor)

    def test_changed_frozen_assignment_does_not_launch(self):
        (self.root / "prompt.txt").write_text("changed")
        with self.assertRaisesRegex(RuntimeError, "input changed"):
            run_actor(self.root, self.actor)
        self.assertFalse((self.root / "test-execution.json").exists())

    def test_unrelated_mcp_is_disabled_only_at_the_child_boundary(self):
        self.actor["disabledMcpServers"] = ["synthetic-connected-service"]
        with self.fake.open("a") as stream:
            stream.write("\nassert 'mcp_servers={\"synthetic-connected-service\"={\"enabled\"=false}}' in sys.argv\n")
        record = run_actor(self.root, self.actor)
        self.assertEqual(record["status"], "completed")
        self.assertTrue(record["sharedConfigUnchanged"])
        self.assertEqual(record["changedTopLevelSettings"], [])
        self.assertNotIn("mcp_servers", (self.root / "config.toml").read_text())

    def test_failed_turn_does_not_read_final_response(self):
        self.fake.write_text("""#!/usr/bin/env python3
import json
print(json.dumps({'type':'thread.started','thread_id':'owned-test-thread'}))
print(json.dumps({'type':'turn.failed','error':{'message':'operation unavailable'}}))
""")
        record = run_actor(self.root, self.actor)
        self.assertEqual(record["status"], "incomplete-runtime")
        self.assertNotIn("finalSha256", record)

    def test_external_config_change_identifies_keys_without_recording_values(self):
        with self.fake.open("a") as stream:
            stream.write("\np=Path(os.environ['CODEX_HOME'])/'config.toml'\np.write_text('model=\"changed-ui-default\"\\n'+p.read_text())\n")
        record = run_actor(self.root, self.actor)
        self.assertEqual(record["status"], "completed")
        self.assertFalse(record["sharedConfigUnchanged"])
        self.assertEqual(record["changedTopLevelSettings"], ["model"])
        self.assertNotIn("changed-ui-default", json.dumps(record))


if __name__ == "__main__":
    unittest.main()
