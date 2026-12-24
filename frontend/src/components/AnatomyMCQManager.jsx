import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './AnatomyMCQManager.css'

const EMPTY = { question: '', options: ['', '', '', ''], correct: 0, explanation: '', status: 'draft', topic: 'terminology', difficulty: 'medium' }
const TOPICS = [
  ['terminology','Latin terminology'],
  ['definition','Definition'],
  ['similarity','Similarity'],
  ['difference','Difference'],
]

function AnatomyMCQManager() {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [term, setTerm] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [quizId, setQuizId] = useState(null)
  const [quizStatus, setQuizStatus] = useState('draft')
  const [questionId, setQuestionId] = useState(null)
  const [questionOrder, setQuestionOrder] = useState(1)
  const [questionsList, setQuestionsList] = useState([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [bankSearch, setBankSearch] = useState('')
  const [bankChapter, setBankChapter] = useState('')
  const [bankCategory, setBankCategory] = useState('')
  const [bankDifficulty, setBankDifficulty] = useState('')
  const [bankPage, setBankPage] = useState(0)
  const [bankRows, setBankRows] = useState([])
  const [bankTotal, setBankTotal] = useState(0)
  const [bankLoading, setBankLoading] = useState(false)

  const loadBank = useCallback(async () => {
    setBankLoading(true)
    const { data, error: bankError } = await supabase.rpc('curiosity_lab_get_owner_anatomy_mcqs', {
      p_search: bankSearch.trim() || null,
      p_chapter: bankChapter || null,
      p_category: bankCategory.trim() || null,
      p_difficulty: bankDifficulty || null,
      p_limit: 30,
      p_offset: bankPage * 30,
    })
    if (bankError) setError(bankError.message)
    else {
      setBankRows(data || [])
      setBankTotal(Number(data?.[0]?.total_count || 0))
    }
    setBankLoading(false)
  }, [bankSearch, bankChapter, bankCategory, bankDifficulty, bankPage])

  useEffect(() => { loadBank() }, [loadBank])

  useEffect(() => {
    let active = true
    async function findTerms() {
      let query = supabase.from('anatomy_terms').select('number,latin_term,uk_english,us_english,category').order('number').limit(30)
      if (search.trim()) query = query.or('latin_term.ilike.%' + search.trim().replace(/[,%()]/g,' ') + '%,uk_english.ilike.%' + search.trim().replace(/[,%()]/g,' ') + '%')
      const { data, error: e } = await query
      if (active) { if (e) setError(e.message); else setResults(data || []) }
    }
    findTerms()
    return () => { active = false }
  }, [search])

  async function loadQuestion(question, status=quizStatus) {
    const [{ data: options, error: optionError }, { data: key, error: keyError }] = await Promise.all([
      supabase.from('quiz_options').select('id,option_text,display_order').eq('question_id', question.id).order('display_order'),
      supabase.from('quiz_answer_keys').select('correct_option_ids,explanation').eq('question_id', question.id).single(),
    ])
    if (optionError || keyError) { setError((optionError || keyError).message); return }
    const correctId = key.correct_option_ids?.[0]
    setForm({
      question: question.question_text,
      options: [0,1,2,3].map(i => options?.[i]?.option_text || ''),
      correct: Math.max(0, (options || []).findIndex(o => o.id === correctId)),
      explanation: key.explanation || '',
      status,
      topic: question.question_topic || 'terminology',
      difficulty: question.question_difficulty || 'medium',
    })
    setQuestionId(question.id)
    setQuestionOrder(question.display_order||1)
  }

  async function chooseTerm(item, selectedQuestionId = null) {
    setTerm(item); setError(''); setNotice(''); setLoading(true)
    setForm(EMPTY); setQuizId(null); setQuestionId(null); setQuestionsList([]); setQuizStatus('draft')
    const { data: link, error: linkError } = await supabase.from('anatomy_term_quizzes').select('quiz_id').eq('anatomy_term_number', item.number).maybeSingle()
    if (linkError) { setError(linkError.message); setLoading(false); return }
    if (link?.quiz_id) {
      const [{ data: quiz, error: quizError }, { data: questions, error: questionError }] = await Promise.all([
        supabase.from('quizzes').select('id,title,status').eq('id', link.quiz_id).single(),
        supabase.from('quiz_questions').select('id,question_text,question_topic,question_difficulty,display_order').eq('quiz_id', link.quiz_id).order('display_order'),
      ])
      if (quizError || questionError) { setError((quizError || questionError).message); setLoading(false); return }
      setQuizId(quiz.id); setQuizStatus(quiz.status); setQuestionsList(questions||[])
      if (questions?.length) await loadQuestion(questions.find(q => q.id === selectedQuestionId) || questions[0],quiz.status)
      else { setForm({...EMPTY,status:quiz.status});setQuestionOrder(1) }
    } else {
      setForm(EMPTY);setQuestionOrder(1)
    }
    setLoading(false)
  }

  function startNewQuestion() {
    setQuestionId(null)
    setQuestionOrder(Math.max(0,...questionsList.map(x=>Number(x.display_order||0)))+1)
    setForm({...EMPTY,status:'draft',topic:'definition'})
    setError('');setNotice('Write a new question for this dictionary term.')
  }

  function changeOption(index, value) {
    setForm(v => ({ ...v, options: v.options.map((x,i) => i === index ? value : x) }))
  }

  async function save(event) {
    event.preventDefault()
    if (!term) return
    const cleanOptions = form.options.map(x => x.trim())
    if (!form.question.trim() || cleanOptions.some(x => !x)) { setError('Enter the question and all four answer options.'); return }
    if (new Set(cleanOptions.map(x => x.toLowerCase())).size !== 4) { setError('All four answer options must be different.'); return }
    setSaving(true); setError(''); setNotice('')
    const { data: userData } = await supabase.auth.getUser()
    let activeQuizId = quizId
    if (!activeQuizId) {
      const { data, error: createError } = await supabase.from('quizzes').insert({
        title: 'Anatomy MCQ — ' + term.latin_term,
        description: 'Anatomy practice questions for dictionary term ' + term.number,
        target_type: 'independent', target_id: null, passing_score: 100,
        allow_retries: true, created_by: userData.user?.id, status: 'draft',
      }).select('id').single()
      if (createError) { setError(createError.message); setSaving(false); return }
      activeQuizId = data.id
    } else {
      const { error: draftError } = await supabase.from('quizzes').update({ status: 'draft' }).eq('id', activeQuizId)
      if (draftError) { setError(draftError.message); setSaving(false); return }
    }

    let activeQuestionId = questionId
    const questionPayload={question_text:form.question.trim(),question_type:'single_choice',question_topic:form.topic,question_difficulty:form.difficulty,points:1,display_order:questionOrder}
    if (activeQuestionId) {
      const { error: updateError } = await supabase.from('quiz_questions').update(questionPayload).eq('id', activeQuestionId)
      if (updateError) { setError(updateError.message); setSaving(false); return }
      const { error: deleteError } = await supabase.from('quiz_options').delete().eq('question_id', activeQuestionId)
      if (deleteError) { setError(deleteError.message); setSaving(false); return }
    } else {
      const { data, error: questionError } = await supabase.from('quiz_questions').insert({...questionPayload,quiz_id:activeQuizId}).select('id').single()
      if (questionError) { setError(questionError.message); setSaving(false); return }
      activeQuestionId = data.id
    }
    const { data: insertedOptions, error: optionError } = await supabase.from('quiz_options').insert(cleanOptions.map((option_text, index) => ({ question_id: activeQuestionId, option_text, display_order: index + 1 }))).select('id,display_order')
    if (optionError) { setError(optionError.message); setSaving(false); return }
    const correctOption = insertedOptions.find(x => x.display_order === Number(form.correct) + 1)
    const { error: keyError } = await supabase.from('quiz_answer_keys').upsert({
      question_id: activeQuestionId, correct_option_ids: [correctOption.id],
      accepted_answers: [], explanation: form.explanation.trim(),
    }, { onConflict: 'question_id' })
    if (keyError) { setError(keyError.message); setSaving(false); return }
    if (!quizId) {
      const { error: mapError } = await supabase.from('anatomy_term_quizzes').insert({ anatomy_term_number: term.number, quiz_id: activeQuizId })
      if (mapError) { setError(mapError.message); setSaving(false); return }
    }
    const { error: publishError } = await supabase.from('quizzes').update({ status: form.status }).eq('id', activeQuizId)
    if (publishError) setError(publishError.message)
    else {
      setQuizId(activeQuizId);setQuizStatus(form.status);setQuestionId(activeQuestionId)
      setQuestionsList(list=>{
        const next={id:activeQuestionId,question_text:form.question.trim(),question_topic:form.topic,display_order:questionOrder}
        return [...list.filter(x=>x.id!==activeQuestionId),next].sort((a,b)=>a.display_order-b.display_order)
      })
      setNotice(form.status === 'published' ? 'Question published on the separate Anatomy MCQs page.' : 'Question saved as a draft.')
      await loadBank()
    }
    setSaving(false)
  }

  return <section className="amcq-wrap">
    <header className="amcq-heading"><div><span className="owner-kicker">ANATOMY KNOWLEDGE BANK</span><h2>Anatomy MCQs</h2><p>Create and edit multiple four-option questions for each dictionary term. Visitors practise them on the separate Anatomy MCQs page.</p></div></header>
    <section className="amcq-bank">
      <div className="amcq-bank-heading"><div><h3>Complete MCQ bank</h3><p>{bankTotal.toLocaleString()} questions · 30 questions per page</p></div><button type="button" className="am-secondary" onClick={loadBank}>↻ Refresh</button></div>
      <div className="amcq-bank-filters">
        <input value={bankSearch} onChange={e=>{setBankSearch(e.target.value);setBankPage(0)}} placeholder="Search questions or terms…" aria-label="Search MCQ bank" />
        <input value={bankChapter} onChange={e=>{setBankChapter(e.target.value);setBankPage(0)}} placeholder="Chapter e.g. Caput I" aria-label="Filter by chapter" />
        <input value={bankCategory} onChange={e=>{setBankCategory(e.target.value);setBankPage(0)}} placeholder="Category…" aria-label="Filter by category" />
        <select value={bankDifficulty} onChange={e=>{setBankDifficulty(e.target.value);setBankPage(0)}} aria-label="Filter by difficulty"><option value="">All difficulties</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
      </div>
      {bankLoading ? <div className="am-empty">Loading MCQs…</div> : bankRows.length === 0 ? <div className="am-empty">No MCQs found for these filters.</div> : <div className="amcq-bank-list">
        {bankRows.map(row=><article className="amcq-bank-row" key={row.question_id}>
          <div><div className="amcq-bank-meta"><span>{row.chapter} · {row.category}</span><span>{row.question_topic}</span><span className={'amcq-difficulty '+row.difficulty}>{row.difficulty}</span><span>{row.quiz_status}</span></div><strong>{row.question_text}</strong><small>#{row.term_number} · {row.latin_term} · {row.english_term}</small></div>
          <button type="button" className="am-secondary" onClick={()=>chooseTerm({number:row.term_number,latin_term:row.latin_term,uk_english:row.english_term,us_english:row.english_term,category:row.category},row.question_id)}>Edit</button>
        </article>)}
      </div>}
      <div className="amcq-bank-pagination"><button type="button" className="am-secondary" disabled={bankPage===0||bankLoading} onClick={()=>setBankPage(v=>Math.max(0,v-1))}>← Previous</button><span>Page {bankPage+1} of {Math.max(1,Math.ceil(bankTotal/30))}</span><button type="button" className="am-secondary" disabled={bankLoading||(bankPage+1)*30>=bankTotal} onClick={()=>setBankPage(v=>v+1)}>Next →</button></div>
    </section>
    <div className="amcq-layout">
      <aside className="amcq-picker"><label>Find a dictionary term<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search Latin or English…"/></label><div className="amcq-term-list">{results.map(item=><button type="button" key={item.number} className={term?.number===item.number?'selected':''} onClick={()=>chooseTerm(item)}><small>#{item.number} · {item.category}</small><strong>{item.latin_term}</strong><span>{item.uk_english||item.us_english}</span></button>)}</div></aside>
      <div className="amcq-editor">
        {!term?<div className="am-empty">Choose a dictionary term to manage its MCQs.</div>:loading?<div className="am-empty">Loading questions…</div>:<form onSubmit={save}>
          <div className="amcq-term-title"><span>SELECTED DICTIONARY TERM · #{term.number}</span><h3>{term.latin_term}</h3><p>{term.uk_english||term.us_english}</p></div>
          {quizId&&<div className="amcq-question-picker"><label>Question to edit<select value={questionId||''} onChange={e=>{const q=questionsList.find(x=>x.id===e.target.value);if(q)loadQuestion(q)}}><option value="">Select a question…</option>{questionsList.map(q=><option key={q.id} value={q.id}>{TOPICS.find(x=>x[0]===q.question_topic)?.[1]||'MCQ'} · {q.question_text.slice(0,90)}</option>)}</select></label><button type="button" className="am-secondary" onClick={startNewQuestion}>＋ Add question</button></div>}
          <label>Question category<select value={form.topic} onChange={e=>setForm(v=>({...v,topic:e.target.value}))}>{TOPICS.map(x=><option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></label>
          <label>Difficulty<select value={form.difficulty} onChange={e=>setForm(v=>({...v,difficulty:e.target.value}))}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
          <label>Question<textarea rows="3" required value={form.question} onChange={e=>setForm(v=>({...v,question:e.target.value}))} placeholder="Write a clear anatomy question…"/></label>
          <div className="amcq-options"><strong>Four answer options</strong><small>Select the radio button beside the correct answer.</small>{form.options.map((option,index)=><label className="amcq-option" key={index}><input type="radio" name="correct-answer" checked={Number(form.correct)===index} onChange={()=>setForm(v=>({...v,correct:index}))}/><span>{String.fromCharCode(65+index)}.</span><input value={option} onChange={e=>changeOption(index,e.target.value)} placeholder={'Answer option '+(index+1)} required/></label>)}</div>
          <label>Explanation (shown after answering)<textarea rows="3" value={form.explanation} onChange={e=>setForm(v=>({...v,explanation:e.target.value}))} placeholder="Explain why the correct answer is right…"/></label>
          <label>Publication status<select value={form.status} onChange={e=>setForm(v=>({...v,status:e.target.value}))}><option value="draft">Draft — hidden from visitors</option><option value="published">Published — visible on Anatomy MCQs</option></select></label>
          {error&&<div className="am-message am-error">{error}</div>}{notice&&<div className="am-message am-success">{notice}</div>}
          <div className="amcq-actions"><button type="submit" className="am-primary" disabled={saving}>{saving?'Saving…':questionId?'Save question':'Create question'}</button></div>
        </form>}
      </div>
    </div>
    <p className="am-security-note">Only the owner can create, edit or publish questions. Visitors see the four options but never receive the private answer key.</p>
  </section>
}
export default AnatomyMCQManager
