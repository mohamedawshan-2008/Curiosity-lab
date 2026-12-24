import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import './AnatomyDictionary.css'

const PAGE_SIZE = 20
const TOTAL_RECORDS = 7113
const SELECT_FIELDS = [
  'number', 'latin_term', 'latin_synonyms', 'uk_english', 'us_english',
  'english_synonyms', 'other', 'chapter', 'chapter_title', 'section',
  'section_title', 'category', 'description', 'endnotes', 'source',
  'source_page', 'image_url', 'image_caption', 'image_alt',
  'image_source_url', 'image_credit', 'image_license', 'content_status'
].join(', ')

function asList(value) {
  if (Array.isArray(value)) return value.filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value]
  return []
}

function AnatomyDictionary() {
  const [records, setRecords] = useState([])
  const [categories, setCategories] = useState([])
  const [chapters, setChapters] = useState([])
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [category, setCategory] = useState('')
  const [chapter, setChapter] = useState('')
  const [chapterOpen, setChapterOpen] = useState(false)
  const [chapterSearch, setChapterSearch] = useState('')
  const [language, setLanguage] = useState('latin')
  const [page, setPage] = useState(0)
  const [pageInput, setPageInput] = useState('1')
  const [total, setTotal] = useState(0)
  const [selectedRecord, setSelectedRecord] = useState(null)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')
  const [mcq, setMcq] = useState(null)
  const [mcqChoice, setMcqChoice] = useState('')
  const [mcqResult, setMcqResult] = useState(null)
  const [mcqLoading, setMcqLoading] = useState(false)
  const [mcqBusy, setMcqBusy] = useState(false)
  const [mcqError, setMcqError] = useState('')

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const visibleChapters = useMemo(() => {
    const term = chapterSearch.trim().toLowerCase()
    if (!term) return chapters
    return chapters.filter(item =>
      `${item.value} ${item.title}`.toLowerCase().includes(term)
    )
  }, [chapters, chapterSearch])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 280)
    return () => window.clearTimeout(timer)
  }, [search])

  // Fetch all 7,113 rows in safe batches so every chapter and category appears.
  useEffect(() => {
    let cancelled = false

    async function loadFilters() {
      try {
        const rows = []
        const batchSize = 1000
        for (let start = 0; ; start += batchSize) {
          const { data, error: fetchError } = await supabase
            .from('anatomy_terms')
            .select('category, chapter, chapter_title')
            .order('number', { ascending: true })
            .range(start, start + batchSize - 1)
          if (fetchError) throw fetchError
          rows.push(...(data || []))
          if (!data || data.length < batchSize) break
        }
        if (cancelled) return

        setCategories([...new Set(rows.map(row => row.category).filter(Boolean))]
          .sort((a, b) => a.localeCompare(b)))

        const chapterMap = new Map()
        rows.forEach(row => {
          if (row.chapter) chapterMap.set(row.chapter, row.chapter_title || row.chapter)
        })
        setChapters([...chapterMap.entries()].map(([value, title]) => ({ value, title })))
      } catch (fetchError) {
        if (!cancelled) setError(fetchError.message || 'Could not load dictionary filters.')
      } finally {
      }
    }

    loadFilters()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadRecords() {
      setLoading(true)
      setError('')
      try {
        let query = supabase
          .from('anatomy_terms')
          .select(SELECT_FIELDS, { count: 'exact' })

        if (debouncedSearch) {
          // Remove PostgREST filter separators while retaining ordinary term punctuation.
          const safeSearch = debouncedSearch.replace(/[,%()\\]/g, '').trim()
          if (safeSearch) {
            const pattern = `%${safeSearch}%`
            query = query.or(
              `latin_term.ilike.${pattern},uk_english.ilike.${pattern},us_english.ilike.${pattern}`
            )
          }
        }
        if (category) query = query.eq('category', category)
        if (chapter) query = query.eq('chapter', chapter)

        const from = page * PAGE_SIZE
        const { data, error: fetchError, count } = await query
          .order('number', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (fetchError) throw fetchError
        if (cancelled) return
        setRecords(data || [])
        setTotal(count || 0)
      } catch (fetchError) {
        if (!cancelled) {
          setRecords([])
          setTotal(0)
          setError(fetchError.message || 'Could not load anatomical records.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadRecords()
    return () => { cancelled = true }
  }, [debouncedSearch, category, chapter, page, reloadKey])

  useEffect(() => setPageInput(String(page + 1)), [page])

  useEffect(() => {
    if (!selectedRecord) return undefined
    function onKeyDown(event) {
      if (event.key === 'Escape') setSelectedRecord(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedRecord])

  useEffect(() => {
    let cancelled = false
    async function loadMcq() {
      setMcq(null); setMcqChoice(''); setMcqResult(null); setMcqError('')
      if (!selectedRecord) return
      setMcqLoading(true)
      const { data: link, error: linkError } = await supabase.from('anatomy_term_quizzes').select('quiz_id').eq('anatomy_term_number', selectedRecord.number).maybeSingle()
      if (linkError) { if (!cancelled) setMcqError(linkError.message); setMcqLoading(false); return }
      if (!link?.quiz_id) { if (!cancelled) setMcqLoading(false); return }
      const { data: quiz, error: quizError } = await supabase.from('quizzes').select('id,status').eq('id', link.quiz_id).maybeSingle()
      if (quizError || !quiz || quiz.status !== 'published') { if (!cancelled) { setMcqError(quizError?.message || ''); setMcqLoading(false) } return }
      const { data: questions, error: questionError } = await supabase.from('quiz_questions').select('id,question_text').eq('quiz_id', quiz.id).order('display_order').limit(1)
      if (questionError || !questions?.length) { if (!cancelled) { setMcqError(questionError?.message || ''); setMcqLoading(false) } return }
      const { data: options, error: optionError } = await supabase.from('quiz_options').select('id,option_text,display_order').eq('question_id', questions[0].id).order('display_order')
      if (!cancelled) {
        if (optionError) setMcqError(optionError.message)
        else if (options?.length === 4) setMcq({ question: questions[0].question_text, options })
        setMcqLoading(false)
      }
    }
    loadMcq()
    return () => { cancelled = true }
  }, [selectedRecord])

  async function checkMcqAnswer() {
    if (!selectedRecord || !mcqChoice) return
    setMcqBusy(true); setMcqResult(null); setMcqError('')
    const { data, error: checkError } = await supabase.rpc('check_anatomy_mcq_answer', {
      p_anatomy_term_number: selectedRecord.number,
      p_option_id: mcqChoice,
    })
    if (checkError) setMcqError(checkError.message)
    else setMcqResult(data)
    setMcqBusy(false)
  }

  function updateSearch(value) {
    setSearch(value)
    setPage(0)
    setSelectedRecord(null)
  }

  function updateCategory(value) {
    setCategory(value)
    setPage(0)
    setSelectedRecord(null)
  }

  function updateChapter(value) {
    setChapter(value)
    setChapterOpen(false)
    setChapterSearch('')
    setPage(0)
    setSelectedRecord(null)
  }

  function resetFilters() {
    setSearch('')
    setDebouncedSearch('')
    setCategory('')
    setChapter('')
    setChapterSearch('')
    setChapterOpen(false)
    setPage(0)
    setSelectedRecord(null)
  }

  function goToPage() {
    const requested = Number(pageInput)
    if (!Number.isInteger(requested) || requested < 1 || requested > totalPages) {
      setPageInput(String(page + 1))
      return
    }
    setPage(requested - 1)
    setSelectedRecord(null)
  }

  function handlePageInput(event) {
    if (/^\d*$/.test(event.target.value)) setPageInput(event.target.value)
  }

  function openRecord(record) {
    setSelectedRecord(record)
  }

  const firstResult = total ? page * PAGE_SIZE + 1 : 0
  const lastResult = Math.min((page + 1) * PAGE_SIZE, total)
  const selectedChapterTitle = chapters.find(item => item.value === chapter)?.title

  return (
    <section className="anatomy-page">
      <div className="anatomy-hero">
        <div className="anatomy-hero-copy">
          <span className="anatomy-eyebrow"><span className="eyebrow-dot" /> THE LANGUAGE OF THE HUMAN BODY</span>
          <h1>Anatomy <span>Dictionary</span></h1>
          <p>Explore anatomical terminology, from precise Latin names to their English equivalents.</p>
          <div className="anatomy-hero-meta">
            <span><b>7,113</b> indexed terms</span>
            <i />
            <span>Latin &amp; English</span>
            <i />
            <span>Browse by chapter</span>
          </div>
        </div>
        <div className="anatomy-hero-art" aria-hidden="true">
          <div className="anatomy-orbit orbit-a" />
          <div className="anatomy-orbit orbit-b" />
          <div className="anatomy-orbit orbit-c" />
          <div className="anatomy-core">✣</div>
          <span className="anatomy-float float-a">Aa</span>
          <span className="anatomy-float float-b">骨</span>
          <span className="anatomy-float float-c">∑</span>
        </div>
      </div>

      <div className="anatomy-overview">
        <div className="overview-card overview-primary">
          <span className="overview-icon">⌕</span>
          <div><strong>{TOTAL_RECORDS.toLocaleString()}</strong><small>Terminology records</small></div>
        </div>
        <div className="overview-card">
          <span className="overview-icon">⌘</span>
          <div><strong>{chapters.length || '—'}</strong><small>Anatomical chapters</small></div>
        </div>
        <div className="overview-card">
          <span className="overview-icon">文</span>
          <div><strong>2 languages</strong><small>Latin and English</small></div>
        </div>
        <div className="overview-card overview-match">
          <span className="overview-icon">≡</span>
          <div><strong>{total.toLocaleString()}</strong><small>Matching results</small></div>
        </div>
      </div>

      <div className="dictionary-workspace">
        <div className="dictionary-section-heading">
          <div>
            <span className="anatomy-section-kicker">EXPLORE THE COLLECTION</span>
            <h2>Find a term</h2>
            <p>Search the full collection or narrow it down by classification.</p>
          </div>
          <button className="dictionary-reset" type="button" onClick={resetFilters} disabled={!search && !category && !chapter}>
            <span>↺</span> Clear filters
          </button>
        </div>

        <div className="dictionary-filter-panel">
          <label className="dictionary-search-field">
            <span className="field-icon">⌕</span>
            <span className="sr-only">Search anatomical terms</span>
            <input
              type="search"
              value={search}
              onChange={event => updateSearch(event.target.value)}
              placeholder="Search Latin or English terminology..."
            />
            {search && <button type="button" aria-label="Clear search" onClick={() => updateSearch('')}>×</button>}
            <kbd>⌕</kbd>
          </label>

          <label className="dictionary-select-field">
            <span className="filter-label">CATEGORY</span>
            <select value={category} onChange={event => updateCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>

          <div className="chapter-selector dictionary-select-field">
            <span className="filter-label">CHAPTER</span>
            <button
              type="button"
              className="chapter-trigger"
              onClick={() => setChapterOpen(open => !open)}
              aria-expanded={chapterOpen}
              aria-haspopup="listbox"
            >
              <span>{chapter ? selectedChapterTitle || chapter : 'All chapters'}</span>
              <span className="chapter-chevron">{chapterOpen ? '⌃' : '⌄'}</span>
            </button>
            {chapterOpen && (
              <div className="chapter-menu" role="listbox" aria-label="Choose a chapter">
                <div className="chapter-menu-search">
                  <span>⌕</span>
                  <input
                    autoFocus
                    value={chapterSearch}
                    onChange={event => setChapterSearch(event.target.value)}
                    placeholder="Find a chapter..."
                    aria-label="Find a chapter"
                  />
                </div>
                <button type="button" role="option" aria-selected={!chapter} className={!chapter ? 'chapter-option selected' : 'chapter-option'} onClick={() => updateChapter('')}>
                  <span className="chapter-option-number">All</span><span>All chapters</span>
                </button>
                {visibleChapters.map((item, index) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={chapter === item.value}
                    key={item.value}
                    className={chapter === item.value ? 'chapter-option selected' : 'chapter-option'}
                    onClick={() => updateChapter(item.value)}
                  >
                    <span className="chapter-option-number">{String(index + 1).padStart(2, '0')}</span>
                    <span>{item.title}</span>
                  </button>
                ))}
                {visibleChapters.length === 0 && <p className="chapter-empty">No chapters match that search.</p>}
              </div>
            )}
          </div>
        </div>

        <div className="dictionary-results-head">
          <div>
            <span className="anatomy-section-kicker">DICTIONARY INDEX</span>
            <h2>Browse terminology</h2>
            <p>{loading ? 'Retrieving records...' : total ? `Showing ${firstResult.toLocaleString()}–${lastResult.toLocaleString()} of ${total.toLocaleString()} matching terms` : 'No matching terms'}</p>
          </div>
          <div className="dictionary-language-control" aria-label="Display language">
            <button type="button" className={language === 'latin' ? 'active' : ''} onClick={() => setLanguage('latin')}>Latin <span>↗</span></button>
            <button type="button" className={language === 'english' ? 'active' : ''} onClick={() => setLanguage('english')}>English <span>↗</span></button>
          </div>
        </div>

        {error && (
          <div className="dictionary-error" role="alert">
            <span className="error-symbol">!</span>
            <div><strong>We couldn't load the dictionary.</strong><p>{error}</p></div>
            <button type="button" onClick={() => setReloadKey(value => value + 1)}>Retry</button>
          </div>
        )}

        {loading ? (
          <div className="dictionary-loading">
            <span className="loading-spinner" />
            <strong>Gathering anatomical knowledge</strong>
            <p>Please wait while we retrieve the records.</p>
            <div className="loading-lines"><i /><i /><i /></div>
          </div>
        ) : !error && records.length === 0 ? (
          <div className="dictionary-empty-state">
            <span>⌕</span><h3>No terms found</h3>
            <p>Try another spelling or remove one of your filters.</p>
            <button type="button" onClick={resetFilters}>Clear all filters</button>
          </div>
        ) : !error && (
          <div className="dictionary-record-grid">
            {records.map(record => {
              const mainTerm = language === 'latin' ? record.latin_term : (record.uk_english || record.us_english)
              const secondaryTerm = language === 'latin' ? (record.uk_english || record.us_english) : record.latin_term
              return (
                <article
                  className="anatomy-record"
                  key={record.number}
                  role="button"
                  tabIndex={0}
                  onClick={() => openRecord(record)}
                  onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openRecord(record) } }}
                >
                  <div className="record-topline">
                    <span className="record-number">NO. {String(record.number).padStart(4, '0')}</span>
                    <span className="record-open" aria-hidden="true">↗</span>
                  </div>
                  <h3>{mainTerm}</h3>
                  <p className="record-translation">{secondaryTerm}</p>
                  <div className="record-bottomline">
                    <span className="record-category">{record.category || 'Unclassified'}</span>
                    <span className="record-chapter">{record.chapter || '—'}</span>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!loading && !error && total > 0 && (
          <div className="dictionary-pagination">
            <button type="button" className="pagination-arrow" disabled={page === 0} onClick={() => setPage(value => Math.max(0, value - 1))}>← <span>Previous</span></button>
            <div className="pagination-pages">
              <span>PAGE</span><strong>{String(page + 1).padStart(2, '0')}</strong><i>/</i><span>{String(totalPages).padStart(2, '0')}</span>
            </div>
            <button type="button" className="pagination-arrow" disabled={page + 1 >= totalPages} onClick={() => setPage(value => Math.min(totalPages - 1, value + 1))}><span>Next</span> →</button>
          </div>
        )}

        {!loading && !error && totalPages > 1 && (
          <div className="page-browser">
            <label htmlFor="dictionary-page-number">Jump to page</label>
            <input
              id="dictionary-page-number"
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={handlePageInput}
              onKeyDown={event => { if (event.key === 'Enter') goToPage() }}
              aria-label="Page number"
            />
            <span>of {totalPages.toLocaleString()}</span>
            <button type="button" onClick={goToPage}>Go to page <span>→</span></button>
          </div>
        )}
      </div>

      {selectedRecord && (
        <div className="record-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedRecord(null) }}>
          <article className="record-details" role="dialog" aria-modal="true" aria-labelledby="record-detail-title">
            <div className="record-modal-top">
              <span className="anatomy-section-kicker">ANATOMICAL RECORD · #{selectedRecord.number}</span>
              <button className="close-details" type="button" onClick={() => setSelectedRecord(null)} aria-label="Close details">×</button>
            </div>
            <div className="record-modal-title">
              <span className="modal-language-label">LATIN TERM</span>
              <h2 id="record-detail-title">{selectedRecord.latin_term}</h2>
              <p>{selectedRecord.uk_english || selectedRecord.us_english}</p>
              {selectedRecord.us_english && selectedRecord.us_english !== selectedRecord.uk_english && <small>US English: {selectedRecord.us_english}</small>}
            </div>
            <div className="record-detail-grid">
              <div className="detail-item"><span>Category</span><strong>{selectedRecord.category || '—'}</strong></div>
              <div className="detail-item"><span>Chapter</span><strong>{selectedRecord.chapter_title || selectedRecord.chapter || '—'}</strong></div>
              <div className="detail-item"><span>Section</span><strong>{selectedRecord.section_title || selectedRecord.section || '—'}</strong></div>
            </div>
            {asList(selectedRecord.latin_synonyms).length > 0 && <div className="detail-block"><h4>Latin synonyms</h4><p>{asList(selectedRecord.latin_synonyms).join(' · ')}</p></div>}
            {asList(selectedRecord.english_synonyms).length > 0 && <div className="detail-block"><h4>English synonyms</h4><p>{asList(selectedRecord.english_synonyms).join(' · ')}</p></div>}
            {selectedRecord.other && <div className="detail-block"><h4>Other terminology</h4><p>{selectedRecord.other}</p></div>}
            {selectedRecord.description && <div className="detail-block"><h4>Description</h4><p>{selectedRecord.description}</p></div>}
            {selectedRecord.image_url && (
              <figure className="record-image">
                <img src={selectedRecord.image_url} alt={selectedRecord.image_alt || selectedRecord.latin_term} />
                {selectedRecord.image_caption && <figcaption>{selectedRecord.image_caption}</figcaption>}
                {(selectedRecord.image_credit || selectedRecord.image_license) && <small>{selectedRecord.image_credit || ''}{selectedRecord.image_credit && selectedRecord.image_license ? ' · ' : ''}{selectedRecord.image_license || ''}</small>}
                {selectedRecord.image_source_url && <a href={selectedRecord.image_source_url} target="_blank" rel="noreferrer">View image source ↗</a>}
              </figure>
            )}
            {asList(selectedRecord.endnotes).length > 0 && <div className="detail-block"><h4>Endnotes</h4><ol>{asList(selectedRecord.endnotes).map((note, index) => <li key={index}>{note}</li>)}</ol></div>}
            {mcqLoading && <div className="anatomy-mcq"><p>Loading the practice question…</p></div>}
            {mcq && <section className="anatomy-mcq">
              <span className="anatomy-section-kicker">QUICK KNOWLEDGE CHECK</span>
              <h3>Test your knowledge</h3>
              <p className="anatomy-mcq-question">{mcq.question}</p>
              <div className="anatomy-mcq-options">
                {mcq.options.map((option,index)=><label key={option.id} className={mcqResult && option.id===mcqChoice ? (mcqResult.is_correct?'correct':'incorrect') : ''}>
                  <input type="radio" name="anatomy-mcq-answer" value={option.id} checked={mcqChoice===option.id} onChange={()=>{setMcqChoice(option.id);setMcqResult(null)}} />
                  <span>{String.fromCharCode(65+index)}.</span>{option.option_text}
                </label>)}
              </div>
              <button type="button" disabled={!mcqChoice||mcqBusy} onClick={checkMcqAnswer}>{mcqBusy?'Checking…':'Check answer'}</button>
              {mcqResult && <div className={mcqResult.is_correct?'anatomy-mcq-feedback correct':'anatomy-mcq-feedback incorrect'}>
                <strong>{mcqResult.is_correct?'Correct!':'Not quite — the correct answer is '+mcqResult.correct_answer}</strong>
                {mcqResult.explanation && <p>{mcqResult.explanation}</p>}
              </div>}
              {mcqError && <p className="anatomy-mcq-error">{mcqError}</p>}
            </section>}
            <div className="record-source"><span>REFERENCE SOURCE</span><p>{selectedRecord.source || 'Source not specified'}{selectedRecord.source_page ? ` · Page ${selectedRecord.source_page}` : ''}</p></div>
          </article>
        </div>
      )}
    </section>
  )
}

export default AnatomyDictionary
