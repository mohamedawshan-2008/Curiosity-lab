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
const BUCKET = 'owner-assets'
const MAX_FILE_SIZE = 50 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a',
  'video/mp4', 'video/webm', 'video/quicktime',
])

function resourceTypeForFile(file) {
  if (file.type === 'application/pdf') return 'pdf'
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('audio/')) return 'audio'
  if (file.type.startsWith('video/')) return 'video'
  return 'other'
}

function safeFileName(name) {
  return name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-120) || 'resource'
}

function StudyMaterialsManager() {
  const [rows, setRows] = useState([])
  const [pricing, setPricing] = useState({ rules: {}, products: {} })
  const [minimumPrice, setMinimumPrice] = useState(null)
  const [targets, setTargets] = useState({ subject: [], course: [], chapter: [], lesson: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const [materials, subjects, courses, chapters, lessons, rules, products, marketplace] = await Promise.all([
      supabase.from('study_materials').select('*').order('display_order').order('created_at', { ascending: false }),
      supabase.from('subjects').select('id,name').order('display_order'),
      supabase.from('courses').select('id,title').order('display_order'),
      supabase.from('chapters').select('id,title').order('display_order'),
      supabase.from('lessons').select('id,title').order('display_order'),
      supabase.from('access_rules').select('target_id,access_type').eq('target_type','study_material'),
      supabase.from('products').select('id,target_id,title,price,status').eq('target_type','study_material'),
      supabase.from('creator_marketplace_settings').select('minimum_material_price_lkr').eq('id',1).maybeSingle(),
    ])
    const failed = [materials, subjects, courses, chapters, lessons, rules, products, marketplace].find((result) => result.error)
    if (failed) setError(failed.error.message)
    else {
      setMinimumPrice(marketplace.data?.minimum_material_price_lkr ?? null)
      setRows(materials.data || [])
      setTargets({ subject: subjects.data || [], course: courses.data || [], chapter: chapters.data || [], lesson: lessons.data || [] })
      setPricing({ rules: Object.fromEntries((rules.data || []).map(x => [x.target_id, x.access_type])), products: Object.fromEntries((products.data || []).map(x => [x.target_id, x])) })
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  function newItem() {
    setNotice('')
    setEditor({ id: null, storage_path: null, selectedFile: null, values: { title: '', description: '', target_type: 'subject', target_id: '', resource_type: 'pdf', external_url: '', display_order: 0, status: 'draft', access_type: 'free', price: '0' } })
  }

  function editItem(row) {
    setNotice('')
    setEditor({ id: row.id, storage_path: row.storage_path, selectedFile: null, values: { title: row.title, description: row.description, target_type: row.target_type, target_id: row.target_id, resource_type: row.resource_type, external_url: row.external_url || '', display_order: row.display_order, status: row.status, access_type: pricing.rules[row.id] || 'free', price: String(pricing.products[row.id]?.price ?? 0) } })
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
    if (v.access_type==='paid' && (minimumPrice==null || Number(v.price)<Number(minimumPrice))) { setError(minimumPrice==null?'Set the minimum material price in Creator Marketplace before publishing paid materials.':'The minimum material price is LKR '+Number(minimumPrice).toLocaleString()+'.'); setSaving(false); return }
    if (!v.external_url.trim() && !editor.storage_path && !editor.selectedFile) { setError('Add a resource URL or upload a file.'); setSaving(false); return }
    if (v.external_url.trim()) {
      try { const url = new URL(v.external_url); if (!['http:', 'https:'].includes(url.protocol)) throw new Error() }
      catch { setError('Enter a valid http or https URL.'); setSaving(false); return }
    }

    let storagePath = editor.storage_path
    if (editor.selectedFile) {
      const file = editor.selectedFile
      if (!ALLOWED_MIME_TYPES.has(file.type)) {
        setError('Unsupported file type. Use PDF, JPG, PNG, WebP, MP3, WAV, OGG, M4A, MP4, WebM or MOV.')
        setSaving(false)
        return
      }
      if (file.size > MAX_FILE_SIZE) {
        setError('The selected file exceeds the 50 MB storage limit.')
        setSaving(false)
        return
      }
      storagePath = `study-materials/${crypto.randomUUID()}/${safeFileName(file.name)}`
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, file, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false,
      })
      if (uploadError) {
        setError(`File upload failed: ${uploadError.message}`)
        setSaving(false)
        return
      }
    }

    const { data: userData } = await supabase.auth.getUser()
    const { access_type, price, ...materialValues } = v
    const payload = { ...materialValues, title: v.title.trim(), description: v.description.trim(), external_url: v.external_url.trim() || null, storage_path: storagePath, display_order: Number(v.display_order || 0) }
    if (!editor.id) payload.created_by = userData.user?.id
    const result = editor.id ? await supabase.from('study_materials').update(payload).eq('id', editor.id).select('id').single() : await supabase.from('study_materials').insert(payload).select('id').single()
    if (result.error) setError(result.error.message)
    else {
      const materialId = result.data.id
      const { error: ruleError } = await supabase.from('access_rules').upsert({ target_type: 'study_material', target_id: materialId, access_type, is_active: v.status === 'published', preview_config: {} }, { onConflict: 'target_type,target_id' })
      const { error: productError } = await supabase.from('products').upsert({ title: v.title.trim(), description: v.description.trim(), target_type: 'study_material', target_id: materialId, price: access_type === 'paid' ? Number(price || 0) : 0, currency: 'LKR', status: v.status === 'published' && access_type === 'paid' ? 'active' : 'inactive', created_by: userData.user?.id }, { onConflict: 'target_type,target_id' })
      if (ruleError || productError) setError((ruleError || productError).message)
      else { setNotice(editor.id ? 'Study material and its access price were updated.' : 'Study material and its access price were created.'); setEditor(null); await load() }
    }
    setSaving(false)
  }

  async function remove(row) {
    if (!window.confirm(`Delete “${row.title}”? This removes its database entry, not its storage object.`)) return
    const { error: deleteError } = await supabase.from('study_materials').delete().eq('id', row.id)
    if (deleteError) setError(deleteError.message)
    else { setNotice('Study material deleted. Its storage object was retained to avoid accidental loss.'); await load() }
  }

  const targetName = (row) => targets[row.target_type]?.find((item) => item.id === row.target_id)?.title || targets[row.target_type]?.find((item) => item.id === row.target_id)?.name || 'Linked content'
  const options = targets[editor?.values.target_type] || []

  return (
    <div className="smm-wrap">
      <div className="smm-heading"><div><span className="owner-kicker">RESOURCE MANAGEMENT</span><h2>Study Materials</h2><p>Organise downloadable resources and external learning links.</p></div><button className="am-primary" onClick={newItem}>＋ Add material</button></div>
      <div className="smm-note">Files are stored in the private owner-assets bucket. Public access is granted only when a linked material is published and the viewer passes the content-access rules. Maximum file size: 50 MB. Minimum paid-material price: {minimumPrice==null?'not configured':'LKR '+Number(minimumPrice).toLocaleString()}.</div>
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
          <label className="smm-wide">Upload a file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.mov,application/pdf,image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,video/mp4,video/webm,video/quicktime" onChange={(e) => { const file = e.target.files?.[0] || null; setEditor((current) => ({ ...current, selectedFile: file, values: { ...current.values, resource_type: file ? resourceTypeForFile(file) : current.values.resource_type } })) }} /><small>{editor.selectedFile ? `Selected: ${editor.selectedFile.name}` : editor.storage_path ? `Current file: ${editor.storage_path}` : 'Optional. Accepted formats up to 50 MB.'}</small></label>
          <label>Description<textarea rows="3" value={editor.values.description} onChange={(e) => change('description', e.target.value)} /></label>
          <label>Access<select value={editor.values.access_type} onChange={(e) => change('access_type', e.target.value)}><option value="free">Free</option><option value="paid">Paid</option></select></label>
          {editor.values.access_type === 'paid' && <label>Price (LKR)<input type="number" min={minimumPrice||0.01} step="0.01" required value={editor.values.price} onChange={(e) => change('price', e.target.value)} /></label>}
          <div className="smm-inline-fields"><label>Display order<input type="number" min="0" value={editor.values.display_order} onChange={(e) => change('display_order', e.target.value)} /></label><label>Status<select value={editor.values.status} onChange={(e) => change('status', e.target.value)}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label></div>
        </div>
        <div className="smm-actions"><button type="button" className="am-secondary" onClick={() => setEditor(null)}>Cancel</button><button className="am-primary" disabled={saving}>{saving ? 'Saving…' : 'Save material'}</button></div>
      </form>}
      <div className="smm-list-heading"><div><h3>Resource library</h3><p>{rows.length} materials</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></div>
      {loading ? <div className="am-empty">Loading materials…</div> : rows.length === 0 ? <div className="am-empty">No study materials yet. Add a resource to start your library.</div> : <div className="smm-list">{rows.map((row) => <article className="smm-row" key={row.id}><div className="smm-row-info"><strong>{row.title}</strong><p>{row.description || 'No description.'}</p><div><span>{row.resource_type.replace('_', ' ')}</span><span>{row.target_type} · {targetName(row)}</span><span>{row.status}</span><span>{pricing.rules[row.id] === 'paid' ? 'Paid · LKR ' + Number(pricing.products[row.id]?.price || 0).toLocaleString() : 'Free'}</span>{row.storage_path && <span>file attached</span>}</div></div><div className="smm-row-actions">{row.external_url && <a href={row.external_url} target="_blank" rel="noreferrer">Open ↗</a>}<button onClick={() => editItem(row)}>Edit</button><button className="am-delete" onClick={() => remove(row)}>Delete</button></div></article>)}</div>}
      <p className="am-security-note">Published materials remain subject to the platform's content-access rules and Supabase Row Level Security.</p>
    </div>
  )
}

export default StudyMaterialsManager
