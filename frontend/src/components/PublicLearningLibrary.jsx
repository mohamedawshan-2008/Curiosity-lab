import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import './PublicLearningLibrary.css'

function PublicLearningLibrary() {
  const [subjects, setSubjects] = useState([])
  const [courses, setCourses] = useState([])
  const [chapters, setChapters] = useState([])
  const [lessons, setLessons] = useState([])
  const [subjectId, setSubjectId] = useState('all')
  const [courseId, setCourseId] = useState('all')
  const [chapterId, setChapterId] = useState('all')
  const [selectedLesson, setSelectedLesson] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      const [s, c, ch, l] = await Promise.all([
        supabase.from('subjects').select('id,name,description').eq('status','published').order('display_order'),
        supabase.from('courses').select('id,subject_id,title,description,difficulty,cover_image_url').eq('status','published').order('display_order'),
        supabase.from('chapters').select('id,course_id,title,description').eq('status','published').order('display_order'),
        supabase.from('lessons').select('id,course_id,chapter_id,title,summary,lesson_type,content,learning_objectives,duration_minutes').eq('status','published').order('display_order'),
      ])
      if (!active) return
      const failed = [s,c,ch,l].find(x => x.error)
      if (failed) setError(failed.error.message)
      else { setSubjects(s.data || []); setCourses(c.data || []); setChapters(ch.data || []); setLessons(l.data || []) }
      setLoading(false)
    }
    load()
    supabase.auth.getSession().then(({ data }) => { if (active) setSession(data.session) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => { if (active) { setSession(nextSession); window.setTimeout(() => { if (active) load() }, 0) } })
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  const visibleCourses = useMemo(() => courses.filter(c => subjectId === 'all' || c.subject_id === subjectId), [courses, subjectId])
  const visibleChapters = useMemo(() => chapters.filter(c => (courseId === 'all' || c.course_id === courseId) && visibleCourses.some(v => v.id === c.course_id)), [chapters, courseId, visibleCourses])
  const visibleLessons = useMemo(() => lessons.filter(l => (courseId === 'all' || l.course_id === courseId || chapters.find(ch => ch.id === l.chapter_id)?.course_id === courseId) && (chapterId === 'all' || l.chapter_id === chapterId) && (subjectId === 'all' || visibleCourses.some(c => c.id === (l.course_id || chapters.find(ch => ch.id === l.chapter_id)?.course_id)))), [lessons, courseId, chapterId, subjectId, chapters, visibleCourses])

  async function signIn() { const { error: authError } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.href, queryParams: { prompt: 'select_account' } } }); if (authError) setError(authError.message) }
  function resetFilters() { setSubjectId('all'); setCourseId('all'); setChapterId('all'); setSelectedLesson(null) }
  function renderContent(value) {
    if (value == null) return 'This lesson does not have published content yet.'
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value.map((item, index) => <div className="pll-content-item" key={index}>{renderContent(item)}</div>)
    if (typeof value === 'object') return Object.entries(value).map(([key, item]) => <section className="pll-content-section" key={key}><h4>{key.replace(/[_-]/g,' ')}</h4><div>{renderContent(item)}</div></section>)
    return String(value)
  }

  return <section className="public-library">
    <header className="pll-hero"><span className="eyebrow">LEARN SOMETHING NEW</span><h1>Learning Library</h1><p>Explore courses, follow chapters and learn at your own pace.</p><div className="pll-counts"><span>{subjects.length} subjects</span><span>{courses.length} courses</span><span>{lessons.length} available lessons</span>{!session && <button className="pll-signin" onClick={signIn}>Sign in to access purchased content</button>}</div></header>
    <div className="pll-filterbar">
      <label>Subject<select value={subjectId} onChange={e => {setSubjectId(e.target.value);setCourseId('all');setChapterId('all');setSelectedLesson(null)}}><option value="all">All subjects</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Course<select value={courseId} onChange={e=>{setCourseId(e.target.value);setChapterId('all');setSelectedLesson(null)}}><option value="all">All courses</option>{visibleCourses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>Chapter<select value={chapterId} onChange={e=>{setChapterId(e.target.value);setSelectedLesson(null)}}><option value="all">All chapters</option>{visibleChapters.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <button onClick={resetFilters}>Reset filters</button>
    </div>
    {error && <div className="pll-error">Unable to load the learning library: {error}</div>}
    {loading ? <div className="pll-empty">Loading published learning content…</div> : <div className="pll-layout">
      <aside className="pll-course-list"><div className="pll-list-head"><h2>Available lessons</h2><span>{visibleLessons.length}</span></div>
        {visibleLessons.length ? visibleLessons.map(lesson=><button key={lesson.id} className={selectedLesson?.id===lesson.id?'selected':''} onClick={()=>setSelectedLesson(lesson)}><span className="pll-lesson-icon">▤</span><span><strong>{lesson.title}</strong><small>{lesson.lesson_type} · {lesson.duration_minutes} min</small></span><b>›</b></button>) : <p className="pll-empty-inline">No accessible published lessons match these filters yet.</p>}
      </aside>
      <article className="pll-reader">{selectedLesson ? <><span className="eyebrow">LESSON · {selectedLesson.lesson_type}</span><h2>{selectedLesson.title}</h2><p className="pll-summary">{selectedLesson.summary}</p>{Array.isArray(selectedLesson.learning_objectives) && selectedLesson.learning_objectives.length>0 && <section className="pll-objectives"><h3>What you'll learn</h3><ul>{selectedLesson.learning_objectives.map((o,i)=><li key={i}>{typeof o==='string'?o:JSON.stringify(o)}</li>)}</ul></section>}<div className="pll-lesson-content">{renderContent(selectedLesson.content)}</div></> : <div className="pll-reader-empty"><span>✦</span><h2>Choose a lesson to begin</h2><p>Select any available lesson from the list. Free previews are available without an account; paid content requires the appropriate access.</p></div>}</article>
    </div>}
    <p className="pll-footnote">Content availability is determined by Curiosity Lab's publishing and access rules.</p>
  </section>
}
export default PublicLearningLibrary
