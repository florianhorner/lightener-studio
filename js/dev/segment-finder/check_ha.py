"""Isolated test. Uses real HA states, websocket dispatch and service registry."""

import asyncio
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import lightener_segment_lab as lab
import voluptuous as vol
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized

GROUP = "light.test_strip"
SEGMENTS = [f"light.strip_segment_{i:03}" for i in range(1, 17)]
CONFIG = {lab.DOMAIN: {"group": GROUP}}


class TestLab(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.hass = hass = HomeAssistant(tmp.name)
        self.addCleanup(hass.import_executor.shutdown)
        self.writes = []
        self.devices = {
            entity: SimpleNamespace(
                platform="mqtt",
                device_id="strip",
                entity_id=entity,
                unique_id=f"gv2mqtt-table-{i}",
            )
            for i, entity in enumerate(SEGMENTS)
        }
        self.devices[GROUP] = SimpleNamespace(
            platform="lightener_studio", config_entry_id="entry"
        )
        registry = SimpleNamespace(async_get=self.devices.get)
        self.enterContext(patch.object(lab.er, "async_get", return_value=registry))
        self.enterContext(
            patch.object(
                lab.er,
                "async_entries_for_device",
                side_effect=lambda *_, **kwargs: [self.devices[e] for e in SEGMENTS],
            )
        )
        self.enterContext(patch.object(lab.pulse, "HOLD", 0.05))
        self.enterContext(patch.object(lab.pulse, "TIMEOUT", 0.2))
        entry = SimpleNamespace(data={"entities": dict.fromkeys(reversed(SEGMENTS))})
        hass.config_entries = SimpleNamespace(async_get_entry=lambda _: entry)
        for entity in SEGMENTS:
            hass.states.async_set(entity, "on", {"brightness": 200})

        async def light(call):
            entity = call.data["entity_id"]
            level = call.data["brightness"]
            self.writes.append((entity, level))
            hass.states.async_set(
                entity, "on", {"brightness": level}, context=call.context
            )

        hass.services.async_register("light", "turn_on", light)
        await lab.async_setup(hass, lab.CONFIG_SCHEMA(CONFIG))
        self.handler, self.schema = hass.data["websocket_api"][lab.DOMAIN + "/scan"]

    async def request(self, action, admin=True, **args):
        reply = asyncio.get_running_loop().create_future()
        conn = SimpleNamespace(
            user=SimpleNamespace(is_admin=admin, id="test"),
            send_result=lambda _, value: reply.set_result(value),
            send_error=lambda _, code, message: reply.set_exception(
                ValueError(message)
            ),
            async_handle_exception=lambda _, error: reply.set_exception(error),
        )
        msg = self.schema(
            {"id": 1, "type": lab.DOMAIN + "/scan", "action": action, **args}
        )
        self.handler(self.hass, conn, msg)
        return await asyncio.wait_for(reply, 2 * lab.pulse.TIMEOUT + lab.pulse.HOLD + 1)

    async def begin(self):
        return await self.request("pulse", segment=16, expected=SEGMENTS)

    async def test_roundtrip(self):
        result = await self.request("describe")
        self.assertEqual(result["segments"], SEGMENTS)
        number = await self.begin()
        self.assertEqual(self.writes, [(SEGMENTS[15], 48)])
        self.assertTrue((await self.request("finish", **number))["restored"])
        self.assertEqual(self.writes[-1], (SEGMENTS[15], 200))

    async def test_no_browser_finish(self):
        await self.begin()
        await self.hass.async_block_till_done()
        self.assertEqual(self.writes, [(SEGMENTS[15], 48), (SEGMENTS[15], 200)])

    async def test_manual_change_wins(self):
        number = await self.begin()
        self.hass.states.async_set(SEGMENTS[15], "on", {"brightness": 175})
        self.assertFalse((await self.request("finish", **number))["restored"])
        self.assertEqual(len(self.writes), 1)

    async def test_overlap(self):
        number = await self.begin()
        with self.assertRaises(ValueError):
            await self.begin()
        await self.request("finish", **number)
        self.assertEqual(len(self.writes), 2)

    async def test_missing_and_mislabeled(self):
        members = self.hass.config_entries.async_get_entry("entry").data["entities"]
        members.pop(SEGMENTS[-1])
        with self.assertRaisesRegex(ValueError, "missing"):
            await self.request("describe")
        with patch.object(lab.er, "async_entries_for_device", return_value=[]):
            self.assertEqual(
                (await self.request("describe"))["segments"], SEGMENTS[:15]
            )
        self.devices[SEGMENTS[0]].unique_id = "gv2mqtt-table-4"
        with self.assertRaisesRegex(ValueError, "consecutive"):
            await self.request("describe")
        self.assertFalse(self.writes)

    async def test_abort_during_request_still_restores(self):
        changed = asyncio.Event()
        current = lab.Reading(170, 0)

        async def change(level):
            nonlocal current
            current = lab.Reading(level, current.updated + 1)
            changed.set()
            await asyncio.sleep(0.01)

        pulse = lab.Pulse()
        request = asyncio.create_task(
            pulse.begin(lambda: current, change, self.hass.async_create_task)
        )
        await changed.wait()
        request.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await request
        self.assertTrue(await pulse.finish(1))
        self.assertEqual(current, lab.Reading(170, 2))

    async def test_slow_command_is_bounded_and_restored(self):
        current = lab.Reading(220, 0)

        async def slow(level):
            nonlocal current
            current = lab.Reading(level, current.updated + 1)
            if level == 48:
                await asyncio.sleep(2)

        pulse = lab.Pulse()
        with self.assertRaisesRegex(ValueError, "Dim not confirmed"):
            await pulse.begin(lambda: current, slow, self.hass.async_create_task)
        self.assertEqual(current, lab.Reading(220, 2))

    async def test_failed_restore_is_reported(self):
        current = lab.Reading(220, 0)

        async def fail(level):
            nonlocal current
            if level == 220:
                raise RuntimeError("offline")
            current = lab.Reading(level, 1)

        pulse = lab.Pulse()
        number = await pulse.begin(lambda: current, fail, self.hass.async_create_task)
        self.assertFalse(await pulse.finish(number))
        self.assertFalse(await pulse.finish(number + 1))

    async def test_guards(self):
        with self.assertRaises(Unauthorized):
            await self.request("describe", admin=False)
        with self.assertRaises(vol.Invalid):
            await self.request("pulse", segment=0, expected=SEGMENTS)
        with self.assertRaises(ValueError):
            await self.request("pulse", segment=1, expected=SEGMENTS[::-1])
        with self.assertRaises(vol.Invalid):
            lab.CONFIG_SCHEMA(
                {lab.DOMAIN: {"group": GROUP, "segments": [SEGMENTS[0]] * 16}}
            )
        self.devices[SEGMENTS[0]].device_id = "different"
        with self.assertRaises(ValueError):
            await self.begin()
        self.devices[SEGMENTS[0]].device_id = "strip"
        self.hass.states.async_set(SEGMENTS[0], "off")
        with self.assertRaises(ValueError):
            await self.begin()
        self.assertFalse(self.writes)


if __name__ == "__main__":
    unittest.main()
