import { useState, useEffect } from 'react'
import {
  BriefcaseIcon, PlusIcon, ClipboardPasteIcon, ChevronRightIcon,
  TargetIcon, TrendingUpIcon, ZapIcon, UserIcon, CpuIcon,
  SparklesIcon, ArrowRightIcon, LayoutDashboardIcon, CheckCircleIcon, KeyIcon,
  FileTextIcon, ExternalLinkIcon, CompassIcon,
} from 'lucide-react'
import { API_BASE as API } from '../lib/api'
import type { AppItem, Profile, Settings } from '../lib/types'
import { scoreClass, statusBadge, isProviderActive, isUsingFreeAllowance } from '../lib/types'
import { LoadingBlock } from '../components/ui'
import { HorizontalMeterList } from '../components/MiniCharts'
import type { AppsFilter } from './Applications'

interface DashboardProps {
  onOpenApp: (id: number) => void
  onNewApp: () => void
  onSmartPaste: () => void
  /** ``filter`` narrows the Applications list (e.g. only analyzed jobs). */
  onGoTo: (view: 'apps' | 'profile' | 'settings' | 'jobs', filter?: AppsFilter) => void
  userName?: string
  /** Fetched once in App; passed down so the dashboard doesn't refetch it. */
  settings: Settings | null
}

