import os
from pathlib import Path
from ports import choose


def handler() -> None:
    chosen = choose(os.getenv("FIXTURE", ""))
    Path("example.txt").write_text(chosen)
