"""Tool Registry and Event Stream Architecture for Net Toolkit.

Implements the unified event stream (line, stat, done, error) and tool registration.
Enables new network tools to be added with zero UI code: the generic ToolScreen
automatically inspects the tool's Field definitions, applies real-time validation,
and maps the event stream directly to the terminal, latency graphs, and status badges.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Iterator, List, Optional, Type

from .events import Event
from .tool import Field, Tool


class ToolRegistry:
    """Central registry for all Net Toolkit tools.

    Provides registration, discovery, and instantiation. Adding a new tool to
    Net Toolkit requires ONLY defining a Tool with its Fields and an execution
    generator yielding Events. Zero UI code is required.
    """

    _registry: Dict[str, Tool] = {}
    _runners: Dict[str, Callable[[Dict[str, Any]], Iterator[Event]]] = {}

    @classmethod
    def register(
        cls,
        tool: Tool,
        runner: Optional[Callable[[Dict[str, Any]], Iterator[Event]]] = None,
    ) -> Tool:
        """Registers a tool instance and optional execution generator."""
        cls._registry[tool.id] = tool
        if runner:
            cls._runners[tool.id] = runner
        elif tool.run_action:
            # If tool has run_action returning/yielding events, wrap it
            cls._runners[tool.id] = tool.run_action
        return tool

    @classmethod
    def register_runner(cls, tool_id: str, runner: Callable[[Dict[str, Any]], Iterator[Event]]) -> None:
        """Attaches an execution runner generator to a registered tool."""
        if tool_id not in cls._registry:
            raise KeyError(f"Tool '{tool_id}' not found in registry. Register tool first.")
        cls._runners[tool_id] = runner

    @classmethod
    def get(cls, tool_id: str) -> Optional[Tool]:
        """Retrieves a registered Tool by its ID."""
        return cls._registry.get(tool_id)

    @classmethod
    def list_all(cls) -> List[Tool]:
        """Returns all registered tools in insertion order."""
        return list(cls._registry.values())

    @classmethod
    def clear(cls) -> None:
        """Clears the registry (useful for test isolation)."""
        cls._registry.clear()
        cls._runners.clear()

    @classmethod
    def run_stream(cls, tool_id: str, params: Dict[str, Any]) -> Iterator[Event]:
        """Executes a tool and yields the unified event stream.

        Validates all inputs against the tool's Field definitions before execution.
        If validation fails, immediately yields an 'error' event and halts,
        ensuring network sockets are never touched with invalid inputs.
        """
        tool = cls.get(tool_id)
        if not tool:
            yield Event("error", f"Tool '{tool_id}' not found in registry")
            return

        # Pre-execution validation check
        for fld in tool.fields:
            val = params.get(fld.name, fld.default)
            res = fld.validate_input(str(val))
            if not res.ok:
                yield Event("error", f"Validation error on [{fld.label}]: {res.message}")
                yield Event("done", {"status": "failed", "reason": res.message})
                return

        runner = cls._runners.get(tool_id)
        if not runner:
            yield Event("error", f"No execution runner registered for tool '{tool_id}'")
            return

        try:
            results = runner(params)
            if hasattr(results, "__iter__"):
                for ev in results:
                    if isinstance(ev, Event):
                        yield ev
                    else:
                        yield Event("line", str(ev))
            else:
                yield Event("done", {"result": results})
        except Exception as exc:
            yield Event("error", f"Tool execution failed: {str(exc)}")
            yield Event("done", {"status": "error", "error": str(exc)})


# ==============================================================================
# Example: Adding a Brand New Tool With Zero UI Code
# ==============================================================================
# To add a tool (e.g. Echo Probe, HTTP Header Inspector, or NTP query),
# simply declare the Tool and its Fields, then write the generator:

SAMPLE_ECHO_TOOL = Tool(
    id="echo_probe",
    title="Echo Probe",
    description="Diagnostic test probe emitting simulated telemetry",
    fields=[
        Field(
            name="target",
            label="Target Host",
            default="1.1.1.1",
            hint="Enter an IP or hostname",
            accepts=("ip", "hostname"),
        ),
    ],
)


def _sample_echo_runner(params: Dict[str, Any]) -> Iterator[Event]:
    target = params.get("target", "1.1.1.1")
    yield Event("line", f"Echo probe started towards {target}")
    yield Event("stat", {"step": 1, "latency_ms": 12.4, "status": "ok"})
    yield Event("line", f"Received reply from {target}: bytes=64 time=12.4ms")
    yield Event("stat", {"step": 2, "latency_ms": 11.8, "status": "ok"})
    yield Event("done", {"summary": "Completed 2 probes", "avg_ms": 12.1})


# Register standard default tools
from .tools.dns import TOOL as DNS_TOOL
from .tools.ipcalc import TOOL as IP_CALC_TOOL
from .tools.ping import TOOL as PING_TOOL
from .tools.portscan import TOOL as PORT_SCAN_TOOL
from .tools.ssh import TOOL as SSH_TOOL

ToolRegistry.register(PING_TOOL)
ToolRegistry.register(DNS_TOOL)
ToolRegistry.register(PORT_SCAN_TOOL)
ToolRegistry.register(IP_CALC_TOOL)
ToolRegistry.register(SSH_TOOL)
ToolRegistry.register(SAMPLE_ECHO_TOOL, _sample_echo_runner)
