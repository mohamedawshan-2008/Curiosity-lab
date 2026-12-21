
import { useState } from 'react'
import './App.css'
import AnatomyDictionary from './components/AnatomyDictionary'

function App() {
  const [theme, setTheme] = useState('dark')
  const [page, setPage] = useState('Home')

  const navigation = [
    'Home',
    'Anatomy Dictionary',
    'Learning Library',
    'Study Materials',
    'Community',
    'About'
  ]

  return (
    <div className={`app ${theme}`}>
      <header className="header">
        <button
          className="brand"
          onClick={() => setPage('Home')}
        >
          <span className="brand-icon">✦</span>
          <span>
            <strong>Curiosity Lab</strong>
            <small>Explore. Understand. Discover.</small>
          </span>
        </button>

        <nav className="navigation">
          {navigation.map((item) => (
            <button
              key={item}
              className={page === item ? 'active' : ''}
              onClick={() => setPage(item)}
            >
              {item}
            </button>
          ))}
        </nav>

        <button
          className="theme-button"
          onClick={() =>
            setTheme(theme === 'dark' ? 'light' : 'dark')
          }
          aria-label="Toggle colour theme"
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
      </header>

      <main>
        {page === 'Home' ? (
          <>
            <section className="hero">
              <div className="hero-content">
                <span className="eyebrow">
                  A WORLD OF KNOWLEDGE AWAITS
                </span>

                <h1>
                  Never stop
                  <span> being curious.</span>
                </h1>

                <p>
                  Explore science, discover new ideas and
                  understand the fascinating world around you.
                  Your journey of discovery starts here.
                </p>

                <div className="hero-actions">
                  <button
                    className="primary-button"
                    onClick={() => setPage('Anatomy Dictionary')}
                  >
                    Explore Anatomy →
                  </button>

                  <button
                    className="secondary-button"
                    onClick={() => setPage('Learning Library')}
                  >
                    Discover Learning
                  </button>
                </div>
              </div>

              <div className="hero-art">
                <div className="orbit orbit-one"></div>
                <div className="orbit orbit-two"></div>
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
                <p>
                  Choose a destination and follow your curiosity.
                </p>
              </div>

              <div className="feature-grid">
                <button
                  className="feature-card"
                  onClick={() => setPage('Anatomy Dictionary')}
                >
                  <span className="feature-icon">🧬</span>
                  <h3>Anatomy Dictionary</h3>
                  <p>
                    Explore 7,113 anatomical records,
                    terminology and descriptions.
                  </p>
                  <span className="card-link">
                    Explore dictionary →
                  </span>
                </button>

                <button
                  className="feature-card"
                  onClick={() => setPage('Learning Library')}
                >
                  <span className="feature-icon">📚</span>
                  <h3>Learning Library</h3>
                  <p>
                    Discover educational resources and
                    expand your knowledge.
                  </p>
                  <span className="card-link">
                    Explore library →
                  </span>
                </button>

                <button
                  className="feature-card"
                  onClick={() => setPage('Study Materials')}
                >
                  <span className="feature-icon">🔬</span>
                  <h3>Study Materials</h3>
                  <p>
                    Find useful materials for learning
                    and scientific exploration.
                  </p>
                  <span className="card-link">
                    View materials →
                  </span>
                </button>

                <button
                  className="feature-card"
                  onClick={() => setPage('Community')}
                >
                  <span className="feature-icon">🌍</span>
                  <h3>Community</h3>
                  <p>
                    Share knowledge, discover contributions
                    and learn together.
                  </p>
                  <span className="card-link">
                    Meet the community →
                  </span>
                </button>
              </div>
            </section>
          </>
        ) : page === 'Anatomy Dictionary' ? (
          <AnatomyDictionary />
        ) : (
          <section className="placeholder-page">
            <span className="eyebrow">CURIOSITY LAB</span>

            <h1>{page}</h1>

            <p>
              This section is being developed.
              Stay curious — there's more to come!
            </p>

            <button
              className="primary-button"
              onClick={() => setPage('Home')}
            >
              ← Back to Home
            </button>
          </section>
        )}
      </main>

      <footer className="footer">
        <strong>Curiosity Lab</strong>
        <p>Explore. Understand. Discover.</p>
        <small>
          © 2026 Curiosity Lab. All rights reserved.
        </small>
      </footer>
    </div>
  )
}

export default App
