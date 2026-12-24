import { useEffect, useState } from 'react'
import './App.css'
import AnatomyDictionary from './components/AnatomyDictionary'
import AnatomyMCQs from './components/AnatomyMCQs'
import CreatorDashboard from './components/CreatorDashboard'
import OwnerStudio from './components/OwnerStudio'
import PublicLearningLibrary from './components/PublicLearningLibrary'
import PublicStudyMaterials from './components/PublicStudyMaterials'
import PublicCommunity from './components/PublicCommunity'
import PublicFeedback from './components/PublicFeedback'
import HomePage from './components/HomePage'
import PricingPage from './components/PricingPage'
import PublicInfoPage from './components/PublicInfoPage'
import { supabase } from './lib/supabase'

const OWNER_EMAIL = 'mohamedawshan2008@gmail.com'

const PAGE_PATHS = {
  Home: '/',
  'Anatomy Dictionary': '/anatomy-dictionary',
  'Anatomy MCQs': '/anatomy-mcqs',
  'Creator Dashboard': '/creator-dashboard',
  'Learning Library': '/learning-library',
  'Study Materials': '/study-materials',
  Pricing: '/pricing',
  Community: '/community',
  Feedback: '/feedback',
  About: '/about',
  Terms: '/terms',
  Privacy: '/privacy',
  Refunds: '/refund-policy',
  'Owner Studio': '/owner-studio',
}

const PATH_PAGES = Object.fromEntries(Object.entries(PAGE_PATHS).map(([page, path]) => [path, page]))

function getPageFromLocation() {
  const path = window.location.pathname.endsWith('/') && window.location.pathname !== '/' ? window.location.pathname.slice(0, -1) : window.location.pathname
  if (PATH_PAGES[path]) return PATH_PAGES[path]
  const params = new URLSearchParams(window.location.search)
  if (params.get('open') === 'pricing' || params.has('payment')) return 'Pricing'
  return 'Home'
}

function App() {
  const [theme, setTheme] = useState('dark')
  const [page, setPage] = useState(getPageFromLocation)
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authMessage, setAuthMessage] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)

  const isOwner = session?.user?.email?.toLowerCase() === OWNER_EMAIL

  function navigate(nextPage, options = {}) {
    const target = PAGE_PATHS[nextPage] || '/'
    if (window.location.pathname !== target || window.location.search) {
      const method = options.replace ? 'replaceState' : 'pushState'
      window.history[method]({}, '', target)
    }
    setPage(nextPage)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  useEffect(() => {
    const handlePopState = () => setPage(getPageFromLocation())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) setAuthMessage('Unable to check your sign-in session. Please try again.')
      setSession(data?.session ?? null)
      setAuthLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      setAuthLoading(false)
      setLoginLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  async function startGoogleLogin() {
    setAuthMessage('')
    setLoginLoading(true)
    const redirectTo = window.location.origin + window.location.pathname + window.location.search
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) {
      setAuthMessage(error.message)
      setLoginLoading(false)
    }
  }

  async function handleCustomerLogin() {
    await startGoogleLogin()
  }

  async function handleOwnerLogin() {
    await startGoogleLogin()
  }

  async function handleOwnerLogout() {
    const { error } = await supabase.auth.signOut()
    if (error) setAuthMessage('Unable to sign out. Please try again.')
    navigate('Home')
  }

  const navigation = [
    'Home',
    'Anatomy Dictionary',
    'Anatomy MCQs',
    'Learning Library',
    'Study Materials',
    'Creator Dashboard',
    'Pricing',
    'Community',
    'Feedback',
    'About',
  ]

  return (
    <div className={`app ${theme}`}>
      <header className="header">
        <button className="brand" onClick={() => navigate('Home')}>
          <span className="brand-icon">✦</span>
          <span>
            <strong>Curiosity Lab</strong>
            <small>Explore. Understand. Discover.</small>
          </span>
        </button>

        <nav className="navigation">
          {navigation.map((item) => (
            item === 'Anatomy Dictionary' || item === 'Anatomy MCQs' ? (
              <a key={item} className={page === item ? 'active' : ''} href={PAGE_PATHS[item]} target="_blank" rel="noopener noreferrer">
                {item}
              </a>
            ) : (
              <button key={item} className={page === item ? 'active' : ''} onClick={() => navigate(item)}>
                {item}
              </button>
            )
          ))}
        </nav>

        <div className="header-actions">
          <button className={`owner-nav-button ${page === 'Owner Studio' ? 'active' : ''}`} onClick={() => navigate('Owner Studio')}>
            <span aria-hidden="true">✧</span> Owner Studio
          </button>
          <button className="theme-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle colour theme">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>
      </header>

      {authMessage && (
        <div className="auth-notice" role="status">
          <span>{authMessage}</span>
          <button onClick={() => setAuthMessage('')} aria-label="Dismiss message">×</button>
        </div>
      )}

      <main>
        {page === 'Home' ? (
          <HomePage onNavigate={navigate} />
        ) : page === 'Anatomy Dictionary' ? (
          <AnatomyDictionary />
        ) : page === 'Anatomy MCQs' ? (
          <AnatomyMCQs />
        ) : page === 'Creator Dashboard' ? (
          <CreatorDashboard session={session} onSignIn={handleCustomerLogin} />
        ) : page === 'Learning Library' ? (
          <PublicLearningLibrary />
        ) : page === 'Study Materials' ? (
          <PublicStudyMaterials onSignIn={handleCustomerLogin} />
        ) : page === 'Pricing' ? (
          <PricingPage session={session} onSignIn={handleCustomerLogin} />
        ) : page === 'Community' ? (
          <PublicCommunity />
        ) : page === 'Feedback' ? (
          <PublicFeedback />
        ) : ['About', 'Terms', 'Privacy', 'Refunds'].includes(page) ? (
          <PublicInfoPage page={page} onNavigate={navigate} />
        ) : page === 'Owner Studio' ? (
          <OwnerStudio session={session} isOwner={isOwner} authLoading={authLoading} loginLoading={loginLoading} onLogin={handleOwnerLogin} onLogout={handleOwnerLogout} />
        ) : (
          <section className="placeholder-page">
            <span className="eyebrow">CURIOSITY LAB</span><h1>{page}</h1>
            <p>This section is being developed. Stay curious — there's more to come!</p>
            <button className="primary-button" onClick={() => navigate('Home')}>← Back to Home</button>
          </section>
        )}
      </main>

      <footer className="footer">
        <strong>Curiosity Lab</strong><p>Explore. Understand. Discover.</p>
        <nav className="footer-links" aria-label="Footer navigation">
          {['About', 'Pricing', 'Feedback', 'Terms', 'Privacy', 'Refunds'].map((item) => (
            <button key={item} onClick={() => navigate(item)}>{item === 'Refunds' ? 'Refund policy' : item === 'Terms' ? 'Terms of use' : item}</button>
          ))}
        </nav>
        <small>© 2026 Curiosity Lab. All rights reserved.</small>
      </footer>
    </div>
  )
}

export default App
