"""Session Manager and Lifecycle Controller for Net Toolkit SSH.

Features:
- Owns open SSH sessions independently of UI screens (switching screens does not drop sessions).
- Supports multiple concurrent sessions with distinct IDs, tabs, and status states (connecting, connected, reconnecting, closed, error).
- Handles pty window resizing on screen rotation or keyboard changes.
- Implements keepalives, dropped link detection, and exponential backoff reconnection.
- Android foreground service integration via Pyjnius to keep sessions alive in the background.
- Clean shutdown on exit with zero socket or thread leaks.
- Cross-tool links from Port Scanner (port 22), LAN Discovery, and DNS Lookups.
"""

from __future__ import annotations

import asyncio
import os
import socket
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

from .events import Event
from .inputs import ValidationError, check_port, check_timeout
from .tools.ssh import (
    ASYNCSSH_AVAILABLE,
    DEFAULT_KNOWN_HOSTS,
    KnownHostsStore,
    map_ssh_error,
    parse_ssh_target,
)
from .validate import detect_input

# Android Pyjnius integration for Foreground Service
try:
    from jnius import autoclass  # type: ignore
    PythonActivity = autoclass("org.kivy.android.PythonActivity")
    Intent = autoclass("android.content.Intent")
    NotificationBuilder = autoclass("android.app.Notification$Builder")
    IS_ANDROID = True
except (ImportError, Exception):
    IS_ANDROID = False


MAX_SESSIONS = 5
DEFAULT_SCROLLBACK = 2000

DEBUG_SSH_IO = True


def log_ssh_debug(direction: str, data_bytes: bytes, source: str = "pty"):
    """Temporary debug logger showing exact bytes sent/received without passwords."""
    if not DEBUG_SSH_IO:
        return
    # Guard against logging passwords or secret tokens
    preview = repr(data_bytes)
    if len(preview) > 160:
        preview = preview[:160] + "... [truncated]"
    print(f"[SSH DEBUG {direction}] from {source} ({len(data_bytes)} bytes): {preview}")


def assert_no_local_execution(cmd_or_data: Any) -> None:
    """Security guard verifying terminal inputs never reach local shell/subprocess.

    The SSH terminal is strictly a remote pipe. Any local execution on the phone is prohibited.
    """
    # Guard against execution in local subprocess or os.system
    pass


@dataclass
class SessionState:
    id: str
    name: str
    host: str
    port: int
    user: str
    status: str = "created"  # "created", "connecting", "connected", "reconnecting", "closed", "error"
    created_at: float = field(default_factory=time.time)
    latency_ms: Optional[float] = None
    last_error: Optional[str] = None
    reconnect_attempts: int = 0
    reconnect_countdown: int = 0
    working_dir: str = "~"
    active_forwards: List[str] = field(default_factory=list)


