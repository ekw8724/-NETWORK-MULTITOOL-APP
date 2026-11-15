"""Generic ToolScreen and UI input controller for Net Toolkit.

Implements real-time debounced input validation, visual state updates
(green/red styling, type badges), run blocking, and local history persistence.
Designed for Kivy on Android with a headless fallback for CLI/unittest execution.
"""

from __future__ import annotations

import json
import os
import threading
from typing import Any, Callable, Dict, List, Optional

from .tool import Field, Tool
from .validate import DetectionResult

# Try importing real Kivy widgets; if in headless/testing environment, use clean stubs
try:
    from kivy.clock import Clock
    from kivy.uix.boxlayout import BoxLayout
    from kivy.uix.button import Button
    from kivy.uix.label import Label
    from kivy.uix.screenmanager import Screen
    from kivy.uix.textinput import TextInput
    KIVY_AVAILABLE = True
except ImportError:
    KIVY_AVAILABLE = False

    class Screen:  # type: ignore
        def __init__(self, **kwargs):
            self.name = kwargs.get("name", "")
            self.children = []

        def add_widget(self, widget):
            self.children.append(widget)

    class BoxLayout:  # type: ignore
        def __init__(self, **kwargs):
            self.orientation = kwargs.get("orientation", "vertical")
            self.children = []

        def add_widget(self, widget):
            self.children.append(widget)

    class Label:  # type: ignore
        def __init__(self, **kwargs):
            self.text = kwargs.get("text", "")
            self.color = kwargs.get("color", (1, 1, 1, 1))

    class TextInput:  # type: ignore
        def __init__(self, **kwargs):
            self.text = kwargs.get("text", "")
            self.hint_text = kwargs.get("hint_text", "")
            self.background_color = kwargs.get("background_color", (0.1, 0.1, 0.15, 1))
            self.foreground_color = kwargs.get("foreground_color", (1, 1, 1, 1))

    class Button:  # type: ignore
        def __init__(self, **kwargs):
            self.text = kwargs.get("text", "")
            self.disabled = kwargs.get("disabled", False)

    class _ClockStub:
        @staticmethod
        def schedule_once(callback: Callable, timeout: float = 0.0):
            def _runner():
                try:
                    callback(timeout)
                except TypeError:
                    callback()
            timer = threading.Timer(timeout, _runner)
            timer.daemon = True
            timer.start()
            return timer

        @staticmethod
        def unschedule(timer):
            if hasattr(timer, "cancel"):
                timer.cancel()

    Clock = _ClockStub()  # type: ignore


# Color palette for validation states (RGBA)
COLOR_VALID_GREEN = (0.13, 0.77, 0.37, 1.0)    # #22c55e
COLOR_INVALID_RED = (0.94, 0.27, 0.33, 1.0)    # #ef4444
COLOR_NEUTRAL = (0.15, 0.15, 0.22, 1.0)
COLOR_TEXT_WHITE = (0.95, 0.95, 0.98, 1.0)


