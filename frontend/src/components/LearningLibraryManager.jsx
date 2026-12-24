import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './LearningLibraryManager.css'

const TYPES = {
  subjects: {
    label: 'Subjects', table: 'subjects', fields: [
      ['name', 'Name', 'text'], ['slug', 'Slug', 'text'], ['description', 'Description', 'textarea'],
      ['display_order', 'Display order', 'number'], ['status', 'Status', 'status'],
    ], defaults: { name: '', slug: '', description: '', display_order: 0, status: 'draft' },
  },
  courses: {
    label: 'Courses', table: 'courses', fields: [
      ['subject_id', 'Subject', 'subject'], ['title', 'Title', 'text'], ['slug', 'Slug', 'text'],
      ['description', 'Description', 'textarea'], ['cover_image_url', 'Cover image URL', 'text'],
      ['difficulty', 'Difficulty', 'difficulty'], ['display_order', 'Display order', 'number'], ['status', 'Status', 'status'],
    ], defaults: { subject_id: '', title: '', slug: '', description: '', cover_image_url: '', difficulty: 'beginner', display_order: 0, status: 'draft' },
  },
  chapters: {
    label: 'Chapters', table: 'chapters', fields: [
      ['course_id', 'Course', 'course'], ['title', 'Title', 'text'], ['description', 'Description', 'textarea'],
      ['display_order', 'Display order', 'number'], ['status', 'Status', 'status'],
    ], defaults: { course_id: '', title: '', description: '', display_order: 0, status: 'draft' },
  },
  lessons: {
    label: 'Lessons', table: 'lessons', fields: [
      ['course_id', 'Course', 'course'], ['chapter_id', 'Chapter (optional)', 'chapter'],
      ['title', 'Title', 'text'], ['slug', 'Slug', 'text'], ['summary', 'Summary', 'textarea'],
      ['lesson_type', 'Lesson type', 'lesson_type'], ['content', 'Content (JSON)', 'json'],
      ['learning_objectives', 'Learning objectives (JSON array)', 'json'],
      ['duration_minutes', 'Duration (minutes)', 'number'], ['display_order', 'Display order', 'number'], ['status', 'Status', 'status'],
    ], defaults: { course_id: '', chapter_id: '', title: '', slug: '', summary: '', lesson_type: 'text', content: {}, learning_objectives: [], duration_minutes: 0, display_order: 0, status: 'draft' },
  },
}

