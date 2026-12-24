import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './AnatomyMCQs.css'

const PAGE_SIZE = 20
const TOPICS = [
  { value: 'all', label: 'All question types' },
  { value: 'terminology', label: 'Latin terminology' },
  { value: 'definition', label: 'Definitions' },
  { value: 'similarity', label: 'Similarities' },
  { value: 'difference', label: 'Differences' },
]

function AnatomyMCQs() {
  const [topic, setTopic] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState([])
  const [answers, setAnswers] = useState({})
  const [results, setResults] = useState({})
  const [busy, setBusy] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true); setError(''); setNotice('')
      const { data, error: queryError } = await supabase.rpc('get_public_anatomy_mcqs', {
        p_topic: topic,
        p_search: search.trim() || null,
        p_limit: PAGE_SIZE + 1,
        p_offset: page * PAGE_SIZE,
      })
      if (!active) return
      if (queryError) setError(queryError.message)
      else setRows(data || [])
      setLoading(false)
    }
    load()
    return () => { active = false }
  }, [topic, search, page])

  function changeTopic(value) { setTopic(value); setPage(0); setAnswers({}); setResults({}) }
  function changeSearch(value) { setSearch(value); setPage(0); setAnswers({}); setResults({}) }

  async function checkAnswer(row) {
    const optionId = answers[row.question_id]
    if (!optionId) return
    setBusy(row.question_id); setError('')
    const { data, error: checkError } = await supabase.rpc('check_anatomy_question_answer', {
      p_question_id: row.question_id,
      p_option_id: optionId,
    })
    if (checkError) setError(checkError.message)
    else setResults(v => ({ ...v, [row.question_id]: data }))
    setBusy('')
  }

  const visibleRows = rows.slice(0, PAGE_SIZE)
  const hasNext = rows.length > PAGE_SIZE

  return <section className="anatomy-mcqs-page">
    <header className="amq-hero">
      <span className="eyebrow">ANATOMY KNOWLEDGE CHECK</span>
      <h1>Anatomy MCQs</h1>
      <p>Practise anatomical terminology, definitions, similarities and differences. Every question has four options and one correct answer.</p>
      <div className="amq-controls">
        <input value={search} onChange={e => changeSearch(e.target.value)} placeholder="Search a term or question…" aria-label="Search anatomy MCQs" />
        <select value={topic} onChange={e => changeTopic(e.target.value)} aria-label="Filter question type">
          {TOPICS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </div>
    </header>
    {error && <div className="amq-message error" role="alert">{error}</div>}
    {notice && <div className="amq-message" role="status">{notice}</div>}
    {loading ? <div className="amq-empty">Loading questions…</div> : visibleRows.length === 0 ? <div className="amq-empty">No questions match this search. Try another term or question type.</div> : <>
      <div className="amq-results-head"><span>{TOPICS.find(x => x.value === topic)?.label}</span><span>Page {page + 1}</span></div>
      <div className="amq-question-list">
        {visibleRows.map((row,index) => {
          const result = results[row.question_id]
          return <article className="amq-question-card" key={row.question_id}>
            <div className="amq-card-meta">
              <span className="amq-topic">{TOPICS.find(x => x.value === row.question_topic)?.label || 'Anatomy MCQ'}</span>
              <span>Term #{row.term_number} · {row.chapter || 'Anatomy'}</span>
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
      <div className="amq-pagination">
        <button disabled={page===0} onClick={()=>setPage(v=>Math.max(0,v-1))}>← Previous</button>
        <span>Page {page+1}</span>
        <button disabled={!hasNext} onClick={()=>setPage(v=>v+1)}>Next →</button>
      </div>
    </>}
  </section>
}

export default AnatomyMCQs