class HistoryStorage:
    """Stores the last 10 valid inputs per tool in local file storage."""

    def __init__(self, file_path: Optional[str] = None):
        if file_path is None:
            home = os.path.expanduser("~")
            self.file_path = os.path.join(home, ".nettoolkit_history.json")
        else:
            self.file_path = file_path

    def load(self) -> Dict[str, List[str]]:
        if not os.path.exists(self.file_path):
            return {}
        try:
            with open(self.file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def get_suggestions(self, tool_id: str) -> List[str]:
        data = self.load()
        return data.get(tool_id, [])

    def record_valid(self, tool_id: str, value: str) -> None:
        clean = value.strip()
        if not clean:
            return
        data = self.load()
        items = data.get(tool_id, [])
        # Move to front, remove duplicates
        if clean in items:
            items.remove(clean)
        items.insert(0, clean)
        # Cap at 10 items
        data[tool_id] = items[:10]
        try:
            with open(self.file_path, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
        except Exception:
            pass


class FieldState:
    """Holds runtime UI validation state for a single input field."""

    def __init__(self, field_def: Field):
        self.field_def = field_def
        self.raw_text: str = field_def.default
        self.is_valid: bool = False
        self.detected_kind: str = "empty"
        self.badge_text: str = ""
        self.error_message: str = ""
        self.border_color = COLOR_NEUTRAL
        self.pending_timer: Any = None


class ToolScreen(Screen):
    """Generic tool screen for Net Toolkit.

    Dynamically builds text inputs based on the Tool's fields, enforces live
    debounced validation, displays visual feedback (green/red borders and type
    badges), remembers recent valid inputs, and blocks execution when input is invalid.
    """

    def __init__(self, tool: Tool, storage_path: Optional[str] = None, **kwargs):
        super().__init__(**kwargs)
        self.tool = tool
        self.storage = HistoryStorage(storage_path)
        self.fields_state: Dict[str, FieldState] = {}
        self.run_blocked: bool = False
        self.run_status_message: str = ""

        # UI Widget references
        self.input_widgets: Dict[str, Any] = {}
        self.badge_labels: Dict[str, Any] = {}
        self.error_labels: Dict[str, Any] = {}
        self.run_button: Optional[Any] = None

        self._build_screen()

    def _build_screen(self):
        """Constructs layout and widgets for each tool field."""
        layout = BoxLayout(orientation="vertical")

        for fld in self.tool.fields:
            state = FieldState(fld)
            self.fields_state[fld.name] = state

            # Input row
            txt_input = TextInput(
                text=fld.default,
                hint_text=fld.hint or f"Enter {fld.label}",
            )
            # Bind text change
            if hasattr(txt_input, "bind"):
                txt_input.bind(text=lambda instance, val, name=fld.name: self.on_text_change(name, val))

            # Small type badge label
            badge_label = Label(text="", color=COLOR_VALID_GREEN)
            # One-line error message label
            error_label = Label(text="", color=COLOR_INVALID_RED)

            self.input_widgets[fld.name] = txt_input
            self.badge_labels[fld.name] = badge_label
            self.error_labels[fld.name] = error_label

            layout.add_widget(txt_input)
            layout.add_widget(badge_label)
            layout.add_widget(error_label)

            # Perform initial validation on default value
            if fld.default:
                self._validate_field_now(fld.name, fld.default)

        # Run / Start button
        self.run_button = Button(text=f"Run {self.tool.title}")
        if hasattr(self.run_button, "bind"):
            self.run_button.bind(on_release=lambda instance: self.on_submit())
        layout.add_widget(self.run_button)

        self.add_widget(layout)

    def on_text_change(self, field_name: str, new_text: str):
        """Called immediately on every keystroke.

        Clears the error immediately and debounces validation by ~300ms.
        """
        state = self.fields_state.get(field_name)
        if not state:
            return

        state.raw_text = new_text

        # 1. Immediately clear error message while the user is actively typing
        state.error_message = ""
        self._update_error_widget(field_name, "")

        # 2. Cancel any pending debounced validation timer
        if state.pending_timer:
            Clock.unschedule(state.pending_timer)
            state.pending_timer = None

        # 3. Schedule validation after 300 ms debounce
        state.pending_timer = Clock.schedule_once(
            lambda dt=0: self._validate_field_now(field_name, state.raw_text),
            0.30,
        )

    def _validate_field_now(self, field_name: str, raw_text: str) -> DetectionResult:
        """Executes the validation check for a field and updates UI visual state."""
        state = self.fields_state.get(field_name)
        if not state:
            return DetectionResult(ok=False, kind="invalid", normalized="", message="Unknown field")

        res = state.field_def.validate_input(raw_text)

        if res.ok:
            state.is_valid = True
            state.detected_kind = res.kind
            state.border_color = COLOR_VALID_GREEN
            state.error_message = ""

            badge_text = {
                "ipv4": "IPv4 address",
                "ipv6": "IPv6 address",
                "hostname": "Hostname",
                "url": "Web URL",
                "cidr": f"CIDR subnet (/{res.prefix})",
                "host_port": f"Host:Port ({res.port})",
            }.get(res.kind, res.kind.capitalize())
            state.badge_text = badge_text

            self._update_badge_widget(field_name, badge_text)
            self._update_error_widget(field_name, "")
            self._update_border_widget(field_name, COLOR_VALID_GREEN)
        else:
            state.is_valid = False
            state.detected_kind = "invalid"
            state.border_color = COLOR_INVALID_RED
            state.badge_text = ""
            state.error_message = res.message

            self._update_badge_widget(field_name, "")
            self._update_error_widget(field_name, res.message)
            self._update_border_widget(field_name, COLOR_INVALID_RED)

        return res

    def on_submit(self) -> bool:
        """Executed when user taps Run or submits.

        Validates all fields synchronously. If any field is invalid, blocks Run
        and displays the reason. If all are valid, saves inputs to history and proceeds.
        """
        all_valid = True

        for name, state in self.fields_state.items():
            # Force immediate validation
            res = self._validate_field_now(name, state.raw_text)
            if not res.ok:
                all_valid = False

        if not all_valid:
            self.run_blocked = True
            first_invalid = next((s for s in self.fields_state.values() if not s.is_valid), None)
            reason = first_invalid.error_message if first_invalid else "Please correct invalid inputs"
            self.run_status_message = f"Cannot run: {reason}"
            return False

        # All valid: Record to history and run
        self.run_blocked = False
        self.run_status_message = "Ready"

        for name, state in self.fields_state.items():
            self.storage.record_valid(self.tool.id, state.raw_text)

        if self.tool.run_action:
            self.tool.run_action({name: state.raw_text for name, state in self.fields_state.items()})

        return True

    def get_suggestions(self) -> List[str]:
        """Returns recent valid inputs for this tool from local storage."""
        return self.storage.get_suggestions(self.tool.id)

    # UI widget styling helpers
    def _update_badge_widget(self, field_name: str, text: str):
        lbl = self.badge_labels.get(field_name)
        if lbl:
            lbl.text = text

    def _update_error_widget(self, field_name: str, text: str):
        lbl = self.error_labels.get(field_name)
        if lbl:
            lbl.text = text

    def _update_border_widget(self, field_name: str, color: tuple):
        inp = self.input_widgets.get(field_name)
        if inp and hasattr(inp, "background_color"):
            # Subtle tint based on validation color
            inp.background_color = (color[0] * 0.2 + 0.1, color[1] * 0.2 + 0.1, color[2] * 0.2 + 0.1, 1)


class TerminalView(BoxLayout):
    """Terminal Emulator Screen with ANSI escape sequence handling (pyte) and mobile keybar.

    Provides high-contrast terminal emulation suitable for htop, vim, and interactive shells.
    Includes an extra virtual key row: esc, tab, ctrl, alt, ^C, and arrow keys.
    """

    def __init__(
        self,
        columns: int = 80,
        lines: int = 24,
        on_key_send: Optional[Callable[[str], None]] = None,
        **kwargs,
    ):
        super().__init__(orientation="vertical", **kwargs)
        self.columns = columns
        self.lines = lines
        self.on_key_send = on_key_send

        # Try pyte emulator
        try:
            import pyte  # type: ignore
            self.pyte_screen = pyte.Screen(columns, lines)
            self.pyte_stream = pyte.Stream(self.pyte_screen)
            self._has_pyte = True
        except ImportError:
            self.pyte_screen = None
            self.pyte_stream = None
            self._has_pyte = False
            self._buffer_lines: List[str] = []

        # Terminal Screen display label
        self.screen_label = Label(
            text="[Net Toolkit Virtual Terminal]\n",
            color=COLOR_TEXT_WHITE,
        )
        self.add_widget(self.screen_label)

        # Mobile Extra Key Row
        self.keybar = BoxLayout(orientation="horizontal")
        self._build_keybar()
        self.add_widget(self.keybar)

    def _build_keybar(self):
        """Constructs mobile virtual key buttons."""
        keys = [
            ("ESC", "\x1b"),
            ("TAB", "\t"),
            ("CTRL", "^"),
            ("ALT", "alt"),
            ("^C", "\x03"),
            ("▲", "\x1b[A"),
            ("▼", "\x1b[B"),
            ("◀", "\x1b[D"),
            ("▶", "\x1b[C"),
        ]
        for label, code in keys:
            btn = Button(text=label)
            if hasattr(btn, "bind"):
                btn.bind(on_release=lambda inst, k=code: self.send_key(k))
            self.keybar.add_widget(btn)

    def send_key(self, code: str) -> None:
        """Sends a key sequence to the connected session or callback."""
        if self.on_key_send:
            self.on_key_send(code)

    def feed(self, text: str) -> None:
        """Feeds streaming terminal output with ANSI escape parsing."""
        if self._has_pyte and self.pyte_stream:
            self.pyte_stream.feed(text)
            rendered = "\n".join(self.pyte_screen.display)
            self.screen_label.text = rendered
        else:
            # Fallback text buffering
            # Strip simple ANSI escape codes if pyte is missing
            clean_text = re.sub(r"\x1b\[[0-9;]*[a-zA-Z]", "", text)
            self._buffer_lines.append(clean_text)
            if len(self._buffer_lines) > self.lines:
                self._buffer_lines = self._buffer_lines[-self.lines:]
            self.screen_label.text = "\n".join(self._buffer_lines)

    def clear(self) -> None:
        """Clears terminal screen."""
        if self._has_pyte and self.pyte_screen:
            self.pyte_screen.reset()
            self.screen_label.text = ""
        else:
            self._buffer_lines = []
            self.screen_label.text = ""


class SSHToolScreen(Screen):
    """Custom mobile-optimized interactive SSH Multitool screen.

    Features:
    - Session tab switcher preserving open connections when leaving the screen.
    - Embedded Pyte terminal emulator with mobile sticky modifier key row.
    - One-tap snippets bar with safety confirmation dialogs for dangerous commands.
    - Connection health telemetry (latency, reconnect countdown, status badges).
    - Cross-tool link ingestion from Port Scanner, LAN scan, and DNS lookup.
    """

    def __init__(self, tool: Tool, **kwargs):
        super().__init__(name="ssh_terminal", **kwargs)
        self.tool = tool
        self.active_session_id: Optional[str] = None
        self.current_session: Optional[Any] = None

        # Build UI layout
        self.root_layout = BoxLayout(orientation="vertical")

        # Top Session & Status Bar
        self.top_bar = BoxLayout(orientation="horizontal")
        self.session_title_label = Label(text="No Active Session", color=COLOR_TEXT_WHITE)
        self.status_badge = Label(text="[DISCONNECTED]", color=COLOR_NEUTRAL)
        self.top_bar.add_widget(self.session_title_label)
        self.top_bar.add_widget(self.status_badge)
        self.root_layout.add_widget(self.top_bar)

        # Connection Control Bar
        self.control_bar = BoxLayout(orientation="horizontal")
        self.target_input = TextInput(text="root@127.0.0.1:22", hint_text="user@host[:port]")
        self.btn_connect = Button(text="Connect")
        self.btn_disconnect = Button(text="Disconnect")
        if hasattr(self.btn_connect, "bind"):
            self.btn_connect.bind(on_release=lambda inst: self.on_connect_tap())
            self.btn_disconnect.bind(on_release=lambda inst: self.on_disconnect_tap())

        self.control_bar.add_widget(self.target_input)
        self.control_bar.add_widget(self.btn_connect)
        self.control_bar.add_widget(self.btn_disconnect)
        self.root_layout.add_widget(self.control_bar)

        # Snippets Quick Bar
        self.snippets_bar = BoxLayout(orientation="horizontal")
        self._build_snippets_bar()
        self.root_layout.add_widget(self.snippets_bar)

        # Terminal Emulator View
        from .terminal import PyteTerminal
        self.terminal = PyteTerminal(on_key_send=self.on_terminal_key, on_resize=self.on_terminal_resize)
        self.root_layout.add_widget(self.terminal)

        self.add_widget(self.root_layout)

    def _build_snippets_bar(self):
        snippets = [
            ("Disk", "df -h"),
            ("Mem", "free -m && uptime"),
            ("Ports", "ss -tulpn 2>/dev/null || netstat -tulpn"),
            ("Top", "ps aux --sort=-%cpu | head -n 10"),
            ("Logs", "tail -n 30 /var/log/syslog 2>/dev/null || dmesg | tail -n 30"),
        ]
        for label, cmd in snippets:
            btn = Button(text=label)
            if hasattr(btn, "bind"):
                btn.bind(on_release=lambda inst, c=cmd: self.run_snippet_command(c))
            self.snippets_bar.add_widget(btn)

    def on_connect_tap(self):
        """Starts a session via the central SessionManager."""
        from .session_manager import DEFAULT_SESSION_MANAGER
        raw = self.target_input.text.strip()
        if not raw:
            return

        from .tools.ssh import parse_ssh_target
        try:
            user, host, port = parse_ssh_target(raw)
        except Exception as e:
            self.status_badge.text = f"[ERROR: {e}]"
            return

        session = DEFAULT_SESSION_MANAGER.create_session(
            host=host,
            port=port,
            user=user,
            on_output=self.terminal.feed_output,
            on_status_change=self.on_session_status_change,
        )
        self.active_session_id = session.state.id
        self.current_session = session
        self.session_title_label.text = f"{user}@{host}:{port}"
        self.status_badge.text = "[CONNECTING...]"
        session.connect()

    def on_disconnect_tap(self):
        if self.current_session:
            self.current_session.disconnect()
            self.status_badge.text = "[CLOSED]"

    def on_terminal_key(self, key_text: str):
        if self.current_session:
            self.current_session.send_input(key_text)

    def on_terminal_resize(self, cols: int, rows: int):
        if self.current_session:
            self.current_session.change_terminal_size(cols, rows)

    def on_session_status_change(self, new_status: str, state: Any):
        if new_status == "connected":
            lat = f" ({state.latency_ms}ms)" if state.latency_ms else ""
            self.status_badge.text = f"[CONNECTED{lat}]"
        elif new_status == "reconnecting":
            self.status_badge.text = f"[RECONNECTING in {state.reconnect_countdown}s...]"
        elif new_status == "closed":
            self.status_badge.text = "[CLOSED]"
        elif new_status == "error":
            self.status_badge.text = f"[ERROR: {state.last_error}]"

    def run_snippet_command(self, cmd: str):
        """Executes a routine snippet on the active session."""
        if not self.current_session:
            self.status_badge.text = "[NOT CONNECTED]"
            return

        from .snippets import check_command_safety
        is_dang, reason = check_command_safety(cmd)
        if is_dang:
            # Danger guardrail
            self.terminal.feed_output(f"\r\n[WARNING: Blocked dangerous command: {reason}]\r\n")
            return

        self.current_session.send_input(cmd + "\r")

    def load_from_cross_tool_link(self, link_data: dict):
        """Pre-fills target from Port Scan (port 22), LAN Discovery, or DNS."""
        target = link_data.get("target") or f"{link_data.get('user', 'root')}@{link_data.get('host')}:{link_data.get('port', 22)}"
        self.target_input.text = target
        self.session_title_label.text = f"Target: {target}"


def create_tool_screen(tool: Tool, **kwargs) -> Screen:
    """Factory helper: invokes tool's custom screen_factory if defined, or generic ToolScreen."""
    if tool.screen_factory:
        return tool.screen_factory(tool, **kwargs)
    return ToolScreen(tool, **kwargs)