const LABELS = { draft: 'Draft', published: 'Published', archived: 'Archived' }
const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function LearningLibraryManager() {
  const [kind, setKind] = useState('subjects')
  const [rows, setRows] = useState([])
  const [subjects, setSubjects] = useState([])
  const [courses, setCourses] = useState([])
  const [chapters, setChapters] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState(null)
  const [saving, setSaving] = useState(false)

  const config = TYPES[kind]

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const [list, subjectList, courseList, chapterList] = await Promise.all([
      supabase.from(config.table).select('*').order('display_order').order('created_at', { ascending: false }),
      supabase.from('subjects').select('id,name').order('display_order'),
      supabase.from('courses').select('id,title,subject_id').order('display_order'),
      supabase.from('chapters').select('id,title,course_id').order('display_order'),
    ])
    const failed = [list, subjectList, courseList, chapterList].find((result) => result.error)
    if (failed) setError(failed.error.message)
    else {
      setRows(list.data || [])
      setSubjects(subjectList.data || [])
      setCourses(courseList.data || [])
      setChapters(chapterList.data || [])
    }
    setLoading(false)
  }, [config.table])

  useEffect(() => { load() }, [load])

  function startNew() {
    setNotice('')
    setEditor({ id: null, values: { ...config.defaults } })
  }

  function startEdit(row) {
    setNotice('')
    setEditor({ id: row.id, values: Object.fromEntries(Object.keys(config.defaults).map((key) => [key, row[key] ?? config.defaults[key]])) })
  }

  function setField(key, value) {
    setEditor((current) => ({ ...current, values: { ...current.values, [key]: value } }))
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const payload = { ...editor.values }
    for (const key of ['display_order', 'duration_minutes']) if (key in payload) payload[key] = Number(payload[key] || 0)
    if ('course_id' in payload && !payload.course_id) payload.course_id = null
    if ('chapter_id' in payload && !payload.chapter_id) payload.chapter_id = null
    if ('subject_id' in payload && !payload.subject_id) {
      setError('Choose a subject for this course.')
      setSaving(false)
      return
    }
    for (const key of ['content', 'learning_objectives']) {
      if (typeof payload[key] === 'string') {
        try { payload[key] = JSON.parse(payload[key]) } catch { setError(`The ${key.replaceAll('_', ' ')} field must contain valid JSON.`); setSaving(false); return }
      }
    }
    if (kind === 'lessons' && (!payload.course_id && payload.chapter_id)) {
      setError('A lesson with a chapter must also belong to a course.')
      setSaving(false)
      return
    }
    if (!editor.id && sessionUserId && kind !== 'chapters') payload.created_by = sessionUserId
    const result = editor.id
      ? await supabase.from(config.table).update(payload).eq('id', editor.id)
      : await supabase.from(config.table).insert(payload)
    if (result.error) setError(result.error.message)
    else {
      setNotice(`${config.label.slice(0, -1)} ${editor.id ? 'updated' : 'created'} successfully.`)
      setEditor(null)
      await load()
    }
    setSaving(false)
  }

  async function remove(row) {
    if (!window.confirm(`Delete “${row.title || row.name}”? This may be blocked if it has dependent content.`)) return
    setError('')
    const { error: deleteError } = await supabase.from(config.table).delete().eq('id', row.id)
    if (deleteError) setError(deleteError.message)
    else { setNotice('Item deleted.'); await load() }
  }

  const [sessionUserId, setSessionUserId] = useState(null)
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setSessionUserId(data.user?.id ?? null)) }, [])

  function renderField([key, label, type]) {
    const value = editor.values[key]
    if (type === 'subject' || type === 'course' || type === 'chapter' || type === 'status' || type === 'difficulty' || type === 'lesson_type') {
      const options = type === 'subject' ? subjects.map((item) => [item.id, item.name])
        : type === 'course' ? courses.map((item) => [item.id, item.title])
          : type === 'chapter' ? chapters.filter((item) => !editor.values.course_id || item.course_id === editor.values.course_id).map((item) => [item.id, item.title])
            : type === 'status' ? Object.entries(LABELS)
              : type === 'difficulty' ? [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['all_levels', 'All levels']]
                : [['text', 'Text'], ['video', 'Video'], ['audio', 'Audio'], ['interactive', 'Interactive'], ['external', 'External']]
      return <label key={key}>{label}<select value={value ?? ''} onChange={(event) => setField(key, event.target.value)}><option value="">Select…</option>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></label>
    }
    if (type === 'textarea' || type === 'json') {
      const shown = type === 'json' ? JSON.stringify(value ?? (key === 'learning_objectives' ? [] : {}), null, 2) : value
      return <label key={key} className="llm-wide">{label}<textarea rows={type === 'json' ? 7 : 3} value={shown} onChange={(event) => setField(key, event.target.value)} /></label>
    }
    return <label key={key}>{label}<input type={type} min={type === 'number' ? 0 : undefined} value={value ?? ''} onChange={(event) => setField(key, event.target.value)} required={!['cover_image_url'].includes(key)} /></label>
  }

  return (
    <div className="llm-wrap">
      <div className="llm-heading"><div><span className="owner-kicker">CURRICULUM MANAGEMENT</span><h2>Learning Library</h2><p>Create and organise subjects, courses, chapters and lessons.</p></div><button className="am-primary" onClick={startNew}>＋ Add {config.label.slice(0, -1)}</button></div>
      <div className="llm-tabs">{Object.entries(TYPES).map(([key, item]) => <button key={key} className={kind === key ? 'active' : ''} onClick={() => { setKind(key); setEditor(null); setError(''); setNotice('') }}>{item.label}</button>)}</div>
      {error && <div className="am-message am-error" role="alert">{error}</div>}
      {notice && <div className="am-message am-success" role="status">{notice}</div>}
      {editor && <form className="llm-editor" onSubmit={save}><div className="llm-editor-head"><h3>{editor.id ? 'Edit' : 'Create'} {config.label.slice(0, -1)}</h3><button type="button" onClick={() => setEditor(null)}>×</button></div><div className="llm-fields">{config.fields.map(renderField)}</div><div className="llm-actions"><button type="button" className="am-secondary" onClick={() => setEditor(null)}>Cancel</button><button className="am-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div></form>}
      <div className="llm-list-head"><div><h3>{config.label}</h3><p>{rows.length} items · ordered by display order</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></div>
      {loading ? <div className="am-empty">Loading {config.label.toLowerCase()}…</div> : rows.length === 0 ? <div className="am-empty">No {config.label.toLowerCase()} yet. Add your first one to begin building the curriculum.</div> : <div className="llm-list">{rows.map((row) => <article className="llm-row" key={row.id}><div className="llm-row-main"><strong>{row.title || row.name}</strong><p>{row.description || row.summary || row.slug || 'No description added.'}</p><div className="llm-meta"><span>{LABELS[row.status] || row.status}</span>{row.display_order != null && <span>Order {row.display_order}</span>}{row.difficulty && <span>{row.difficulty.replace('_', ' ')}</span>}{row.lesson_type && <span>{row.lesson_type}</span>}</div></div><div className="llm-row-actions"><button onClick={() => startEdit(row)}>Edit</button><button className="am-delete" onClick={() => remove(row)}>Delete</button></div></article>)}</div>}
      <p className="am-security-note">All curriculum changes are enforced by Supabase Row Level Security. Draft content remains unpublished until you choose to publish it.</p>
    </div>
  )
}

export default LearningLibraryManager
