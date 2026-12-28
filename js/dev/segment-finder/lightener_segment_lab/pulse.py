"""One bounded dim-and-restore transaction, owned by the server."""

import asyncio
from collections.abc import Awaitable, Callable
from typing import NamedTuple

DIM = 48
HOLD = 3.0
TIMEOUT = 6.0


class Reading(NamedTuple):
    level: int
    updated: object


class Pulse:
    """No client heartbeat is needed for restoration. Never queue another pulse."""

    def __init__(self) -> None:
        self.task: asyncio.Task | None = None
        self.number = 0

    async def begin(
        self,
        read: Callable[[], Reading],
        write: Callable[[int], Awaitable[None]],
        spawn: Callable,
    ) -> int:
        if self.task and not self.task.done():
            raise ValueError("A segment is already being tested.")
        before = read()
        if before.level < 128:
            raise ValueError("Set all segments to at least 50% first.")
        ready = asyncio.get_running_loop().create_future()
        self.number += 1
        number = self.number
        self.task = spawn(self._run(read, write, before, ready))
        if not await asyncio.shield(ready):
            raise ValueError("Dim not confirmed. Check the strip before retrying.")
        return number

    async def finish(self, number: int) -> bool:
        if number != self.number or self.task is None:
            return False
        return await asyncio.shield(self.task)

    @staticmethod
    async def _run(read, write, before: Reading, ready: asyncio.Future) -> bool:
        async def change(level: int) -> Reading:
            async with asyncio.timeout(TIMEOUT):
                await write(level)
                while True:
                    observed = read()
                    if abs(observed.level - level) <= 2:
                        return observed
                    await asyncio.sleep(0.1)

        dimmed = None
        restored = False
        attempted = False
        try:
            if read() != before:
                return False
            attempted = True
            dimmed = await change(DIM)
            ready.set_result(True)
            await asyncio.sleep(HOLD)
        except Exception:
            # Even a failed service call can have changed the light.
            pass
        finally:
            try:
                current = read()
                if attempted and (
                    current == dimmed
                    or (dimmed is None and abs(current.level - DIM) <= 2)
                ):
                    await change(before.level)
                    restored = True
            except Exception:
                restored = False
            finally:
                if not ready.done():
                    ready.set_result(False)
        return restored
