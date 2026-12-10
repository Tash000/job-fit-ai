import { useEffect, useState } from 'react'
import { ActivityIcon, ClockIcon, GaugeIcon, UsersIcon, AlertCircleIcon } from 'lucide-react'
import { API_BASE as API } from '../../lib/api'
import type { AdminActivityItem, AdminTelemetry } from '../../lib/types'
import { LoadingBlock } from '../../components/ui'
import { BarSeriesChart } from '../../components/MiniCharts'

const ACTION_META: Record<string, { label: string; cls: string }> = {
  app_create: { label: 'Application added', cls: 'badge-analyzed' },
  analyze:    { label: 'Job analyzed', cls: 'badge-completed' },
  plan:       { label: 'Letter planned', cls: 'badge-analyzed' },
  generate:   { label: 'Letter generated', cls: 'badge-completed' },
  refine:     { label: 'Letter refined', cls: 'badge-warning' },
  resume_add: { label: 'Resume saved', cls: 'badge-analyzed' },
  admin_update: { label: 'Admin change', cls: 'badge-warning' },
  admin_clear:  { label: 'Storage cleared', cls: 'badge-warning' },
}

function fmtTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function AdminActivity() {
  const [rows, setRows] = useState<AdminActivityItem[] | null>(null)
  const [telemetry, setTelemetry] = useState<AdminTelemetry | null>(null)
  const [days, setDays] = useState<7 | 14>(7)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetch(`${API}/api/admin/activity?limit=100`, { signal: controller.signal }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
      fetch(`${API}/api/admin/telemetry?days=${days}`, { signal: controller.signal }).then(r => (r.ok ? r.json() : null)),
    ])
      .then(([actRows, tel]) => {
        setRows(actRows)
        if (tel) setTelemetry(tel)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load activity.')
      })
    return () => controller.abort()
  }, [days])

  if (error) return <div className="card"><div className="card-body text-sm text-secondary">{error}</div></div>
  if (!rows) return <LoadingBlock label="Loading activity & telemetry…" />

  const kpis = telemetry?.kpis

  return (
    <div className="flex flex-col gap-24 fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2>Activity & Telemetry</h2>
          <p className="text-sm text-secondary">Platform usage KPIs, API response latency, and recent audit trail.</p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {([7, 14] as const).map(d => (
            <button
              key={d}
              type="button"
              className={`btn btn-sm ${days === d ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setDays(d)}
            >
              Last {d}d
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      {kpis && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <div className="card"><div className="card-body" style={{ padding: '14px 16px' }}>
            <div className="text-xs text-muted flex items-center gap-6"><UsersIcon size={13} /> Active Users ({days}d)</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }}>{kpis.active_users}</div>
          </div></div>
          <div className="card"><div className="card-body" style={{ padding: '14px 16px' }}>
            <div className="text-xs text-muted flex items-center gap-6"><ActivityIcon size={13} /> API Requests</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }}>{kpis.total_requests}</div>
          </div></div>
          <div className="card"><div className="card-body" style={{ padding: '14px 16px' }}>
            <div className="text-xs text-muted flex items-center gap-6"><ClockIcon size={13} /> Avg Response</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }}>{kpis.avg_latency_ms} ms</div>
          </div></div>
          <div className="card"><div className="card-body" style={{ padding: '14px 16px' }}>
            <div className="text-xs text-muted flex items-center gap-6"><GaugeIcon size={13} /> P95 Latency</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }}>{kpis.p95_latency_ms} ms</div>
          </div></div>
          <div className="card"><div className="card-body" style={{ padding: '14px 16px' }}>
            <div className="text-xs text-muted flex items-center gap-6"><AlertCircleIcon size={13} /> Error Rate</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }}>{kpis.error_rate_pct}%</div>
          </div></div>
        </div>
      )}

      {/* Charts */}
      {telemetry && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
          <div className="card">
            <div className="card-header"><ActivityIcon size={15} color="var(--accent-light)" /><span className="card-title">Daily Requests & Errors</span></div>
            <div className="card-body">
              <BarSeriesChart
                data={telemetry.daily_series.map(d => ({
                  label: d.date.slice(5),
                  value: d.requests,
                  secondary: d.errors,
                  hint: `${d.errors} errors, ${d.actions} user actions`,
                }))}
              />
            </div>
          </div>

          <div className="card">
            <div className="card-header"><ClockIcon size={15} color="var(--accent-light)" /><span className="card-title">Avg API Response Delay (ms)</span></div>
            <div className="card-body">
              <BarSeriesChart
                barColor="#8b5cf6"
                unit=" ms"
                data={telemetry.daily_series.map(d => ({
                  label: d.date.slice(5),
                  value: d.avg_latency_ms,
                }))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Endpoint Latency Breakdown */}
      {telemetry && telemetry.top_endpoints.length > 0 && (
        <div className="card">
          <div className="card-header"><GaugeIcon size={15} color="var(--accent-light)" /><span className="card-title">Endpoint Performance</span></div>
          <div className="card-body" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--color-border)', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '6px 8px' }}>Endpoint</th>
                  <th style={{ padding: '6px 8px' }}>Calls</th>
                  <th style={{ padding: '6px 8px' }}>Errors</th>
                  <th style={{ padding: '6px 8px' }}>Avg</th>
                  <th style={{ padding: '6px 8px' }}>P95</th>
                </tr>
              </thead>
              <tbody>
                {telemetry.top_endpoints.map(ep => (
                  <tr key={`${ep.method}-${ep.endpoint}`} style={{ borderBottom: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '7px 8px' }}><code>{ep.method} {ep.endpoint}</code></td>
                    <td style={{ padding: '7px 8px' }}>{ep.count}</td>
                    <td style={{ padding: '7px 8px' }}>{ep.errors}</td>
                    <td style={{ padding: '7px 8px' }}>{ep.avg_latency_ms} ms</td>
                    <td style={{ padding: '7px 8px' }}>{ep.p95_latency_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit Trail */}
      <div className="card">
        <div className="card-header"><ActivityIcon size={15} color="var(--accent-light)" /><span className="card-title">Audit Trail</span></div>
        <div className="card-body">
          {rows.length === 0 && <p className="text-sm text-muted">No activity yet — actions appear as users use the app.</p>}
          <div className="admin-activity-list">
            {rows.map(r => {
              const meta = ACTION_META[r.action] ?? { label: r.action, cls: 'badge-new' }
              return (
                <div key={r.id} className="admin-activity-row">
                  <span className={`badge ${meta.cls}`}>{meta.label}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.detail || '—'}</div>
                    <div className="text-xs text-muted">{r.email || r.user_id}</div>
                  </div>
                  <span className="text-xs text-muted" style={{ whiteSpace: 'nowrap' }}>{fmtTime(r.created_at)}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
