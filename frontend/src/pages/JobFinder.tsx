import React, { useState, useEffect, useCallback } from 'react'
import {
  CompassIcon, SearchIcon, ExternalLinkIcon, CopyIcon, CheckIcon,
  SparklesIcon, RefreshCwIcon, MapPinIcon, BookmarkPlusIcon, GlobeIcon,
  BriefcaseIcon, Building2Icon, ClockIcon,
} from 'lucide-react'
import { API_BASE } from '../lib/api'

interface BoardItem {
  id: string
  name: string
  category: string
  badge: string
  description: string
  tips: string
  search_url: string
  query_used?: string
}

interface ProfileRecs {
  primary_title: string
  secondary_titles: string[]
  detected_skills: string[]
  recommended_keywords: string[]
  standard_query: string
  boolean_query: string
}

interface LiveJob {
  id: string
  title: string
  company: string
  location: string
  source: string
  url: string
  posted_at?: string
  salary?: string
  tags: string[]
  description: string
  snippet: string
  match_score: number
  matched_skills: string[]
}

interface JobFinderProps {
  onNavigateToApps?: (appId?: number) => void
  notify?: (msg: string, type?: 'info' | 'success' | 'error') => void
}

type FinderTab = 'live' | 'boards'

function generateClientBoardUrls(query: string, loc: string): BoardItem[] {
  const cleanQ = (query || 'software engineer').trim()
  const cleanLoc = (loc || 'remote').trim()
  const q = encodeURIComponent(cleanQ)
  const l = encodeURIComponent(cleanLoc)
  const slug = cleanQ.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'developer'

  return [
    {
      id: 'linkedin',
      name: 'LinkedIn Jobs',
      category: 'general',
      badge: 'Top for Networking',
      description: 'Largest professional network for tech roles, direct recruiter outreach, and company applications.',
      tips: "Filter by 'Past Week' or 'Under 10 applicants' for higher callback rates.",
      search_url: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${l}&sortBy=DD`,
    },
    {
      id: 'indeed',
      name: 'Indeed',
      category: 'general',
      badge: 'Highest Volume',
      description: 'Global aggregator indexing direct employer sites and company career portals.',
      tips: "Sort by 'Date' to catch listings posted in the last 48 hours.",
      search_url: `https://www.indeed.com/jobs?q=${q}&l=${l}&fromage=7`,
    },
    {
      id: 'wellfound',
      name: 'Wellfound (AngelList)',
      category: 'tech_startups',
      badge: 'Startup Specialists',
      description: 'Venture-backed seed to Series C startups, AI labs, and engineering teams.',
      tips: 'Review equity ranges and reach out directly to the hiring manager.',
      search_url: `https://wellfound.com/jobs?query=${q}`,
    },
    {
      id: 'remoteok',
      name: 'RemoteOK',
      category: 'remote_first',
      badge: 'Remote First',
      description: 'Remote-first software engineering, AI, and product positions worldwide.',
      tips: 'Look for listings with USD/EUR salary transparency tags.',
      search_url: `https://remoteok.com/remote-${slug}-jobs`,
    },
    {
      id: 'google_jobs',
      name: 'Google Jobs',
      category: 'general',
      badge: 'Aggregator',
      description: 'Real-time search indexing Greenhouse, Lever, and Workday company career sites.',
      tips: "Click 'Apply on employer website' to go straight to the ATS.",
      search_url: `https://www.google.com/search?q=${q}+jobs+in+${l}&ibp=htl;jobs`,
    },
    {
      id: 'yc_startup',
      name: 'Y Combinator (Work at a Startup)',
      category: 'tech_startups',
      badge: 'YC Backed',
      description: 'Direct applications to active Y Combinator batch startups.',
      tips: 'Founders personally read these applications.',
      search_url: `https://www.workatastartup.com/jobs?query=${q}`,
    },
  ]
}

