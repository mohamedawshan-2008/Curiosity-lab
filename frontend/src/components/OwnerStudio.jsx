import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import AnatomyManager from './AnatomyManager'
import LearningLibraryManager from './LearningLibraryManager'
import StudyMaterialsManager from './StudyMaterialsManager'
import CommunityModeration from './CommunityModeration'
import PlatformStudio from './PlatformStudio'
import PricingAccessManager from './PricingAccessManager'
import BackupCentre from './BackupCentre'
import ContributorManager from './ContributorManager'
import './OwnerStudio.css'

const modules = [
  { id: 'overview', icon: '▦', label: 'Overview', detail: 'Your platform at a glance' },
  { id: 'anatomy', icon: '⌘', label: 'Anatomy Manager', detail: 'Manage anatomical terminology' },
  { id: 'library', icon: '▤', label: 'Learning Library', detail: 'Lessons and learning content' },
  { id: 'materials', icon: '▧', label: 'Study Materials', detail: 'Documents and resources' },
  { id: 'community', icon: '◎', label: 'Community', detail: 'Review member contributions' },
  { id: 'contributors', icon: '♧', label: 'Contributor Access', detail: 'Approve and manage contributors' },
  { id: 'design', icon: '✳', label: 'Design Studio', detail: 'Site content and visitor feedback' },
  { id: 'pricing', icon: '¤', label: 'Pricing & Access', detail: 'Products, plans and free / paid rules' },
  { id: 'backups', icon: '▣', label: 'Backup Centre', detail: 'Data export and recovery' },
]

