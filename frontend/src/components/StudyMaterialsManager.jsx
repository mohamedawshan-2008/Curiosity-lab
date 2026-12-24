import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './StudyMaterialsManager.css'

const TARGETS = [
  { value: 'subject', label: 'Subject' },
  { value: 'course', label: 'Course' },
  { value: 'chapter', label: 'Chapter' },
  { value: 'lesson', label: 'Lesson' },
]
const TYPES = ['pdf', 'document', 'image', 'video', 'audio', 'external_link', 'other']

function StudyMaterialsManager() {
  const [rows, setRows] = useState([])
  const [targets, setTargets] = useState({ subject: [], course: [], chapter: [], lesson: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const [materials, subjects, courses, chapters, lessons] = await Promise.all([
      supabase.from('study_materials').select('*').order('display_order').order('created_at', { ascending: false }),
      supabase.from('subjects').select('id,name').order('display_order'),
      supabase.from('courses').select('id,title').order('display_order'),
      supabase.from('chapters').select('id,title').order('display_order'),
      supabase.from('lessons').select('id,title').order('display_order'),
    ])
    const failed = [materials, subjects, courses, chapters, lessons].find((result) => result.error)
    if (failed) setError(failed.error.message)
    else {
      setRows(materials.data || [])
      setTargets({ subject: subjects.data || [], course: courses.data || [], chapter: chapters.data || [], lesson: lessons.data || [] })
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  function newItem() {
    setNotice('')
    setEditor({ id: null, storage_path: null, values: { title: '', description: '', target_type: 'subject', target_id: '', resource_type: 'pdf', external_url: '', display_order: 0, status: 'draft' } })
  }

  function editItem(row) {
    setNotice('')
    setEditor({ id: row.id, storage_path: row.storage_path, values: { title: row.title, description: row.description, target_type: row.target_type, target_id: row.target_id, resource_type: row.resource_type, external_url: row.external_url || '', display_order: row.display_order, status: row.status } })
  }

  function change(key, value) {
    setEditor((current) => ({ ...current, values: { ...current.values, [key]: value } }))
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const v = editor.values
    if (!v.target_id) { setError('Choose the subject, course, chapter or lesson this material belongs to.'); setSaving(false); return }
    if (!v.external_url.trim() && !editor.storage_path) { setError('Add an external URL. File uploads can be connected in a later storage step.'); setSaving(false); return }
    if (v.external_url.trim()) {
      try { const url = new URL(v.external_url); if (!['http:', 'https:'].includes(url.protocol)) throw new Error() }
      catch { setError('Enter a valid http or https URL.'); setSaving(false); return }
    }
    const { data: userData } = await supabase.auth.getUser()
    const payload = { ...v, title: v.title.trim(), description: v.description.trim(), external_url: v.external_url.trim() || null, storage_path: editor.storage_path, display_order: Number(v.display_order || 0) }
    if (!editor.id) payload.created_by = userData.user?.id
    const result = editor.id ? await supabase.from('study_materials').update(payload).eq('id', editor.id) : await supabase.from('study_materials').insert(payload)
    if (result.error) setError(result.error.message)
    else { setNotice(editor.id ? 'Study material updated.' : 'Study material created.'); setEditor(null); await load() }
    setSaving(false)
  }

  async function remove(row) {
    if (!window.confirm(`Delete “${row.title}”? This removes its database entry, not an uploaded storage object.`)) return
    const { error: deleteError } = await supabase.from('study_materials').delete().eq('id', row.id)
    if (deleteError) setError(deleteError.message)
    else { setNotice('Study material deleted.'); await load() }
  }

  const targetName = (row) => targets[row.target_type]?.find((item) => item.id === row.target_id)?.title || targets[row.target_type]?.find((item) => item.id === row.target_id)?.name || 'Linked content'
  const options = targets[editor?.values.target_type] || []

  return (
    <div className="smm-wrap">
      <div className="smm-heading"><div><span className="owner-kicker">RESOURCE MANAGEMENT</span><h2>Study Materials</h2><p>Organise downloadable resources and external learning links.</p></div><button className="am-primary" onClick={newItem}>＋ Add material</button></div>
      <div className="smm-note">This manager currently supports external resource links and existing storage paths. Direct file upload will be added after the storage workflow is connected.</div>
      {error && <div className="am-message am-error" role="alert">{error}</div>}
      {notice && <div className="am-message am-success" role="status">{notice}</div>}
      {editor && <form className="smm-editor" onSubmit={save}>
        <div className="smm-editor-head"><h3>{editor.id ? 'Edit material' : 'New study material'}</h3><button type="button" onClick={() => setEditor(null)}>×</button></div>
        <div className="smm-fields">
          <label>Title<input value={editor.values.title} onChange={(e) => change('title', e.target.value)} required /></label>
          <label>Resource type<select value={editor.values.resource_type} onChange={(e) => change('resource_type', e.target.value)}>{TYPES.map((v) => <option key={v} value={v}>{v.replace('_', ' ')}</option>)}</select></label>
          <label>Attach to<select value={editor.values.target_type} onChange={(e) => { change('target_type', e.target.value); change('target_id', '') }}>{TARGETS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select></label>
          <label>Target content<select value={editor.values.target_id} onChange={(e) => change('target_id', e.target.value)} required><option value="">Select content…</option>{options.map((item) => <option key={item.id} value={item.id}>{item.title || item.name}</option>)}</select></label>
          <label className="smm-wide">External URL<input type="url" placeholder="https://…" value={editor.values.external_url} onChange={(e) => change('external_url', e.target.value)} /></label>
          <label>Description<textarea rows="3" value={editor.values.description} onChange={(e) => change('description', e.target.value)} /></label>
          <div className="smm-inline-fields"><label>Display order<input type="number" min="0" value={editor.values.display_order} onChange={(e) => change('display_order', e.target.value)} /></label><label>Status<select value={editor.values.status} onChange={(e) => change('status', e.target.value)}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label></div>
        </div>
        {editor.storage_path && <p className="smm-existing-file">Existing storage object: {editor.storage_path} (preserved)</p>}
        <div className="smm-actions"><button type="button" className="am-secondary" onClick={() => setEditor(null)}>Cancel</button><button className="am-primary" disabled={saving}>{saving ? 'Saving…' : 'Save material'}</button></div>
      </form>}
      <div className="smm-list-heading"><div><h3>Resource library</h3><p>{rows.length} materials</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></div>
      {loading ? <div className="am-empty">Loading materials…</div> : rows.length === 0 ? <div className="am-empty">No study materials yet. Add an external resource to start your library.</div> : <div className="smm-list">{rows.map((row) => <article className="smm-row" key={row.id}><div className="smm-row-info"><strong>{row.title}</strong><p>{row.description || 'No description.'}</p><div><span>{row.resource_type.replace('_', ' ')}</span><span>{row.target_type} · {targetName(row)}</span><span>{row.status}</span></div></div><div className="smm-row-actions">{row.external_url && <a href={row.external_url} target="_blank" rel="noreferrer">Open ↗</a>}<button onClick={() => editItem(row)}>Edit</button><button className="am-delete" onClick={() => remove(row)}>Delete</button></div></article>)}</div>}
      <p className="am-security-note">Published materials remain subject to the platform's content-access rules and Supabase Row Level Security.</p>
    </div>
  )
}

export default StudyMaterialsManager