function matchTone(score: number): string {
  if (score >= 80) return 'var(--color-success, #16a34a)'
  if (score >= 60) return 'var(--color-primary)'
  return 'var(--text-muted)'
}

export function JobFinderView({ onNavigateToApps, notify }: JobFinderProps) {
  const [activeTab, setActiveTab] = useState<FinderTab>('live')
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [profile, setProfile] = useState<ProfileRecs | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [location, setLocation] = useState('')
  const [boards, setBoards] = useState<BoardItem[]>(() => generateClientBoardUrls('software engineer', 'remote'))
  const [activeCategory, setActiveCategory] = useState<string>('all')
  const [copiedQuery, setCopiedQuery] = useState(false)

  // Live job search state
  const [searching, setSearching] = useState(false)
  const [liveJobs, setLiveJobs] = useState<LiveJob[] | null>(null)
  const [sourcesOk, setSourcesOk] = useState<string[]>([])
  const [searchError, setSearchError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedIds, setSavedIds] = useState<Record<string, number>>({})

  const runLiveSearch = useCallback(async (q: string, loc: string) => {
    setSearching(true)
    setSearchError(null)
    try {
      const res = await fetch(`${API_BASE}/api/jobs/live-search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q.trim(), location: loc.trim(), limit: 20 }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail?.message || err.detail || `Search failed (${res.status})`)
      }
      const data = await res.json()
      setLiveJobs(Array.isArray(data.jobs) ? data.jobs : [])
      setSourcesOk(Array.isArray(data.sources_succeeded) ? data.sources_succeeded : [])
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Live job search failed'
      setSearchError(msg)
      notify?.(msg, 'error')
    } finally {
      setSearching(false)
    }
  }, [notify])

  useEffect(() => {
    const controller = new AbortController()
    setLoadingProfile(true)
    fetch(`${API_BASE}/api/jobs/personalized-recommendations?location=remote`, { signal: controller.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data) return
        setProfile(data.profile)
        if (data.board_links?.length) setBoards(data.board_links)
        const initialQ = data.profile?.primary_title || data.profile?.standard_query || 'software engineer'
        setSearchQuery(prev => prev || initialQ)
        void runLiveSearch(initialQ, '')
      })
      .catch(() => { /* aborted or offline */ })
      .finally(() => setLoadingProfile(false))
    return () => controller.abort()
  }, [runLiveSearch])

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim() || profile?.primary_title || 'software engineer'
    setBoards(generateClientBoardUrls(q, location || 'remote'))
    await runLiveSearch(q, location)
  }

  const handleSaveJob = async (job: LiveJob) => {
    if (savedIds[job.id]) {
      onNavigateToApps?.(savedIds[job.id])
      return
    }
    setSavingId(job.id)
    try {
      const res = await fetch(`${API_BASE}/api/applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: job.company || 'Company',
          position: job.title,
          location: job.location || 'Remote',
          description: job.description || job.snippet,
          job_url: job.url,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail?.message || err.detail || `Could not save (${res.status})`)
      }
      const created = await res.json()
      setSavedIds(prev => ({ ...prev, [job.id]: created.id }))
      notify?.(`Saved "${job.title}" to Applications`, 'success')
    } catch (err: unknown) {
      notify?.(err instanceof Error ? err.message : 'Failed to save job', 'error')
    } finally {
      setSavingId(null)
    }
  }

  const handleCopyBoolean = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedQuery(true)
    setTimeout(() => setCopiedQuery(false), 2000)
    notify?.('Boolean query copied!', 'success')
  }

  const filteredBoards = activeCategory === 'all' ? boards : boards.filter(b => b.category === activeCategory)

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', paddingBottom: 60 }}>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 12px', borderRadius: 'var(--radius-full)', background: 'var(--brand-50)', border: '1px solid var(--brand-200)', marginBottom: 10 }}>
          <CompassIcon size={14} color="var(--color-primary)" />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', fontWeight: 600, color: 'var(--color-primary)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Live Job Discovery
          </span>
        </div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 'var(--font-weight-bold)', margin: '0 0 6px', color: 'var(--color-foreground)', letterSpacing: '-0.02em' }}>
          Find Jobs Matched to Your Profile
        </h1>
        <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--text-muted)', maxWidth: 720, lineHeight: 1.5 }}>
          Enter a role or topic idea — Vitralume searches live job boards, ranks postings against your resume skills, and lets you open the original listing or save it straight to Applications.
        </p>
      </div>

      {/* Mode Tabs */}
      <div style={{ display: 'flex', gap: 10, borderBottom: '2px solid var(--color-border)', marginBottom: 22, paddingBottom: 2 }}>
        <button
          type="button"
          onClick={() => setActiveTab('live')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px',
            border: 'none', cursor: 'pointer', fontSize: '0.92rem',
            borderBottom: activeTab === 'live' ? '3px solid var(--color-primary)' : '3px solid transparent',
            background: activeTab === 'live' ? 'var(--brand-50)' : 'transparent',
            color: activeTab === 'live' ? 'var(--color-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'live' ? 650 : 500,
            borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
          }}
        >
          <SparklesIcon size={16} />
          Live Job Search ({liveJobs ? liveJobs.length : '…'})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('boards')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px',
            border: 'none', cursor: 'pointer', fontSize: '0.92rem',
            borderBottom: activeTab === 'boards' ? '3px solid var(--color-primary)' : '3px solid transparent',
            background: activeTab === 'boards' ? 'var(--brand-50)' : 'transparent',
            color: activeTab === 'boards' ? 'var(--color-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'boards' ? 650 : 500,
            borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
          }}
        >
          <GlobeIcon size={16} />
          External Job Boards ({boards.length})
        </button>
      </div>

      {/* Search Bar (shared across both tabs) */}
      <form onSubmit={handleSearchSubmit} className="card" style={{ marginBottom: 20 }}>
        <div className="card-body" style={{ padding: '16px 20px' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '2 1 280px', position: 'relative' }}>
              <SearchIcon size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="e.g. Robotics Engineer, Python AI, ROS2, Backend…"
                style={{ width: '100%', paddingLeft: 36 }}
              />
            </div>
            <div style={{ flex: '1 1 180px', position: 'relative' }}>
              <MapPinIcon size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                value={location}
                onChange={e => setLocation(e.target.value)}
                placeholder="Location (e.g. Germany, Remote)"
                style={{ width: '100%', paddingLeft: 36 }}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={searching}>
              {searching ? <RefreshCwIcon size={15} className="spin" /> : <SearchIcon size={15} />}
              {searching ? 'Searching boards…' : 'Search Live Jobs'}
            </button>
          </div>

          {profile?.detected_skills && profile.detected_skills.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
              <span className="text-xs text-muted" style={{ marginRight: 4 }}>Your resume skills:</span>
              {profile.detected_skills.slice(0, 8).map(skill => (
                <button
                  key={skill}
                  type="button"
                  onClick={() => {
                    setSearchQuery(skill)
                    void runLiveSearch(skill, location)
                  }}
                  className="badge"
                  style={{ cursor: 'pointer', border: '1px solid var(--color-border)', background: 'var(--color-muted)' }}
                >
                  {skill}
                </button>
              ))}
            </div>
          )}
        </div>
      </form>

      {activeTab === 'live' && (
        <div>
          {sourcesOk.length > 0 && (
            <div className="text-xs text-muted" style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span>Showing top {liveJobs?.length ?? 0} matches from: <strong>{sourcesOk.join(', ')}</strong></span>
              <span>Click any title to open the original posting</span>
            </div>
          )}

          {searchError && (
            <div className="card" style={{ borderColor: 'var(--color-danger, #dc2626)', marginBottom: 16 }}>
              <div className="card-body text-sm" style={{ color: 'var(--color-danger, #dc2626)' }}>
                {searchError}
              </div>
            </div>
          )}

          {(searching || loadingProfile) && liveJobs === null && (
            <div className="card">
              <div className="card-body text-sm text-muted" style={{ textAlign: 'center', padding: 40 }}>
                Searching live job boards and matching against your profile…
              </div>
            </div>
          )}

          {liveJobs && liveJobs.length === 0 && !searching && (
            <div className="card">
              <div className="card-body" style={{ textAlign: 'center', padding: 40 }}>
                <BriefcaseIcon size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                <div style={{ fontWeight: 600, marginBottom: 4 }}>No live matches found for "{searchQuery}"</div>
                <div className="text-sm text-muted">Try broader keywords (e.g. "Python", "Robotics", "AI") or check the External Job Boards tab.</div>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(liveJobs ?? []).map(job => {
              const savedAppId = savedIds[job.id]
              return (
                <div key={job.id} className="card">
                  <div className="card-body" style={{ padding: '16px 20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 360px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--color-foreground)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                          >
                            {job.title}
                            <ExternalLinkIcon size={14} style={{ color: 'var(--color-primary)' }} />
                          </a>
                          <span className="badge" style={{ fontSize: '0.72rem' }}>{job.source}</span>
                        </div>

                        <div className="text-sm text-muted" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 8 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Building2Icon size={13} /> {job.company || 'Unknown'}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <MapPinIcon size={13} /> {job.location}
                          </span>
                          {job.posted_at && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <ClockIcon size={13} /> {job.posted_at}
                            </span>
                          )}
                          {job.salary && <span>{job.salary}</span>}
                        </div>

                        {job.snippet && (
                          <p className="text-sm text-secondary" style={{ margin: '0 0 10px', lineHeight: 1.5 }}>
                            {job.snippet}
                          </p>
                        )}

                        {job.matched_skills.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span className="text-xs text-muted">Matched:</span>
                            {job.matched_skills.map(s => (
                              <span key={s} className="badge badge-analyzed" style={{ fontSize: '0.72rem' }}>{s}</span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: matchTone(job.match_score), lineHeight: 1 }}>
                            {job.match_score}%
                          </div>
                          <div className="text-xs text-muted">profile match</div>
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary"
                            style={{ textDecoration: 'none' }}
                          >
                            <ExternalLinkIcon size={14} /> View Posting
                          </a>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={savingId === job.id}
                            onClick={() => void handleSaveJob(job)}
                          >
                            {savedAppId ? <CheckIcon size={14} /> : <BookmarkPlusIcon size={14} />}
                            {savedAppId ? 'Open in Apps' : savingId === job.id ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {activeTab === 'boards' && (
        <div>
          {profile?.boolean_query && (
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-body" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="text-xs text-muted">Recruiter Boolean Search String</div>
                  <code className="text-xs" style={{ wordBreak: 'break-all' }}>{profile.boolean_query}</code>
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => handleCopyBoolean(profile.boolean_query)}>
                  {copiedQuery ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                  {copiedQuery ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            {([['all', 'All Boards'], ['general', 'General'], ['tech_startups', 'Startups'], ['remote_first', 'Remote First']] as const).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                className={`btn ${activeCategory === cat ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveCategory(cat)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
            {filteredBoards.map(b => (
              <div key={b.id} className="card">
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <strong style={{ fontSize: '1rem' }}>{b.name}</strong>
                      {b.badge && <span className="badge">{b.badge}</span>}
                    </div>
                    <p className="text-sm text-secondary" style={{ margin: '0 0 8px' }}>{b.description}</p>
                    {b.tips && <p className="text-xs text-muted" style={{ margin: 0 }}>Tip: {b.tips}</p>}
                  </div>
                  <a
                    href={b.search_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary"
                    style={{ textDecoration: 'none', justifyContent: 'center' }}
                  >
                    <ExternalLinkIcon size={14} /> Search on {b.name}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