function OwnerStudio({ session, isOwner, authLoading, loginLoading, onLogin, onLogout }) {
  const [activeModule, setActiveModule] = useState('overview')
  const [stats, setStats] = useState({ anatomy: null, courses: null, lessons: null, materials: null, community: null })
  const [statsLoading, setStatsLoading] = useState(false)
  const [statsError, setStatsError] = useState('')

  useEffect(() => {
    if (!isOwner) return
    let active = true

    async function loadStats() {
      setStatsLoading(true)
      setStatsError('')
      const tables = [
        ['anatomy', 'anatomy_terms'],
        ['courses', 'courses'],
        ['lessons', 'lessons'],
        ['materials', 'study_materials'],
      ]
      const results = await Promise.all([
        ...tables.map(async ([key, table]) => {
          const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true })
          return { key, count, error }
        }),
        (async () => {
          const { count, error } = await supabase.from('community_submissions').select('*', { count: 'exact', head: true }).eq('status', 'pending')
          return { key: 'community', count, error }
        })(),
      ])

      if (!active) return
      const nextStats = {}
      const failed = results.some((item) => item.error)
      results.forEach(({ key, count, error }) => { nextStats[key] = error ? null : (count ?? 0) })
      setStats(nextStats)
      if (failed) setStatsError('Some totals could not be loaded. Check the relevant table permissions.')
      setStatsLoading(false)
    }

    loadStats()
    return () => { active = false }
  }, [isOwner])

  if (authLoading) {
    return <section className="owner-gate"><div className="owner-gate-card"><div className="owner-mark">✦</div><h1>Checking owner access</h1><p>Please wait while Curiosity Lab checks your sign-in session.</p></div></section>
  }

  if (!isOwner) {
    return (
      <section className="owner-gate">
        <div className="owner-gate-card">
          <div className="owner-mark">✦</div>
          <span className="owner-kicker">PRIVATE MANAGEMENT AREA</span>
          <h1>Welcome to Owner Studio.</h1>
          <p>Sign in with your authorised Google account to manage Curiosity Lab.</p>
          <button className="owner-google-button" onClick={onLogin} disabled={loginLoading}>
            <span className="google-g">G</span>{loginLoading ? 'Connecting to Google…' : 'Continue with Google'}
          </button>
          <small>Authorised account: mohamedawshan2008@gmail.com</small>
        </div>
      </section>
    )
  }

  const active = modules.find((item) => item.id === activeModule)
  const learningTotal = (stats.courses ?? 0) + (stats.lessons ?? 0)
  const displayCount = (value) => statsLoading ? '…' : value == null ? '—' : value.toLocaleString()

  return (
    <section className="owner-studio">
      <aside className="owner-sidebar">
        <div className="owner-sidebar-brand"><span>✦</span><div><strong>Owner Studio</strong><small>Curiosity Lab control</small></div></div>
        <div className="owner-sidebar-label">WORKSPACE</div>
        <nav className="owner-module-nav" aria-label="Owner Studio modules">
          {modules.map((item) => (
            <button key={item.id} className={activeModule === item.id ? 'selected' : ''} onClick={() => setActiveModule(item.id)}>
              <span className="owner-module-icon">{item.icon}</span><span>{item.label}</span>
              {item.id === 'overview' && <span className="owner-nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="owner-sidebar-bottom">
          <div className="owner-account"><div className="owner-avatar">A</div><div><strong>Owner account</strong><small>{session?.user?.email}</small></div></div>
          <button className="owner-signout" onClick={onLogout}>↗ Sign out</button>
        </div>
      </aside>

      <div className="owner-main">
        <div className="owner-topline"><div><span className="owner-kicker">CURIOSITY LAB / MANAGEMENT</span><h1>{active?.label}</h1><p>{active?.detail}</p></div><div className="owner-status"><span /> Owner access active</div></div>

        {activeModule === 'anatomy' ? (
          <AnatomyManager />
        ) : activeModule === 'library' ? (
          <LearningLibraryManager />
        ) : activeModule === 'materials' ? (
          <StudyMaterialsManager />
        ) : activeModule === 'community' ? (
          <CommunityModeration />
        ) : activeModule === 'contributors' ? (
          <ContributorManager />
        ) : activeModule === 'design' ? (
          <PlatformStudio />
        ) : activeModule === 'pricing' ? (
          <PricingAccessManager />
        ) : activeModule === 'backups' ? (
          <BackupCentre />
        ) : activeModule === 'overview' ? (
          <>
            <div className="owner-welcome"><div><span>YOUR WORKSPACE</span><h2>Good to see you, Awshan.</h2><p>Here's the current foundation of your learning platform.</p></div><div className="owner-welcome-symbol">✧</div></div>
            {statsError && <p className="security-note" role="status">{statsError}</p>}
            <div className="owner-stat-grid">
              <article className="owner-stat-card"><span className="owner-stat-icon blue">⌘</span><small>ANATOMY RECORDS</small><strong>{displayCount(stats.anatomy)}</strong><p>Terminology database · anatomy_terms</p></article>
              <article className="owner-stat-card"><span className="owner-stat-icon violet">▤</span><small>LEARNING CONTENT</small><strong>{statsLoading ? '…' : stats.courses == null || stats.lessons == null ? '—' : learningTotal.toLocaleString()}</strong><p>{displayCount(stats.courses)} courses · {displayCount(stats.lessons)} lessons</p></article>
              <article className="owner-stat-card"><span className="owner-stat-icon teal">◎</span><small>PENDING COMMUNITY</small><strong>{displayCount(stats.community)}</strong><p>Submissions awaiting owner review</p></article>
              <article className="owner-stat-card"><span className="owner-stat-icon amber">▣</span><small>STUDY MATERIALS</small><strong>{displayCount(stats.materials)}</strong><p>Resources stored in the platform</p></article>
            </div>
            <div className="owner-lower-grid">
              <article className="owner-panel"><div className="owner-panel-heading"><div><h3>Management modules</h3><p>Choose an area to work on.</p></div><span>09 MODULES</span></div><div className="owner-quick-grid">{modules.slice(1).map((item) => <button key={item.id} onClick={() => setActiveModule(item.id)}><span>{item.icon}</span><div><strong>{item.label}</strong><small>{item.detail}</small></div><b>→</b></button>)}</div></article>
              <article className="owner-panel owner-security-panel"><div className="owner-panel-heading"><div><h3>Access & security</h3><p>Your current owner session.</p></div><span className="secure-pill">SECURE SESSION</span></div><div className="security-row"><span>Signed in as</span><strong>{session?.user?.email}</strong></div><div className="security-row"><span>Authentication</span><strong>Google OAuth</strong></div><div className="security-row"><span>Owner verification</span><strong className="verified-text">✓ Email matched</strong></div><p className="security-note">Database write permissions remain protected by Supabase Row Level Security and server-side owner checks.</p></article>
            </div>
          </>
        ) : (
          <div className="owner-coming-soon"><div className="owner-coming-icon">{active?.icon}</div><span className="owner-kicker">NEXT DEVELOPMENT PHASE</span><h2>{active?.label}</h2><p>{active?.detail}. This module is planned and will be connected to secure database operations in the next stage.</p><button onClick={() => setActiveModule('overview')}>← Return to overview</button></div>
        )}
      </div>
    </section>
  )
}

export default OwnerStudio
, label: 'Pricing & Access', detail: 'Products, plans and free / paid rules' },
  { id: 'backups', icon: '▣', label: 'Backup Centre', detail: 'Data export and recovery' },
]

function OwnerStudio({ session, isOwner, authLoading, loginLoading, onLogin, onLogout }) {
  const [activeModule, setActiveModule] = useState('overview')
  const [stats, setStats] = useState({ anatomy: null, courses: null, lessons: null, materials: null, community: null })
  const [statsLoading, setStatsLoading] = useState(false)
  const [statsError, setStatsError] = useState('')

  useEffect(() => {
    if (!isOwner) return
    let active = true

    async function loadStats() {
      setStatsLoading(true)
      setStatsError('')
      const tables = [
        ['anatomy', 'anatomy_terms'],
        ['courses', 'courses'],
        ['lessons', 'lessons'],
        ['materials', 'study_materials'],
      ]
      const results = await Promise.all([
        ...tables.map(async ([key, table]) => {
          const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true })
          return { key, count, error }
        }),
        (async () => {
          const { count, error } = await supabase.from('community_submissions').select('*', { count: 'exact', head: true }).eq('status', 'pending')
          return { key: 'community', count, error }
        })(),
      ])

      if (!active) return
      const nextStats = {}
      const failed = results.some((item) => item.error)
      results.forEach(({ key, count, error }) => { nextStats[key] = error ? null : (count ?? 0) })
      setStats(nextStats)
      if (failed) setStatsError('Some totals could not be loaded. Check the relevant table permissions.')
      setStatsLoading(false)
    }

    loadStats()
    return () => { active = false }
  }, [isOwner])

  if (authLoading) {
    return <section className="owner-gate"><div className="owner-gate-card"><div className="owner-mark">✦</div><h1>Checking owner access</h1><p>Please wait while Curiosity Lab checks your sign-in session.</p></div></section>
  }

  if (!isOwner) {
    return (
      <section className="owner-gate">
        <div className="owner-gate-card">
          <div className="owner-mark">✦</div>
          <span className="owner-kicker">PRIVATE MANAGEMENT AREA</span>
          <h1>Welcome to Owner Studio.</h1>
          <p>Sign in with your authorised Google account to manage Curiosity Lab.</p>
          <button className="owner-google-button" onClick={onLogin} disabled={loginLoading}>
            <span className="google-g">G</span>{loginLoading ? 'Connecting to Google…' : 'Continue with Google'}
          </button>
          <small>Authorised account: mohamedawshan2008@gmail.com</small>
        </div>
      </section>
    )
  }

  const active = modules.find((item) => item.id === activeModule)
  const learningTotal = (stats.courses ?? 0) + (stats.lessons ?? 0)
  const displayCount = (value) => statsLoading ? '…' : value == null ? '—' : value.toLocaleString()

  return (
    <section className="owner-studio">
      <aside className="owner-sidebar">
        <div className="owner-sidebar-brand"><span>✦</span><div><strong>Owner Studio</strong><small>Curiosity Lab control</small></div></div>
        <div className="owner-sidebar-label">WORKSPACE</div>
        <nav className="owner-module-nav" aria-label="Owner Studio modules">
          {modules.map((item) => (
            <button key={item.id} className={activeModule === item.id ? 'selected' : ''} onClick={() => setActiveModule(item.id)}>
              <span className="owner-module-icon">{item.icon}</span><span>{item.label}</span>
              {item.id === 'overview' && <span className="owner-nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="owner-sidebar-bottom">
          <div className="owner-account"><div className="owner-avatar">A</div><div><strong>Owner account</strong><small>{session?.user?.email}</small></div></div>
          <button className="owner-signout" onClick={onLogout}>↗ Sign out</button>
        </div>
      </aside>

      <div className="owner-main">
        <div className="owner-topline"><div><span className="owner-kicker">CURIOSITY LAB / MANAGEMENT</span><h1>{active?.label}</h1><p>{active?.detail}</p></div><div className="owner-status"><span /> Owner access active</div></div>

        {activeModule === 'anatomy' ? (
          <AnatomyManager />
        ) : activeModule === 'library' ? (
          <LearningLibraryManager />
        ) : activeModule === 'materials' ? (
          <StudyMaterialsManager />
        ) : activeModule === 'community' ? (
          <CommunityModeration />
        ) : activeModule === 'overview' ? (
          <>
            <div className="owner-welcome"><div><span>YOUR WORKSPACE</span><h2>Good to see you, Awshan.</h2><p>Here's the current foundation of your learning platform.</p></div><div className="owner-welcome-symbol">✧</div></div>
            {statsError && <p className="security-note" role="status">{statsError}</p>}
            <div className="owner-stat-grid">
              <article className="owner-stat-card"><span className="owner-stat-icon blue">⌘</span><small>ANATOMY RECORDS</small><strong>{displayCount(stats.anatomy)}</strong><p>Terminology database · anatomy_terms</p></article>
              <article className="owner-stat-card"><span className="owner-stat-icon violet">▤</span><small>LEARNING CONTENT</small><strong>{statsLoading ? '…' : stats.courses == null || stats.lessons == null ? '—' : learningTotal.toLocaleString()}</strong><p>{displayCount(stats.courses)} courses · {displayCount(stats.lessons)} lessons</p></article>
              <article className="owner-stat-card"><span className="owner-stat-icon teal">◎</span><small>PENDING COMMUNITY</small><strong>{displayCount(stats.community)}</strong><p>Submissions awaiting owner review</p></article>
              <article className="owner-stat-card"><span className="owner-stat-icon amber">▣</span><small>STUDY MATERIALS</small><strong>{displayCount(stats.materials)}</strong><p>Resources stored in the platform</p></article>
            </div>
            <div className="owner-lower-grid">
              <article className="owner-panel"><div className="owner-panel-heading"><div><h3>Management modules</h3><p>Choose an area to work on.</p></div><span>07 MODULES</span></div><div className="owner-quick-grid">{modules.slice(1).map((item) => <button key={item.id} onClick={() => setActiveModule(item.id)}><span>{item.icon}</span><div><strong>{item.label}</strong><small>{item.detail}</small></div><b>→</b></button>)}</div></article>
              <article className="owner-panel owner-security-panel"><div className="owner-panel-heading"><div><h3>Access & security</h3><p>Your current owner session.</p></div><span className="secure-pill">SECURE SESSION</span></div><div className="security-row"><span>Signed in as</span><strong>{session?.user?.email}</strong></div><div className="security-row"><span>Authentication</span><strong>Google OAuth</strong></div><div className="security-row"><span>Owner verification</span><strong className="verified-text">✓ Email matched</strong></div><p className="security-note">Database write permissions remain protected by Supabase Row Level Security and server-side owner checks.</p></article>
            </div>
          </>
        ) : (
          <div className="owner-coming-soon"><div className="owner-coming-icon">{active?.icon}</div><span className="owner-kicker">NEXT DEVELOPMENT PHASE</span><h2>{active?.label}</h2><p>{active?.detail}. This module is planned and will be connected to secure database operations in the next stage.</p><button onClick={() => setActiveModule('overview')}>← Return to overview</button></div>
        )}
      </div>
    </section>
  )
}

export default OwnerStudio
