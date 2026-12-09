import { useEffect, useMemo, useState } from "react";

import type { Pm2AppGroup } from "./helpers";
import { formatBytes, formatUptime, statusTone } from "./helpers";

type Props = {
  groups: Pm2AppGroup[];
  busyApp: string | null;
  activeLogApp: string | null;
  onLogs: (appName: string) => void;
  onStop: (appName: string) => void;
  onRestart: (appName: string) => void;
  onDelete: (appName: string) => void;
};

function MetricPair({ cpu, memory }: { cpu: number; memory: number }) {
  return (
    <div className="pm2-row-metrics">
      <div className="metric-bar metric-bar--cpu">
        <div className="metric-bar-head">
          <span>CPU</span>
          <strong>{cpu.toFixed(1)}%</strong>
        </div>
        <div className="metric-bar-track" aria-hidden>
          <span className="metric-bar-fill" style={{ width: `${Math.min(100, Math.max(0, cpu))}%` }} />
        </div>
      </div>
      <div className="metric-bar metric-bar--ram">
        <div className="metric-bar-head">
          <span>RAM</span>
          <strong>{formatBytes(memory)}</strong>
        </div>
        <div className="metric-bar-track" aria-hidden>
          <span
            className="metric-bar-fill"
            style={{ width: `${Math.min(100, Math.max(4, memory / (256 * 1024 * 1024) * 100))}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function Pm2ProcessList({ groups, busyApp, activeLogApp, onLogs, onStop, onRestart, onDelete }: Props) {
  const defaultExpanded = useMemo(() => {
    const next = new Set<string>();
    for (const group of groups) {
      if (group.isCluster && (group.status === "partial" || group.status === "errored" || group.instances.length <= 4)) {
        next.add(group.name);
      }
    }
    return next;
  }, [groups]);

  const [expanded, setExpanded] = useState<Set<string>>(defaultExpanded);

  useEffect(() => {
    setExpanded((current) => {
      const next = new Set(current);
      for (const name of defaultExpanded) {
        next.add(name);
      }
      // Drop names that disappeared
      for (const name of [...next]) {
        if (!groups.some((group) => group.name === name)) {
          next.delete(name);
        }
      }
      return next;
    });
  }, [defaultExpanded, groups]);

  if (groups.length === 0) {
    return <p className="muted pm2-empty">Процессы не найдены.</p>;
  }

  function toggle(name: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }

  return (
    <div className="pm2-list" role="list">
      {groups.map((group) => {
        const tone = statusTone(group.status);
        const busy = busyApp === group.name;
        const open = group.isCluster ? expanded.has(group.name) : false;
        const primaryInstance = group.instances[0];
        const edgeClass =
          group.status === "partial" || tone === "pending"
            ? "is-mixed"
            : tone === "online"
              ? "is-online"
              : "is-offline";

        return (
          <article
            key={group.name}
            className={`pm2-app ${group.isCluster ? "is-cluster" : "is-fork"} ${edgeClass} ${
              activeLogApp === group.name ? "is-active" : ""
            }`}
            role="listitem"
          >
            <div className="pm2-app-main">
              <div className="pm2-app-identity">
                {group.isCluster ? (
                  <button
                    type="button"
                    className={`pm2-expand ghost btn-sm ${open ? "is-open" : ""}`}
                    aria-expanded={open}
                    aria-label={open ? "Свернуть инстансы" : "Показать инстансы"}
                    onClick={() => toggle(group.name)}
                  >
                    <span aria-hidden>{open ? "▾" : "▸"}</span>
                  </button>
                ) : (
                  <span className={`fleet-row-dot ${tone}`} aria-hidden />
                )}
                <div className="pm2-app-copy">
                  <div className="pm2-row-name-line">
                    <strong>{group.name}</strong>
                    <span className={`status-pill ${tone}`}>{group.status}</span>
                    <span className={`pm2-mode-chip ${group.isCluster ? "is-cluster" : ""}`}>
                      {group.isCluster ? `cluster · ${group.instances.length}` : "fork"}
                    </span>
                    {!group.isCluster && primaryInstance ? (
                      <span className="muted mono-meta">#{primaryInstance.pm_id}</span>
                    ) : null}
                  </div>
                  <p className="pm2-row-meta">
                    {group.isCluster ? (
                      <>
                        <span>
                          {group.onlineCount}/{group.instances.length} online
                        </span>
                        {group.erroredCount > 0 ? <span className="danger-chip">{group.erroredCount} errored</span> : null}
                        {group.stoppedCount > 0 ? <span>{group.stoppedCount} stopped</span> : null}
                      </>
                    ) : (
                      <>
                        {primaryInstance?.pid != null ? <span>pid {primaryInstance.pid}</span> : null}
                        <span>рестартов {primaryInstance?.restarts ?? 0}</span>
                        <span>uptime {formatUptime(primaryInstance?.uptime_ms ?? null)}</span>
                      </>
                    )}
                    {group.isCluster ? <span>рестартов ≤ {group.maxRestarts}</span> : null}
                  </p>
                </div>
              </div>

              <MetricPair cpu={group.totalCpu} memory={group.totalMemory} />

              <div className="pm2-row-actions" title="Действия применяются ко всему процессу PM2">
                <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => onLogs(group.name)}>
                  Логи
                </button>
                <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => onStop(group.name)}>
                  Стоп
                </button>
                <button type="button" className="btn-sm" disabled={busy} onClick={() => onRestart(group.name)}>
                  Рестарт
                </button>
                <button type="button" className="danger btn-sm" disabled={busy} onClick={() => onDelete(group.name)}>
                  Удалить
                </button>
              </div>
            </div>

            {group.isCluster && open ? (
              <div className="pm2-instances" role="list" aria-label={`Инстансы ${group.name}`}>
                <div className="pm2-instances-head">
                  <span>Инстанс</span>
                  <span>Статус</span>
                  <span>PID</span>
                  <span>CPU / RAM</span>
                  <span>Uptime</span>
                </div>
                {group.instances.map((instance) => {
                  const instanceTone = statusTone(instance.status);
                  return (
                    <div
                      key={`${group.name}-${instance.pm_id}`}
                      className={`pm2-instance ${instanceTone === "online" ? "is-online" : instanceTone === "offline" ? "is-offline" : ""}`}
                      role="listitem"
                    >
                      <div className="pm2-instance-id">
                        <span className={`fleet-row-dot ${instanceTone}`} aria-hidden />
                        <code>#{instance.pm_id}</code>
                      </div>
                      <span className={`status-pill ${instanceTone}`}>{instance.status}</span>
                      <span className="mono-meta">{instance.pid ?? "—"}</span>
                      <div className="pm2-instance-metrics">
                        <span>{instance.cpu.toFixed(1)}%</span>
                        <span>{formatBytes(instance.memory)}</span>
                        <span className="muted">↻ {instance.restarts}</span>
                      </div>
                      <span className="mono-meta">{formatUptime(instance.uptime_ms)}</span>
                    </div>
                  );
                })}
                <p className="pm2-instances-note muted">
                  Управление (стоп / рестарт / удаление / логи) действует на весь процесс «{group.name}», не на отдельный
                  инстанс.
                </p>
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

export default Pm2ProcessList;