export function DashboardView({ onOpenApp, onNewApp, onSmartPaste, onGoTo, userName, settings }: DashboardProps) {
  const [apps, setApps] = useState<AppItem[] | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [resumeCount, setResumeCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetch(`${API}/api/applications`, { signal })
      .then(r => r.json())
      .then(d => setApps(Array.isArray(d) ? d : []))
      .catch(() => { if (!signal.aborted) setApps([]) })
    fetch(`${API}/api/profile`, { signal })
      .then(r => r.json())
      .then(d => setProfile(d && d.resume_text !== undefined ? d : null))
      .catch(() => { if (!signal.aborted) setProfile(null) })
    fetch(`${API}/api/resumes`, { signal })
      .then(r => r.json())
      .then(d => setResumeCount(Array.isArray(d?.resumes) ? d.resumes.length : 0))
      .catch(() => { if (!signal.aborted) setResumeCount(0) })
    return () => controller.abort()
  }, [])

  if (apps === null) return <LoadingBlock label="Loading your dashboard…" />

  const analyzed = apps.filter(a => a.match_score > 0)
  const applied = apps.filter(a => a.applied)
  const avgMatch = analyzed.length
    ? Math.round(analyzed.reduce((s, a) => s + a.match_score, 0) / analyzed.length)
    : 0
  const best = analyzed.length
    ? analyzed.reduce((a, b) => (a.match_score > b.match_score ? a : b))
    : null
  const recent = [...apps].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, 5)
  // Friendly greeting: display name > parsed first name > account username > generic.
  const name = profile?.display_name?.trim()
    || profile?.parsed_profile?.name?.split(' ')[0]
    || userName
    || 'there'
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

  const activeCount = apps.length
  const analyzedCount = analyzed.length
  const provider = settings?.active_provider ?? 'gemini'
  const providerActive = isProviderActive(settings)

  const stats = [
    { label: 'Applications', value: apps.length, icon: BriefcaseIcon, tint: 'blue', onClick: () => onGoTo('apps', 'all') },
    { label: 'Analyzed', value: analyzed.length, icon: ZapIcon, tint: 'teal', onClick: () => onGoTo('apps', 'analyzed') },
    { label: 'Applied', value: applied.length, icon: TargetIcon, tint: 'green', onClick: () => onGoTo('apps', 'applied') },
    { label: 'Avg. match', value: avgMatch ? `${avgMatch}%` : '—', icon: TrendingUpIcon, tint: 'purple', onClick: () => onGoTo('apps', 'all') },
    { label: 'Resumes', value: resumeCount, icon: FileTextIcon, tint: 'blue', onClick: () => onGoTo('profile') },
  ]

  // Setup checklist: visible until the user adds a key AND uploads a resume.
  const hasOwnKey = !!settings?.has_own_key || !!settings?.is_admin
  const hasResume = !!(profile?.resume_text ?? '').trim()
  const setupSteps = [
    {
      title: 'Add your Gemini API key',
      desc: 'Your own key powers every AI feature — get a free one from Google AI Studio.',
      actionLabel: 'Add key',
      action: () => onGoTo('settings'),
      done: hasOwnKey,
    },
    {
      title: 'Upload your resume',
      desc: 'AI parses your skills, experience and projects into your private profile.',
      actionLabel: 'Upload',
      action: () => onGoTo('profile'),
      done: hasResume,
    },
    {
      title: 'Analyze your first job',
      desc: 'Paste a posting or grab it from a URL, then run the AI analysis.',
      actionLabel: 'Add a job',
      action: onNewApp,
      done: apps.length > 0,
    },
  ].filter(s => !s.done)
  const doneSteps = 3 - setupSteps.length

  return (
    <div className="flex flex-col gap-20 fade-in">
      {/* Greeting */}
      <div className="dash-hero">
        <div>
          <p className="text-xs text-muted">{today}</p>
          <h2>Welcome back, {name}! Let's get you hired.</h2>
          <p className="text-sm text-secondary">
            {activeCount === 0
              ? 'Ready to start? Paste a job link or upload your resume above to get moving.'
              : `You are tracking ${activeCount} job${activeCount === 1 ? '' : 's'} — ${analyzedCount} analyzed and ready to review.`}
          </p>
        </div>
        <div className="flex gap-8">
          <button className="btn btn-secondary" onClick={() => onGoTo('jobs')}>
            <CompassIcon size={14} />Find Jobs
          </button>
          <button className="btn btn-secondary" onClick={onSmartPaste}>
            <ClipboardPasteIcon size={14} />Smart Paste
          </button>
          <button className="btn btn-primary" onClick={onNewApp}>
            <PlusIcon size={14} />New Application
          </button>
        </div>
      </div>

      {/* Stats — each card jumps to the matching filtered view */}
      <div className="stat-grid">
        {stats.map(({ label, value, icon: Icon, tint, onClick }) => (
          <button key={label} className="stat-card stat-card-btn" onClick={onClick} title={`Open ${label}`}>
            <div className={`stat-icon stat-${tint}`}><Icon size={18} /></div>
            <div className="stat-value">{value}</div>
            <div className="stat-label">{label}</div>
          </button>
        ))}
      </div>

      {/* Get-Started checklist — shown until the account is set up */}
      {setupSteps.length > 0 && (
        <div className="card card-accent fade-in">
          <div className="card-header">
            <CheckCircleIcon size={15} color="var(--accent-light)" />
            <span className="card-title">Get started — {doneSteps}/{setupSteps.length} done</span>
          </div>
          <div className="card-body">
            <div className="flex flex-col gap-8">
              {setupSteps.map((s, i) => (
                <div key={i} className="setup-step" style={{ opacity: s.done ? 0.65 : 1 }}>
                  <div className={`setup-step-icon ${s.done ? 'done' : ''}`}>
                    {s.done ? <CheckCircleIcon size={16} /> : <KeyIcon size={16} />}
                  </div>
                  <div className="flex-1" style={{ minWidth: 0 }}>
                    <div className="form-label" style={{ marginBottom: 1 }}>{s.title}</div>
                    {!s.done && <p className="text-xs text-muted" style={{ margin: 0 }}>{s.desc}</p>}
                  </div>
                  {!s.done && (
                    <button className="btn btn-secondary btn-sm" onClick={s.action} style={{ flexShrink: 0 }}>
                      {s.actionLabel} <ArrowRightIcon size={12} />
                    </button>
                  )}
                  {s.done && <span className="text-xs" style={{ color: 'var(--success)' }}>Done</span>}
                </div>
              ))}
            </div>
            {isUsingFreeAllowance(settings) && settings?.freeUsage && (
              <p className="text-xs text-muted" style={{ marginTop: 10 }}>
                Free allowance: <strong>{Math.max(0, (settings.freeUsage.analysesLimit ?? 2) - (settings.freeUsage.analysesUsed ?? 0))}</strong>{' '}
                job analyses · <strong>{Math.max(0, (settings.freeUsage.lettersLimit ?? 1) - (settings.freeUsage.lettersUsed ?? 0))}</strong>{' '}
                cover letter left on the shared key. Add your own Gemini key in Settings for unlimited use.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="dash-grid">
        {/* Recent applications */}
        <div className="card">
          <div className="card-header">
            <LayoutDashboardIcon size={15} color="var(--accent-light)" />
            <span className="card-title">Recent Applications</span>
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => onGoTo('apps', 'all')}>
              View all <ArrowRightIcon size={13} />
            </button>
          </div>
          <div className="card-body">
            {recent.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>
                <BriefcaseIcon size={32} className="empty-state-icon" />
                <h3>No applications yet</h3>
                <p>Add your first job application to start the AI analysis.</p>
                <button className="btn btn-primary btn-sm" onClick={onNewApp} style={{ marginTop: 4 }}>
                  <PlusIcon size={13} />Add Application
                </button>
              </div>
            ) : (
              <div className="flex flex-col">
                {recent.map(a => (
                  <div key={a.id} className="dash-app-row-wrap">
                    <button className="dash-app-row" onClick={() => onOpenApp(a.id)}>
                      <div className="app-company-logo">{a.company[0]}</div>
                      <div className="app-info" style={{ flex: 1, minWidth: 0 }}>
                        <div className="app-company">{a.company}</div>
                        <div className="app-position">{a.position}</div>
                      </div>
                      <span className={statusBadge(a.status)}>{a.status}</span>
                      <div className={`score-mini ${scoreClass(a.match_score)}`}>
                        {a.match_score > 0 ? `${a.match_score}` : '–'}
                      </div>
                      <ChevronRightIcon size={14} color="var(--text-muted)" />
                    </button>
                    {a.job_url ? (
                      <a
                        className="btn btn-ghost btn-sm"
                        href={a.job_url}
                        target="_blank"
                        rel="noreferrer"
                        title="Open the job posting to apply"
                      >
                        <ExternalLinkIcon size={13} />Job site
                      </a>
                    ) : (
                      <button
                        className="btn btn-ghost btn-sm job-site-missing"
                        title="No job link yet — open to add the posting and apply"
                        onClick={() => onOpenApp(a.id)}
                      >
                        <ExternalLinkIcon size={13} />Job site
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-16">
          {/* Quick actions */}
          <div className="card">
            <div className="card-header"><SparklesIcon size={15} color="var(--accent-light)" /><span className="card-title">Quick Actions</span></div>
            <div className="card-body flex flex-col gap-8">
              <button className="btn btn-secondary w-full justify-start" onClick={onNewApp}>
                <PlusIcon size={14} />Add a new application
              </button>
              <button className="btn btn-secondary w-full justify-start" onClick={onSmartPaste}>
                <ClipboardPasteIcon size={14} />Smart-paste a job posting
              </button>
              <button className="btn btn-secondary w-full justify-start" onClick={() => onGoTo('profile')}>
                <UserIcon size={14} />Update your resume profile
              </button>
              <button className="btn btn-secondary w-full justify-start" onClick={() => onGoTo('settings')}>
                <CpuIcon size={14} />Configure AI provider
              </button>
            </div>
          </div>

          {/* Provider status */}
          <div className="card card-accent">
            <div className="card-header"><CpuIcon size={15} color="var(--accent-light)" /><span className="card-title">AI Provider</span></div>
            <div className="card-body">
              <div className="flex items-center gap-10">
                <div className={`provider-badge ${providerActive ? '' : 'inactive'}`}>
                  <span className="dot" />
                  {provider.toUpperCase()}
                </div>
                <span className="text-sm text-secondary">
                  {providerActive
                    ? 'Ready — AI features are available.'
                    : 'No API key configured yet.'}
                </span>
              </div>
              {!providerActive && (
                <button className="btn btn-primary btn-sm" style={{ marginTop: 12 }} onClick={() => onGoTo('settings')}>
                  Add API key
                </button>
              )}
            </div>
          </div>

          {/* Best match highlight */}
          {best && (
            <div className="card" style={{ borderColor: 'var(--success-border)' }}>
              <div className="card-header"><TargetIcon size={15} color="var(--success)" /><span className="card-title">Top Opportunity</span></div>
              <div className="card-body flex items-center gap-12">
                <div className={`score-mini ${scoreClass(best.match_score)}`} style={{ width: 52, height: 52, fontSize: '0.95rem' }}>
                  {best.match_score}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="app-company">{best.company}</div>
                  <div className="app-position">{best.position}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => onOpenApp(best.id)}>Open</button>
              </div>
            </div>
          )}

          {/* Pipeline & Match Distribution */}
          {apps.length > 0 && (
            <div className="card">
              <div className="card-header"><TrendingUpIcon size={15} color="var(--accent-light)" /><span className="card-title">Pipeline & Match Breakdown</span></div>
              <div className="card-body flex flex-col gap-16">
                <HorizontalMeterList
                  items={[
                    { label: 'Analyzed', count: analyzed.length, total: apps.length, color: 'var(--color-primary)' },
                    { label: 'Applied', count: applied.length, total: apps.length, color: 'var(--success, #16a34a)' },
                    { label: 'Strong match (75%+)', count: analyzed.filter(a => a.match_score >= 75).length, total: Math.max(1, analyzed.length), color: '#8b5cf6' },
                  ]}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
