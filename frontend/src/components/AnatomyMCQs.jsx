import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import './AnatomyMCQs.css'

const TOPICS = [
  { value: 'terminology', label: 'Latin terminology' },
  { value: 'definition', label: 'Definitions' },
  { value: 'similarity', label: 'Similarities' },
  { value: 'difference', label: 'Differences' },
]
const DIFFICULTY_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

function AnatomyMCQs() {
  const [facets, setFacets] = useState([])
  const [chapter, setChapter] = useState('')
  const [level, setLevel] = useState(0)
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [answers, setAnswers] = useState({})
  const [results, setResults] = useState({})
  const [busy, setBusy] = useState('')
  const [loadingFacets, setLoadingFacets] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadLevels() {
      const { data, error: levelsError } = await supabase.rpc('get_public_anatomy_mcq_levels')
      if (!active) return
      if (levelsError) setError(levelsError.message)
      else {
        const list = data || []
        setFacets(list)
        if (list.length) {
          setChapter(list[0].chapter)
          setLevel(Number(list[0].level_number))
        }
      }
      setLoadingFacets(false)
    }
    loadLevels()
    return () => { active = false }
  }, [])

  const chapters = useMemo(() => [...new Set(facets.map(x => x.chapter))], [facets])
  const levels = useMemo(() => facets.filter(x => x.chapter === chapter), [facets, chapter])
  const selectedLevel = levels.find(x => Number(x.level_number) === Number(level))

  function changeChapter(value) {
    const first = facets.find(x => x.chapter === value)
    setChapter(value)
    setLevel(Number(first?.level_number || 0))
    setAnswers({})
    setResults({})
  }
  function changeLevel(value) {
    setLevel(Number(value))
    setAnswers({})
    setResults({})
  }

  useEffect(() => {
    if (!chapter || !level) return
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      const response = level === -1
        ? await supabase.rpc('get_public_anatomy_mcq_extra_practice')
        : await supabase.rpc('get_public_anatomy_mcqs_by_level', {
            p_chapter: chapter,
            p_category: null,
            p_difficulty: null,
            p_level: level,
            p_search: search.trim() || null,
          })
      if (!active) return
      if (response.error) setError(response.error.message)
      else {
        const list = response.data || []
        setRows(level === -1 && search.trim()
          ? list.filter(row => [row.latin_term,row.english_term,row.question_text].some(value => (value || '').toLowerCase().includes(search.trim().toLowerCase())))
          : list)
      }
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [chapter, level, search])

  async function checkAnswer(row) {
    const optionId = answers[row.question_id]
    if (!optionId) return
    setBusy(row.question_id)
    setError('')
    const { data, error: checkError } = await supabase.rpc('check_anatomy_question_answer', {
      p_question_id: row.question_id,
      p_option_id: optionId,
    })
    if (checkError) setError(checkError.message)
    else setResults(v => ({ ...v, [row.question_id]: data }))
    setBusy('')
  }

  return <section className="anatomy-mcqs-page">
    <header className="amq-hero">
      <span className="eyebrow">ANATOMY KNOWLEDGE CHECK</span>
      <h1>Anatomy MCQs</h1>
      <p>This is a separate practice page from the Anatomy Dictionary. Select a chapter and a level. Each level contains exactly ten questions; category and difficulty are shown on every question.</p>
      <div className="amq-level-controls">
        <label>Chapter<select value={chapter} onChange={e => changeChapter(e.target.value)} disabled={loadingFacets}><option value="">Choose chapter</option>{chapters.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Level<select value={level || ''} onChange={e => changeLevel(e.target.value)} disabled={!levels.length}><option value="">Choose level</option>{levels.map(x => <option key={x.level_number} value={x.level_number}>Level {x.level_number} · 10 MCQs</option>)}{chapter === 'Quick Revision' && <option value={-1}>Extra practice · questions outside full levels</option>}</select></label>
      </div>
      <div className="amq-controls">
        <input value={search} onChange={e => { setSearch(e.target.value); setAnswers({}); setResults({}) }} placeholder="Search within this level…" aria-label="Search this MCQ level" />
      </div>
    </header>
    {error && <div className="amq-message error" role="alert">{error}</div>}
    {loadingFacets ? <div className="amq-empty">Loading chapters and levels…</div> : !facets.length ? <div className="amq-empty">No complete ten-question levels are available yet.</div> : loading ? <div className="amq-empty">Loading this level…</div> : rows.length === 0 ? <div className="amq-empty">No questions match this search in the selected level.</div> : <>
      <div className="amq-results-head"><span>{chapter}</span><span>{level === -1 ? 'Extra practice · '+rows.length+' questions' : 'Level '+level+' · '+rows.length+' of 10 questions'}</span></div>
      <div className="amq-question-list">
        {rows.map((row,index) => {
          const result = results[row.question_id]
          return <article className="amq-question-card" key={row.question_id}>
            <div className="amq-card-meta">
              <span className="amq-topic">{TOPICS.find(x => x.value === row.question_topic)?.label || 'Anatomy MCQ'}</span>
              <span>{row.category}</span>
              <span className={'amq-difficulty-tag '+row.difficulty}>{DIFFICULTY_LABELS[row.difficulty] || row.difficulty}</span>
              <span>Question {index + 1} of {rows.length}</span>
            </div>
            <div className="amq-term"><strong>{row.latin_term}</strong><span>{row.english_term}</span></div>
            <h2>{row.question_text}</h2>
            <div className="amq-options">
              {(row.options || []).map((option,i) => <label key={option.id} className={result && option.id===answers[row.question_id] ? (result.is_correct?'correct':'incorrect') : ''}>
                <input type="radio" name={'answer-'+row.question_id} value={option.id} checked={answers[row.question_id]===option.id} disabled={!!result} onChange={() => setAnswers(v=>({...v,[row.question_id]:option.id}))} />
                <span>{String.fromCharCode(65+i)}.</span>{option.option_text}
              </label>)}
            </div>
            <button className="amq-check" disabled={!answers[row.question_id] || busy===row.question_id || !!result} onClick={()=>checkAnswer(row)}>
              {busy===row.question_id?'Checking…':result?'Answer checked':'Check answer'}
            </button>
            {result && <div className={result.is_correct?'amq-explanation correct':'amq-explanation incorrect'}>
              <strong>{result.is_correct?'Correct!':'Not quite. Correct answer: '+result.correct_answer}</strong>
              {result.explanation && <p>{result.explanation}</p>}
            </div>}
          </article>
        })}
      </div>
      {level !== -1 && <div className="amq-pagination">
        <button disabled={!levels.some(x => Number(x.level_number) < Number(level))} onClick={() => changeLevel(levels.filter(x => Number(x.level_number) < Number(level)).slice(-1)[0]?.level_number || level)}>← Previous level</button>
        <span>Level {level} / {levels.length}</span>
        <button disabled={!levels.some(x => Number(x.level_number) > Number(level))} onClick={() => changeLevel(levels.find(x => Number(x.level_number) > Number(level))?.level_number || level)}>Next level →</button>
      </div>}
    </>}
  </section>
}

export default AnatomyMCQs
