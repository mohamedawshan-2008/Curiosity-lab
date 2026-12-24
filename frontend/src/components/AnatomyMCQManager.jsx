import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './AnatomyMCQManager.css'

const EMPTY = { question: '', options: ['', '', '', ''], correct: 0, explanation: '', status: 'draft' }

function AnatomyMCQManager() {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [term, setTerm] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [quizId, setQuizId] = useState(null)
  const [questionId, setQuestionId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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

  async function chooseTerm(item) {
    setTerm(item); setError(''); setNotice(''); setLoading(true)
    setForm(EMPTY); setQuizId(null); setQuestionId(null)
    const { data: link, error: linkError } = await supabase.from('anatomy_term_quizzes').select('quiz_id').eq('anatomy_term_number', item.number).maybeSingle()
    if (linkError) { setError(linkError.message); setLoading(false); return }
    if (link?.quiz_id) {
      const { data: quiz, error: quizError } = await supabase.from('quizzes').select('id,title,status').eq('id', link.quiz_id).single()
      const { data: questions, error: questionError } = await supabase.from('quiz_questions').select('id,question_text').eq('quiz_id', link.quiz_id).order('display_order').limit(1)
      if (quizError || questionError) { setError((quizError || questionError).message); setLoading(false); return }
      const question = questions?.[0]
      if (question) {
        const [{ data: options, error: optionError }, { data: key, error: keyError }] = await Promise.all([
          supabase.from('quiz_options').select('id,option_text,display_order').eq('question_id', question.id).order('display_order'),
          supabase.from('quiz_answer_keys').select('correct_option_ids,explanation').eq('question_id', question.id).single(),
        ])
        if (optionError || keyError) { setError((optionError || keyError).message); setLoading(false); return }
        const correctId = key.correct_option_ids?.[0]
        setForm({
          question: question.question_text,
          options: [0,1,2,3].map(i => options?.[i]?.option_text || ''),
          correct: Math.max(0, (options || []).findIndex(o => o.id === correctId)),
          explanation: key.explanation || '',
          status: quiz.status,
        })
        setQuestionId(question.id)
      } else setForm({ ...EMPTY, status: quiz.status })
      setQuizId(quiz.id)
    }
    setLoading(false)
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
        description: 'One-question practice quiz for anatomy dictionary term ' + term.number,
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
    if (activeQuestionId) {
      const { error: updateError } = await supabase.from('quiz_questions').update({ question_text: form.question.trim(), question_type: 'single_choice', points: 1, display_order: 1 }).eq('id', activeQuestionId)
      if (updateError) { setError(updateError.message); setSaving(false); return }
      const { error: deleteError } = await supabase.from('quiz_options').delete().eq('question_id', activeQuestionId)
      if (deleteError) { setError(deleteError.message); setSaving(false); return }
    } else {
      const { data, error: questionError } = await supabase.from('quiz_questions').insert({ quiz_id: activeQuizId, question_text: form.question.trim(), question_type: 'single_choice', points: 1, display_order: 1 }).select('id').single()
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
      setQuizId(activeQuizId); setQuestionId(activeQuestionId)
      setNotice(form.status === 'published' ? 'The four-answer MCQ is published in the public anatomy dictionary.' : 'MCQ saved as a draft.')
    }
    setSaving(false)
  }

  return <section className="amcq-wrap">
    <header className="amcq-heading"><div><span className="owner-kicker">ANATOMY DICTIONARY ASSESSMENTS</span><h2>Anatomy MCQs</h2><p>Create one four-option, single-correct-answer MCQ for each dictionary term.</p></div></header>
    <div className="amcq-layout">
      <aside className="amcq-picker"><label>Find a dictionary term<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search Latin or English…"/></label><div className="amcq-term-list">{results.map(item=><button type="button" key={item.number} className={term?.number===item.number?'selected':''} onClick={()=>chooseTerm(item)}><small>#{item.number} · {item.category}</small><strong>{item.latin_term}</strong><span>{item.uk_english||item.us_english}</span></button>)}</div></aside>
      <div className="amcq-editor">
        {!term?<div className="am-empty">Choose a term to create or edit its MCQ.</div>:loading?<div className="am-empty">Loading MCQ…</div>:<form onSubmit={save}>
          <div className="amcq-term-title"><span>SELECTED DICTIONARY TERM · #{term.number}</span><h3>{term.latin_term}</h3><p>{term.uk_english||term.us_english}</p></div>
          <label>Question<textarea rows="3" required value={form.question} onChange={e=>setForm(v=>({...v,question:e.target.value}))} placeholder="Write a clear anatomy question…"/></label>
          <div className="amcq-options"><strong>Four answer options</strong><small>Select the radio button beside the correct answer.</small>{form.options.map((option,index)=><label className="amcq-option" key={index}><input type="radio" name="correct-answer" checked={Number(form.correct)===index} onChange={()=>setForm(v=>({...v,correct:index}))}/><span>{String.fromCharCode(65+index)}.</span><input value={option} onChange={e=>changeOption(index,e.target.value)} placeholder={'Answer option '+(index+1)} required/></label>)}</div>
          <label>Explanation (shown after answering)<textarea rows="3" value={form.explanation} onChange={e=>setForm(v=>({...v,explanation:e.target.value}))} placeholder="Explain why the correct answer is right…"/></label>
          <label>Publication status<select value={form.status} onChange={e=>setForm(v=>({...v,status:e.target.value}))}><option value="draft">Draft — hidden from visitors</option><option value="published">Published — visible in dictionary</option></select></label>
          {error&&<div className="am-message am-error">{error}</div>}{notice&&<div className="am-message am-success">{notice}</div>}
          <div className="amcq-actions"><button type="submit" className="am-primary" disabled={saving}>{saving?'Saving…':quizId?'Save MCQ':'Create MCQ'}</button></div>
        </form>}
      </div>
    </div>
    <p className="am-security-note">Only the owner can create, edit or publish questions. Visitors see the four options but never receive the private answer key.</p>
  </section>
}
export default AnatomyMCQManager
