import { ToolId } from '../types/network';

const RECENT_TOOLS_KEY = 'nettoolkit_recent_tools';
const DEFAULT_QUICK_TOOLS: ToolId[] = ['router', 'lanscan', 'ping'];
const MAX_RECENT = 3;

export interface RecentToolEntry {
  id: ToolId;
  isRecent: boolean;
}

export function getRecentToolIds(): RecentToolEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) {
      return DEFAULT_QUICK_TOOLS.map((id) => ({ id, isRecent: false }));
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_QUICK_TOOLS.map((id) => ({ id, isRecent: false }));
    }
    const valid = parsed.filter((id): id is ToolId => typeof id === 'string');
    const result: RecentToolEntry[] = valid.slice(0, MAX_RECENT).map((id) => ({
      id,
      isRecent: true,
    }));

    for (const fallbackId of DEFAULT_QUICK_TOOLS) {
      if (result.length >= MAX_RECENT) break;
      if (!result.some((entry) => entry.id === fallbackId)) {
        result.push({ id: fallbackId, isRecent: false });
      }
    }
    return result.slice(0, MAX_RECENT);
  } catch {
    return DEFAULT_QUICK_TOOLS.map((id) => ({ id, isRecent: false }));
  }
}

export function recordRecentTool(toolId: ToolId): RecentToolEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    const existing: ToolId[] = raw
      ? (JSON.parse(raw) as unknown[]).filter((x): x is ToolId => typeof x === 'string')
      : [];
    const next = [toolId, ...existing.filter((id) => id !== toolId)].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota or private mode failures
  }
  return getRecentToolIds();
}
