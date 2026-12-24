import { useEffect, useState } from 'react'
import './App.css'
import AnatomyDictionary from './components/AnatomyDictionary'
import OwnerStudio from './components/OwnerStudio'
import PublicLearningLibrary from './components/PublicLearningLibrary'
import PublicStudyMaterials from './components/PublicStudyMaterials'
import PublicCommunity from './components/PublicCommunity'
import PublicFeedback from './components/PublicFeedback'
import { supabase } from './lib/supabase'

const OWNER_EMAIL = 'mohamedawshan2008@gmail.com'

function App() {
  const [theme, setTheme] = useState('dark')
  const [page, setPage] = useState('Home')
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

  useEffect(() => {
    if (session?.user?.email && session.user.email.toLowerCase() !== OWNER_EMAIL) {
      supabase.auth.signOut()
      setSession(null)
      setPage('Home')
      setAuthMessage('This Google account is not authorised to access Owner Studio.')
    }
  }, [session])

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
          <>
            <section className="hero">
              <div className="hero-content">
                <span className="eyebrow">A WORLD OF KNOWLEDGE AWAITS</span>
                <h1>Never stop<span> being curious.</span></h1>
                <p>Explore science, discover new ideas and understand the fascinating world around you. Your journey of discovery starts here.</p>
                <div className="hero-actions">
                  <button className="primary-button" onClick={() => setPage('Anatomy Dictionary')}>Explore Anatomy →</button>
                  <button className="secondary-button" onClick={() => setPage('Learning Library')}>Discover Learning</button>
                </div>
              </div>
              <div className="hero-art">
                <div className="orbit orbit-one"></div><div className="orbit orbit-two"></div>
                <div className="planet">✦</div>
                <span className="floating-symbol symbol-one">⚛</span>
                <span className="floating-symbol symbol-two">∑</span>
                <span className="floating-symbol symbol-three">DNA</span>
              </div>
            </section>

            <section className="explore-section">
              <div className="section-heading">
                <span className="eyebrow">START EXPLORING</span>
                <h2>Knowledge is everywhere.</h2>
                <p>Choose a destination and follow your curiosity.</p>
              </div>
              <div className="feature-grid">
                <button className="feature-card" onClick={() => setPage('Anatomy Dictionary')}>
                  <span className="feature-icon">🧬</span><h3>Anatomy Dictionary</h3>
                  <p>Explore 7,113 anatomical records, terminology and descriptions.</p><span className="card-link">Explore dictionary →</span>
                </button>
                <button className="feature-card" onClick={() => setPage('Learning Library')}>
                  <span className="feature-icon">📚</span><h3>Learning Library</h3>
                  <p>Discover educational resources and expand your knowledge.</p><span className="card-link">Explore library →</span>
                </button>
                <button className="feature-card" onClick={() => setPage('Study Materials')}>
                  <span className="feature-icon">🔬</span><h3>Study Materials</h3>
                  <p>Find useful materials for learning and scientific exploration.</p><span className="card-link">View materials →</span>
                </button>
                <button className="feature-card" onClick={() => setPage('Community')}>
                  <span className="feature-icon">🌍</span><h3>Community</h3>
                  <p>Share knowledge, discover contributions and learn together.</p><span className="card-link">Meet the community →</span>
                </button>
              </div>
            </section>
          </>
        ) : page === 'Anatomy Dictionary' ? (
          <AnatomyDictionary />
        ) : page === 'Learning Library' ? (
          <PublicLearningLibrary />
        ) : page === 'Study Materials' ? (
          <PublicStudyMaterials />
        ) : page === 'Community' ? (
          <PublicCommunity />
        ) : page === 'Feedback' ? (
          <PublicFeedback />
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
        <small>© 2026 Curiosity Lab. All rights reserved.</small>
      </footer>
    </div>
  )
}

export default App
