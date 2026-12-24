import { useEffect, useState } from 'react'
import './App.css'
import AnatomyDictionary from './components/AnatomyDictionary'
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

function App() {
  const [theme, setTheme] = useState('dark')
  const [page, setPage] = useState(() => { const params = new URLSearchParams(window.location.search); return params.get('open') === 'pricing' || params.has('payment') ? 'Pricing' : 'Home' })
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authMessage, setAuthMessage] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)

  const isOwner = session?.user?.email?.toLowerCase() === OWNER_EMAIL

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
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])


  async function handleCustomerLogin() {
    setAuthMessage('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + '/?open=pricing',
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) setAuthMessage(error.message)
  }

  async function handleOwnerLogin() {
    setAuthMessage('')
    setLoginLoading(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: { prompt: 'select_account' },
      },
    })

    if (error) {
      setAuthMessage(error.message)
      setLoginLoading(false)
    }
  }

  async function handleOwnerLogout() {
    const { error } = await supabase.auth.signOut()
    if (error) setAuthMessage('Unable to sign out. Please try again.')
    setPage('Home')
  }

  const navigation = [
    'Home',
    'Anatomy Dictionary',
    'Learning Library',
    'Study Materials',
    'Pricing',
    'Community',
    'Feedback',
    'About',
  ]

  return (
    <div className={`app ${theme}`}>
      <header className="header">
        <button className="brand" onClick={() => setPage('Home')}>
          <span className="brand-icon">✦</span>
          <span>
            <strong>Curiosity Lab</strong>
            <small>Explore. Understand. Discover.</small>
          </span>
        </button>

        <nav className="navigation">
          {navigation.map((item) => (
            <button key={item} className={page === item ? 'active' : ''} onClick={() => setPage(item)}>
              {item}
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <button className={`owner-nav-button ${page === 'Owner Studio' ? 'active' : ''}`} onClick={() => setPage('Owner Studio')}>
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
          <HomePage onNavigate={setPage} />
        ) : page === 'Anatomy Dictionary' ? (
          <AnatomyDictionary />
        ) : page === 'Learning Library' ? (
          <PublicLearningLibrary />
        ) : page === 'Study Materials' ? (
          <PublicStudyMaterials />
        ) : page === 'Pricing' ? (
          <PricingPage session={session} onSignIn={handleCustomerLogin} />
        ) : page === 'Community' ? (
          <PublicCommunity />
        ) : page === 'Feedback' ? (
          <PublicFeedback />
        ) : ['About', 'Terms', 'Privacy', 'Refunds'].includes(page) ? (
          <PublicInfoPage page={page} onNavigate={setPage} />
        ) : page === 'Owner Studio' ? (
          <OwnerStudio session={session} isOwner={isOwner} authLoading={authLoading} loginLoading={loginLoading} onLogin={handleOwnerLogin} onLogout={handleOwnerLogout} />
        ) : (
          <section className="placeholder-page">
            <span className="eyebrow">CURIOSITY LAB</span><h1>{page}</h1>
            <p>This section is being developed. Stay curious — there's more to come!</p>
            <button className="primary-button" onClick={() => setPage('Home')}>← Back to Home</button>
          </section>
        )}
      </main>

      <footer className="footer">
        <strong>Curiosity Lab</strong><p>Explore. Understand. Discover.</p>
        <nav className="footer-links" aria-label="Footer navigation">
          {['About', 'Pricing', 'Feedback', 'Terms', 'Privacy', 'Refunds'].map((item) => (
            <button key={item} onClick={() => setPage(item)}>{item === 'Refunds' ? 'Refund policy' : item === 'Terms' ? 'Terms of use' : item}</button>
          ))}
        </nav>
        <small>© 2026 Curiosity Lab. All rights reserved.</small>
      </footer>
    </div>
  )
}

export default App
