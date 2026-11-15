"""Standardized event stream architecture for Net Toolkit.

Events:
    - 'line': Streaming textual output (terminal log, command output, status message)
    - 'stat': Real-time numeric telemetry dictionary for charts and gauges
    - 'error': Non-fatal or fatal error message string with failure metadata
    - 'done': Final execution summary upon completion, including verification state
"""

from __future__ import annotations

import time
from typing import Any, Optional

VALID_EVENT_KINDS = {"line", "stat", "done", "error"}


class Event:
    """Represents a single event in Net Toolkit's unified streaming pipeline.

    Supports both (kind, text, data) signature and legacy (type, data) calls
    for backwards compatibility with existing tests and UI components.
    """

    def __init__(
        self,
        kind: Optional[str] = None,
        text: Any = "",
        data: Any = None,
        timestamp: Optional[float] = None,
        type: Optional[str] = None,
    ):
        event_kind = kind or type or "line"
        if event_kind not in VALID_EVENT_KINDS:
            raise ValueError(f"Invalid event type '{event_kind}'. Must be one of {VALID_EVENT_KINDS}")

        self.kind = event_kind
        self.timestamp = timestamp if timestamp is not None else time.time()

        if data is not None:
            self.text = str(text) if text is not None else ""
            self.data = data
        else:
            if isinstance(text, str):
                self.text = text
                self.data = text
            elif isinstance(text, (dict, list, int, float, bool)) or text is None:
                self.text = ""
                self.data = text
            else:
                self.text = str(text)
                self.data = text

    @property
    def type(self) -> str:
        """Alias for kind, ensuring compatibility with code accessing event.type."""
        return self.kind

    @type.setter
    def type(self, value: str) -> None:
        if value not in VALID_EVENT_KINDS:
            raise ValueError(f"Invalid event type '{value}'. Must be one of {VALID_EVENT_KINDS}")
        self.kind = value

    def is_verified(self) -> bool:
        """Checks if event data asserts verified status."""
        if isinstance(self.data, dict):
            return bool(self.data.get("verified", False))
        return False

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind,
            "type": self.kind,
            "text": self.text,
            "data": self.data,
            "timestamp": self.timestamp,
        }

    def __repr__(self) -> str:
        return f"Event(kind={self.kind!r}, text={self.text!r}, data={self.data!r})"

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Event):
            return False
        return (
            self.kind == other.kind
            and self.text == other.text
            and self.data == other.data
        )
