"""Opt-in development component for one configured Govee2MQTT test strip."""

import re

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import Context
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from .pulse import Pulse, Reading

DOMAIN = "lightener_segment_lab"
LIGHT = vol.All(cv.entity_id, vol.Match(r"^light\."))
CONFIG_SCHEMA = vol.Schema(
    {
        vol.Required(DOMAIN): vol.Schema(
            {
                vol.Required("group"): LIGHT,
            }
        )
    },
    extra=vol.ALLOW_EXTRA,
)


async def async_setup(hass, config):
    """Expose one admin-only endpoint. The browser never supplies a service target."""
    group = config[DOMAIN]["group"]
    pulse = Pulse()

    def read(entity):
        state = hass.states.get(entity)
        if not state or state.state != "on" or state.attributes.get("effect"):
            raise ValueError("Use steady, lit segments with effects off.")
        level = state.attributes.get("brightness")
        if type(level) is not int or not 1 <= level <= 255:
            raise ValueError("Segment brightness unavailable.")
        return Reading(level, state.last_updated)

    def check():
        registry = er.async_get(hass)
        entry = registry.async_get(group)
        if not entry or entry.platform != "lightener_studio":
            raise ValueError("The configured group is not a Lightener Studio group.")
        config_entry = hass.config_entries.async_get_entry(entry.config_entry_id)
        members = config_entry.data.get("entities", {}) if config_entry else {}
        if len(members) not in (15, 16):
            raise ValueError("Use a group with all 15 or 16 segments of one strip.")
        by_index = {}
        devices = set()
        for entity in members:
            item = registry.async_get(entity)
            if (
                not item
                or item.platform != "mqtt"
                or not item.device_id
                or not entity.startswith("light.")
            ):
                raise ValueError("Only registered MQTT segment lights are supported.")
            match = re.fullmatch(r"(gv2mqtt-.+)-(0|[1-9][0-9]?)", item.unique_id or "")
            if not match:
                raise ValueError("Expected Govee2MQTT segment lights only.")
            devices.add((item.device_id, match[1]))
            by_index[int(match[2])] = entity
            if read(entity).level < 128:
                raise ValueError("All segments must be at least 50% bright.")
        if len(devices) != 1 or set(by_index) != set(range(len(members))):
            raise ValueError(
                "Use consecutive segments from one device, starting at 001."
            )
        device_id, prefix = devices.pop()
        for sibling in er.async_entries_for_device(
            registry, device_id, include_disabled_entities=True
        ):
            if (
                sibling.platform == "mqtt"
                and sibling.entity_id.startswith("light.")
                and re.fullmatch(
                    re.escape(prefix) + r"-[0-9]+", sibling.unique_id or ""
                )
                and sibling.entity_id not in members
            ):
                raise ValueError("A segment of this device is missing from the group.")
        return [by_index[i] for i in range(len(members))]

    @websocket_api.websocket_command(
        {
            vol.Required("type"): DOMAIN + "/scan",
            vol.Required("action"): vol.In(["describe", "pulse", "finish"]),
            vol.Optional("segment"): vol.All(int, vol.Range(min=1, max=16)),
            vol.Optional("expected"): [LIGHT],
            vol.Optional("number"): int,
        }
    )
    @websocket_api.require_admin
    @websocket_api.async_response
    async def scan(hass, connection, msg):
        try:
            if msg["action"] == "describe":
                segments = check()
                result = {"group": group, "segments": segments}
            elif msg["action"] == "finish":
                result = {"restored": await pulse.finish(msg.get("number", -1))}
            else:
                segments = check()
                if not 1 <= msg.get("segment", 0) <= len(
                    segments
                ) or segments != msg.get("expected"):
                    raise ValueError("Segment list changed. Reload the camera card.")
                entity = segments[msg["segment"] - 1]
                context = Context(user_id=connection.user.id)

                async def write(level):
                    await hass.services.async_call(
                        "light",
                        "turn_on",
                        {"entity_id": entity, "brightness": level},
                        blocking=True,
                        context=context,
                    )

                number = await pulse.begin(
                    lambda: read(entity), write, hass.async_create_task
                )
                result = {"number": number}
        except ValueError as err:
            connection.send_error(msg["id"], "scan_unavailable", str(err))
            return
        connection.send_result(msg["id"], result)

    websocket_api.async_register_command(hass, scan)
    return True
