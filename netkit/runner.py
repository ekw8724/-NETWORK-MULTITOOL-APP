"""Tool Runner and Session Lifecycle Management for Net Toolkit.

Manages execution lifecycle, thread management, clean cancellation,
and real-time event forwarding without resource leaks.
"""

from __future__ import annotations

import threading
from typing import Any, Callable, Dict, List, Optional

from .events import Event
from .inputs import ValidationError, check_params
from .tool import Tool


class Session:
    """Represents an active or completed execution session for a network tool.

    Handles parameter validation, background thread execution, clean Stop
    cancellation, and event stream forwarding to UI callbacks.
    """

    def __init__(
        self,
        tool: Tool,
        params: Dict[str, Any],
        on_event: Optional[Callable[[Event], None]] = None,
        runner_fn: Optional[Callable[..., Any]] = None,
    ):
        self.tool = tool
        self.raw_params = dict(params)
        self.on_event = on_event
        self.runner_fn = runner_fn or tool.run_action
        self.events: List[Event] = []

        self._thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._is_running = False
        self._lock = threading.Lock()
        self._cancelled = False

    @property
    def is_running(self) -> bool:
        with self._lock:
            return self._is_running

    @property
    def is_cancelled(self) -> bool:
        return self._cancelled

    def emit(self, event: Event) -> None:
        """Records an event and invokes the listener callback."""
        with self._lock:
            self.events.append(event)
        if self.on_event:
            try:
                self.on_event(event)
            except Exception:
                pass

    def start(self) -> None:
        """Starts tool execution on a dedicated background thread."""
        with self._lock:
            if self._is_running:
                return
            self._is_running = True
            self._cancelled = False
            self._stop_event.clear()

        self._thread = threading.Thread(
            target=self._run_wrapper,
            name=f"NetKit-{self.tool.id}",
            daemon=True,
        )
        self._thread.start()

    def _run_wrapper(self) -> None:
        """Internal execution wrapper with pre-validation and error traps."""
        try:
            # 1. Strict parameter validation before any network socket creation
            try:
                validated = check_params(self.tool, self.raw_params)
            except ValidationError as ve:
                err_msg = str(ve)
                self.emit(Event("error", text=err_msg, data={"error": err_msg, "verified": False}))
                self.emit(
                    Event(
                        "done",
                        text=f"Validation failed: {err_msg}",
                        data={"status": "failed", "verified": False, "reason": err_msg},
                    )
                )
                return

            if not self.runner_fn:
                err_msg = f"No execution runner available for tool '{self.tool.id}'"
                self.emit(Event("error", text=err_msg, data={"error": err_msg, "verified": False}))
                self.emit(
                    Event(
                        "done",
                        text=err_msg,
                        data={"status": "failed", "verified": False, "reason": err_msg},
                    )
                )
                return

            # Pass stop_event to runner if accepted
            run_kwargs = dict(validated)
            run_kwargs["_stop_event"] = self._stop_event
            run_kwargs["_session"] = self

            result = self.runner_fn(run_kwargs)

            # If runner returned an iterable / generator of Events
            if hasattr(result, "__iter__") and not isinstance(result, (str, bytes, dict)):
                for ev in result:
                    if self._stop_event.is_set():
                        self._cancelled = True
                        self.emit(
                            Event(
                                "done",
                                text="Execution cancelled by user",
                                data={"status": "cancelled", "verified": False},
                            )
                        )
                        return

                    if isinstance(ev, Event):
                        self.emit(ev)
                    elif isinstance(ev, str):
                        self.emit(Event("line", ev))

            elif isinstance(result, Event):
                self.emit(result)

        except Exception as exc:
            err_msg = f"Execution error: {exc}"
            self.emit(Event("error", text=err_msg, data={"error": str(exc), "verified": False}))
            self.emit(
                Event(
                    "done",
                    text=err_msg,
                    data={"status": "failed", "verified": False, "reason": str(exc)},
                )
            )

        finally:
            with self._lock:
                self._is_running = False

    def stop(self) -> None:
        """Requests clean and immediate cancellation of the active session."""
        self._stop_event.set()
        self._cancelled = True

    def wait(self, timeout: Optional[float] = None) -> bool:
        """Blocks until the background thread completes or timeout expires."""
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=timeout)
            return not self._thread.is_alive()
        return True