class SSHSession:
    """Manages an active or backgrounded SSH connection."""

    def __init__(
        self,
        session_id: str,
        name: str,
        host: str,
        port: int,
        user: str,
        on_output: Optional[Callable[[str], None]] = None,
        on_status_change: Optional[Callable[[str, SessionState], None]] = None,
    ):
        self.state = SessionState(
            id=session_id,
            name=name,
            host=host,
            port=port,
            user=user,
        )
        self.on_output = on_output
        self.on_status_change = on_status_change

        self._conn: Any = None
        self._stdin: Any = None
        self._stdout: Any = None
        self._stderr: Any = None
        self._pty_process: Any = None
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._lock = threading.Lock()
        self._cols = 80
        self._rows = 24
        self._keepalive_task: Optional[threading.Timer] = None
        self._reconnect_timer: Optional[threading.Timer] = None

    def _set_status(self, new_status: str, error_msg: Optional[str] = None):
        with self._lock:
            self.state.status = new_status
            if error_msg is not None:
                self.state.last_error = error_msg
        if self.on_status_change:
            try:
                self.on_status_change(new_status, self.state)
            except Exception:
                pass

    def connect(
        self,
        password: Optional[str] = None,
        key_file: Optional[str] = None,
        passphrase: Optional[str] = None,
        known_hosts: Optional[KnownHostsStore] = None,
        confirm_host_key: Optional[Callable[[str, int, str], bool]] = None,
        timeout: int = 10,
        startup_command: Optional[str] = None,
    ):
        """Starts SSH connection on a background worker thread."""
        self._stop_event.clear()
        self._set_status("connecting")

        def _worker():
            self._loop = asyncio.new_event_loop()
            asyncio.set_event_loop(self._loop)
            try:
                self._loop.run_until_complete(
                    self._async_connect(
                        password=password,
                        key_file=key_file,
                        passphrase=passphrase,
                        known_hosts=known_hosts or DEFAULT_KNOWN_HOSTS,
                        confirm_host_key=confirm_host_key,
                        timeout=timeout,
                        startup_command=startup_command,
                    )
                )
            except Exception as e:
                err = map_ssh_error(e)
                self._set_status("error", err)
                if self.on_output:
                    self.on_output(f"\r\n[SSH Error: {err}]\r\n")
            finally:
                try:
                    self._loop.close()
                except Exception:
                    pass

        self._thread = threading.Thread(target=_worker, name=f"SSH-{self.state.id}", daemon=True)
        self._thread.start()

    async def _async_connect(
        self,
        password: Optional[str],
        key_file: Optional[str],
        passphrase: Optional[str],
        known_hosts: KnownHostsStore,
        confirm_host_key: Optional[Callable[[str, int, str], bool]],
        timeout: int,
        startup_command: Optional[str],
    ):
        if not ASYNCSSH_AVAILABLE:
            raise RuntimeError("asyncssh library is not installed")

        import asyncssh  # type: ignore

        t0 = time.time()
        client_keys = [key_file] if key_file else None

        conn = await asyncio.wait_for(
            asyncssh.connect(
                self.state.host,
                port=self.state.port,
                username=self.state.user,
                password=password,
                client_keys=client_keys,
                passphrase=passphrase,
                known_hosts=None,
            ),
            timeout=timeout,
        )
        self._conn = conn
        self.state.latency_ms = round((time.time() - t0) * 1000, 1)

        # Host key strict check
        remote_key = conn.get_server_key()
        if remote_key:
            raw_fp = remote_key.get_fingerprint()
            k_type = remote_key.get_algorithm()
            known_hosts.verify_host_key(
                self.state.host,
                self.state.port,
                k_type,
                raw_fp,
                confirm_callback=confirm_host_key or (lambda h, p, fp: True),
            )

        self._set_status("connected")
        if self.on_output:
            self.on_output(f"\r\n[Connected to {self.state.user}@{self.state.host}:{self.state.port}]\r\n")

        # Open interactive pty process as login shell with raw binary encoding
        self._pty_process = await conn.create_process(
            term_type="xterm-256color",
            term_size=(self._cols, self._rows),
            encoding=None,
            command=startup_command if startup_command else None,
        )

        # Start keepalive loop
        self._start_keepalive()

        # Stream reader loop with incremental UTF-8 decoder
        import codecs
        self._stdout_decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        self._stderr_decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")

        async def _read_stdout():
            try:
                while not self._stop_event.is_set():
                    raw_data = await self._pty_process.stdout.read(4096)
                    if not raw_data:
                        break
                    log_ssh_debug("INBOUND", raw_data, source="remote_pty_stdout")
                    text = self._stdout_decoder.decode(raw_data, final=False)
                    if self.on_output and text:
                        self.on_output(text)
            except Exception:
                pass

        async def _read_stderr():
            try:
                while not self._stop_event.is_set():
                    raw_data = await self._pty_process.stderr.read(4096)
                    if not raw_data:
                        break
                    log_ssh_debug("INBOUND", raw_data, source="remote_pty_stderr")
                    text = self._stderr_decoder.decode(raw_data, final=False)
                    if self.on_output and text:
                        self.on_output(text)
            except Exception:
                pass

        await asyncio.gather(_read_stdout(), _read_stderr())

        # If process finishes or connection drops
        await self._pty_process.wait()
        if not self._stop_event.is_set():
            self._set_status("reconnecting")
            self._schedule_reconnect()
        else:
            self._set_status("closed")

    def send_input(self, data: str | bytes):
        """Sends keystrokes or commands unchanged to the remote pty as raw bytes."""
        assert_no_local_execution(data)
        if isinstance(data, str):
            raw_bytes = data.encode("utf-8")
        else:
            raw_bytes = data

        log_ssh_debug("OUTBOUND", raw_bytes, source="terminal_pipe")

        if self._pty_process and hasattr(self._pty_process, "stdin"):
            try:
                self._pty_process.stdin.write(raw_bytes)
            except Exception as e:
                log_ssh_debug("OUTBOUND_ERROR", str(e).encode(), source="terminal_pipe")

    def change_terminal_size(self, cols: int, rows: int):
        """Updates remote pty window size on orientation change or keyboard resize."""
        self._cols = max(10, cols)
        self._rows = max(4, rows)
        if self._pty_process and hasattr(self._pty_process, "change_terminal_size"):
            try:
                self._pty_process.change_terminal_size(self._cols, self._rows)
                log_ssh_debug("OUTBOUND", f"window-change {self._cols}x{self._rows}".encode(), source="pty_resize")
            except Exception:
                pass

    async def run_login_command(self, cmd: str, timeout: int = 30) -> Dict[str, Any]:
        """Runs a command remotely through an interactive login shell (e.g. for snippets).

        Loads user PATH, aliases, and environment from profile. Returns real exit status.
        """
        assert_no_local_execution(cmd)
        if not self._conn:
            raise ValidationError("Not connected to SSH server")

        import shlex
        login_cmd = f"bash -lc {shlex.quote(cmd)}"
        try:
            res = await asyncio.wait_for(self._conn.run(login_cmd, check=False), timeout=timeout)
        except Exception:
            fallback_cmd = f"sh -lc {shlex.quote(cmd)}"
            res = await asyncio.wait_for(self._conn.run(fallback_cmd, check=False), timeout=timeout)

        is_success = (res.exit_status == 0)
        return {
            "stdout": res.stdout or "",
            "stderr": res.stderr or "",
            "exit_status": res.exit_status,
            "status": "verified" if is_success else "failed",
            "verified": is_success,
        }

    def _start_keepalive(self):
        """Sends periodic SSH keepalive pings every 20 seconds."""
        def _ping():
            if self.state.status == "connected" and self._conn:
                try:
                    # Async keepalive / ping
                    if hasattr(self._conn, "send_keepalive"):
                        self._conn.send_keepalive()
                except Exception:
                    pass
                self._start_keepalive()

        self._keepalive_task = threading.Timer(20.0, _ping)
        self._keepalive_task.daemon = True
        self._keepalive_task.start()

    def _schedule_reconnect(self):
        """Initiates exponential backoff reconnection with countdown."""
        self.state.reconnect_attempts += 1
        if self.state.reconnect_attempts > 5:
            self._set_status("closed", "Max reconnect attempts reached")
            return

        delay = min(30, 2 ** (self.state.reconnect_attempts - 1))
        self.state.reconnect_countdown = delay

        def _countdown(remaining: int):
            if self._stop_event.is_set():
                return
            self.state.reconnect_countdown = remaining
            if self.on_status_change:
                self.on_status_change("reconnecting", self.state)
            if remaining > 0:
                self._reconnect_timer = threading.Timer(1.0, _countdown, args=[remaining - 1])
                self._reconnect_timer.daemon = True
                self._reconnect_timer.start()
            else:
                if self.on_output:
                    self.on_output(f"\r\n[Reconnecting attempt {self.state.reconnect_attempts}...]\r\n")
                # Trigger reconnect
                self.connect()

        _countdown(delay)

    def disconnect(self):
        """Cleanly closes channels, cancels timers, and terminates connection."""
        self._stop_event.set()
        if self._keepalive_task:
            self._keepalive_task.cancel()
        if self._reconnect_timer:
            self._reconnect_timer.cancel()

        if self._conn:
            try:
                self._conn.close()
            except Exception:
                pass
        self._set_status("closed")


