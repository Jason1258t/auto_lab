"""Report free memory, including the container limit if available."""

import subprocess
from pathlib import Path

import psutil

from autolab.wire import Stats


def sample() -> Stats:
    ram = psutil.virtual_memory().available
    root = Path("/sys/fs/cgroup")
    try:
        cap = int((root / "memory.max").read_text())
        ram = min(ram, max(0, cap - int((root / "memory.current").read_text())))
    except (OSError, ValueError):
        pass
    vram = None
    try:
        output = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
            timeout=2,
            stderr=subprocess.DEVNULL,
            text=True,
        )
        # A model must fit on one GPU. Do not sum unrelated devices.
        vram = max(int(line) for line in output.splitlines())
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return Stats(ram_mb=ram // 2**20, vram_mb=vram, cpu_percent=psutil.cpu_percent(0.1))
