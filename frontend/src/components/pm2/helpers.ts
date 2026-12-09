import type { Pm2Process } from "../../types";

export const PM2_LOG_LINES = 50;

export function formatBytes(n: number) {
  if (!n) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatUptime(ms: number | null) {
  if (ms == null || ms < 0) {
    return "—";
  }
  const now = Date.now();
  // pm_uptime from PM2 is absolute epoch ms; tolerate relative ms too
  const elapsed = ms > 1_000_000_000_000 ? Math.max(0, now - ms) : ms;
  const totalSec = Math.floor(elapsed / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) {
    return `${days}д ${hours}ч`;
  }
  if (hours > 0) {
    return `${hours}ч ${mins}м`;
  }
  if (mins > 0) {
    return `${mins}м`;
  }
  return `${totalSec}с`;
}

export function statusTone(status: string): "online" | "offline" | "pending" {
  const normalized = status.toLowerCase();
  if (normalized === "online") {
    return "online";
  }
  if (normalized === "stopped" || normalized === "errored" || normalized === "stopping") {
    return "offline";
  }
  // partial / launching / waiting / unknown → amber pending
  return "pending";
}

export type Pm2Stats = {
  apps: number;
  instances: number;
  online: number;
  stopped: number;
  errored: number;
  clusters: number;
};

export type Pm2AppGroup = {
  name: string;
  mode: string;
  isCluster: boolean;
  instances: Pm2Process[];
  onlineCount: number;
  stoppedCount: number;
  erroredCount: number;
  totalCpu: number;
  totalMemory: number;
  maxRestarts: number;
  /** Aggregated display status for the app header */
  status: string;
};

function groupStatus(instances: Pm2Process[]): string {
  const statuses = instances.map((item) => item.status.toLowerCase());
  if (statuses.every((status) => status === "online")) {
    return "online";
  }
  if (statuses.every((status) => status === "stopped")) {
    return "stopped";
  }
  if (statuses.some((status) => status === "errored")) {
    return "errored";
  }
  if (statuses.some((status) => status === "online") && statuses.some((status) => status !== "online")) {
    return "partial";
  }
  return instances[0]?.status ?? "unknown";
}

export function groupPm2Apps(apps: Pm2Process[]): Pm2AppGroup[] {
  const byName = new Map<string, Pm2Process[]>();
  for (const app of apps) {
    const key = app.name || `pm-${app.pm_id}`;
    const list = byName.get(key) ?? [];
    list.push(app);
    byName.set(key, list);
  }

  const groups: Pm2AppGroup[] = [];
  for (const [name, instances] of byName) {
    const sorted = [...instances].sort((a, b) => a.pm_id - b.pm_id);
    const mode = sorted.some((item) => item.mode === "cluster") || sorted.length > 1 ? "cluster" : sorted[0]?.mode || "fork";
    const isCluster = mode === "cluster" || sorted.length > 1;
    groups.push({
      name,
      mode,
      isCluster,
      instances: sorted,
      onlineCount: sorted.filter((item) => item.status.toLowerCase() === "online").length,
      stoppedCount: sorted.filter((item) => item.status.toLowerCase() === "stopped").length,
      erroredCount: sorted.filter((item) => item.status.toLowerCase() === "errored").length,
      totalCpu: sorted.reduce((sum, item) => sum + (item.cpu || 0), 0),
      totalMemory: sorted.reduce((sum, item) => sum + (item.memory || 0), 0),
      maxRestarts: sorted.reduce((max, item) => Math.max(max, item.restarts || 0), 0),
      status: groupStatus(sorted)
    });
  }

  return groups.sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

export function computePm2Stats(apps: Pm2Process[]): Pm2Stats {
  const groups = groupPm2Apps(apps);
  return {
    apps: groups.length,
    instances: apps.length,
    online: apps.filter((app) => app.status.toLowerCase() === "online").length,
    stopped: apps.filter((app) => app.status.toLowerCase() === "stopped").length,
    errored: apps.filter((app) => app.status.toLowerCase() === "errored").length,
    clusters: groups.filter((group) => group.isCluster).length
  };
}

export function filterPm2Apps(apps: Pm2Process[], query: string, status: string): Pm2Process[] {
  const q = query.trim().toLowerCase();
  return apps.filter((app) => {
    if (status !== "all" && app.status.toLowerCase() !== status) {
      return false;
    }
    if (!q) {
      return true;
    }
    return [app.name, String(app.pm_id), app.mode, app.status, String(app.pid ?? "")].join(" ").toLowerCase().includes(q);
  });
}

export function filterPm2Groups(groups: Pm2AppGroup[], query: string, status: string): Pm2AppGroup[] {
  const q = query.trim().toLowerCase();
  return groups
    .map((group) => {
      const instances = group.instances.filter((app) => {
        if (status !== "all" && app.status.toLowerCase() !== status) {
          return false;
        }
        if (!q) {
          return true;
        }
        return [group.name, app.name, String(app.pm_id), app.mode, app.status, String(app.pid ?? "")]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
      if (instances.length === 0) {
        return null;
      }
      // Keep group shell when filtering; rebuild aggregates for visible instances
      return {
        ...group,
        instances,
        onlineCount: instances.filter((item) => item.status.toLowerCase() === "online").length,
        stoppedCount: instances.filter((item) => item.status.toLowerCase() === "stopped").length,
        erroredCount: instances.filter((item) => item.status.toLowerCase() === "errored").length,
        totalCpu: instances.reduce((sum, item) => sum + (item.cpu || 0), 0),
        totalMemory: instances.reduce((sum, item) => sum + (item.memory || 0), 0),
        maxRestarts: instances.reduce((max, item) => Math.max(max, item.restarts || 0), 0),
        status: groupStatus(instances)
      } satisfies Pm2AppGroup;
    })
    .filter((group): group is Pm2AppGroup => group != null);
}