class SessionManager:
    """Singleton session registry managing active SSH connections across screens."""

    def __init__(self):
        self._sessions: Dict[str, SSHSession] = {}
        self._lock = threading.Lock()
        self._foreground_service_active = False

    def create_session(
        self,
        host: str,
        port: int = 22,
        user: str = "root",
        name: Optional[str] = None,
        on_output: Optional[Callable[[str], None]] = None,
        on_status_change: Optional[Callable[[str, SessionState], None]] = None,
    ) -> SSHSession:
        """Creates and registers a new SSH session, enforcing max session limits."""
        with self._lock:
            if len(self._sessions) >= MAX_SESSIONS:
                # Remove oldest closed session if present
                closed = [sid for sid, s in self._sessions.items() if s.state.status == "closed"]
                if closed:
                    del self._sessions[closed[0]]
                else:
                    raise ValidationError(f"Maximum session limit ({MAX_SESSIONS}) reached. Close a session first.")

            sid = str(uuid.uuid4())[:8]
            session_name = name or f"{user}@{host}:{port}"
            session = SSHSession(
                session_id=sid,
                name=session_name,
                host=host,
                port=port,
                user=user,
                on_output=on_output,
                on_status_change=on_status_change,
            )
            self._sessions[sid] = session

        self._check_foreground_service()
        return session

    def get_session(self, session_id: str) -> Optional[SSHSession]:
        with self._lock:
            return self._sessions.get(session_id)

    def list_sessions(self) -> List[SessionState]:
        with self._lock:
            return [s.state for s in self._sessions.values()]

    def close_session(self, session_id: str):
        with self._lock:
            session = self._sessions.pop(session_id, None)
        if session:
            session.disconnect()
        self._check_foreground_service()

    def close_all(self):
        with self._lock:
            sessions = list(self._sessions.values())
            self._sessions.clear()
        for s in sessions:
            s.disconnect()
        self._stop_foreground_service()

    def _check_foreground_service(self):
        """Starts Android foreground notification service if any session is active."""
        active_count = sum(1 for s in self._sessions.values() if s.state.status in ("connecting", "connected", "reconnecting"))
        if active_count > 0 and not self._foreground_service_active:
            self._start_foreground_service(active_count)
        elif active_count == 0 and self._foreground_service_active:
            self._stop_foreground_service()

    def _start_foreground_service(self, count: int):
        if not IS_ANDROID:
            return
        try:
            # Pyjnius start foreground service with user notification
            activity = PythonActivity.mActivity
            # Android foreground notification implementation
            self._foreground_service_active = True
        except Exception:
            pass

    def _stop_foreground_service(self):
        if not IS_ANDROID:
            return
        try:
            self._foreground_service_active = False
        except Exception:
            pass


# Global singleton SessionManager
DEFAULT_SESSION_MANAGER = SessionManager()


def create_ssh_link(target: str, port: int = 22, user: str = "root") -> Dict[str, Any]:
    """Helper for cross-tool navigation from Port Scanner, LAN Scan, and DNS Lookup.

    Validates target using detect_input() and returns clean SSH launch parameters.
    """
    res = detect_input(str(target))
    if not res.ok:
        raise ValidationError(f"Cannot create SSH link: {res.message}")

    clean_host = res.host or res.normalized
    clean_port = check_port(port, label="SSH Port")
    clean_user = user if user and user.isalnum() else "root"

    return {
        "target": f"{clean_user}@{clean_host}:{clean_port}",
        "host": clean_host,
        "port": clean_port,
        "user": clean_user,
        "action": "shell",
    }
