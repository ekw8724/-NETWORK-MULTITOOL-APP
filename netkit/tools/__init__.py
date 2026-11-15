"""Net Toolkit tools package.

Exports individual tools following the one-file-per-tool architecture.
"""

from .dns import TOOL as DNS_TOOL
from .ipcalc import TOOL as IP_CALC_TOOL
from .ping import TOOL as PING_TOOL
from .portscan import TOOL as PORT_SCAN_TOOL
from .ssh import TOOL as SSH_TOOL

ALL_TOOLS = [PING_TOOL, DNS_TOOL, PORT_SCAN_TOOL, IP_CALC_TOOL, SSH_TOOL]
