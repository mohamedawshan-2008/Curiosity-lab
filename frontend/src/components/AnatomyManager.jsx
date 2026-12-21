import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import './AnatomyManager.css'

const PAGE_SIZE = 20
const EMPTY_FORM = {
  number: '', latin_term: '', latin_synonyms: '', uk_english: '', us_english: '',
  english_synonyms: '', other: '', chapter: '', chapter_title: '', section: '',
  section_title: '', category: '', description: '', endnotes: '', source: '',
  source_page: '', content_status: '', image_url: '', image_caption: '', image_alt: '',
  image_source_url: '', image_credit: '', image_license: '',
}

const textFields = [
  ['latin_term', 'Latin term', true], ['latin_synonyms', 'Latin synonyms (comma-separated)'],
  ['uk_english', 'UK English', true], ['us_english', 'US English', true],
  ['english_synonyms', 'English synonyms (comma-separated)'], ['other', 'Other terminology'],
  ['chapter', 'Chapter code', true], ['chapter_title', 'Chapter title', true],
  ['section', 'Section code', true], ['section_title', 'Section title', true],
  ['category', 'Category', true], ['source', 'Source', true], ['source_page', 'Source page'],
  ['content_status', 'Content status'], ['image_url', 'Image URL'], ['image_caption', 'Image caption'],
  ['image_alt', 'Image alt text'], ['image_source_url', 'Image source URL'],
  ['image_credit', 'Image credit'], ['image_license', 'Image licence'],
]

function listToText(value) {
  return Array.isArray(value) ? value.join(', ') : ''
}

function recordToForm(record) {
  if (!record) return { ...EMPTY_FORM }
  return {
    ...EMPTY_FORM,
    ...record,
    number: String(record.number ?? ''),
    source_page: record.source_page == null ? '' : String(record.source_page),
    latin_synonyms: listToText(record.latin_synonyms),
    english_synonyms: listToText(record.english_synonyms),
    endnotes: listToText(record.endnotes),
  }
}

function formToRecord(form) {
  const record = { ...form }
  record.number = Number(record.number)
  record.source_page = record.source_page === '' ? null : Number(record.source_page)
  record.latin_synonyms = record.latin_synonyms.split(',').map((v) => v.trim()).filter(Boolean)
  record.english_synonyms = record.english_synonyms.split(',').map((v) => v.trim()).filter(Boolean)
  record.endnotes = record.endnotes.split('\n').map((v) => v.trim()).filter(Boolean)
  return record
}

function AnatomyManager() {
  const [records, setRecords] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [chapter, setChapter] = useState('')
  const [categories, setCategories] = useState([])
  const [chapters, setChapters] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const firstRecord = total === 0 ? 0 : page * PAGE_SIZE + 1
  const lastRecord = Math.min((page + 1) * PAGE_SIZE, total)

  const loadFilters = useCallback(async () => {
    const rows = []
    for (let offset = 0; offset < 10000; offset += 1000) {
      const { data, error: filterError } = await supabase
        .from('anatomy_terms')
        .select('category, chapter, chapter_title')
        .order('number', { ascending: true })
        .range(offset, offset + 999)
      if (filterError) return
      rows.push(...(data || []))
      if (!data || data.length < 1000) break
    }
    setCategories([...new Set(rows.map((r) => r.category).filter(Boolean))].sort())
    const unique = new Map()
    rows.forEach((r) => { if (r.chapter) unique.set(r.chapter, r.chapter_title || r.chapter) })
    setChapters([...unique.entries()].map(([value, label]) => ({ value, label })))
  }, [])

  const loadRecords = useCallback(async () => {
    setLoading(true)
    setError('')
    let query = supabase.from('anatomy_terms').select('*', { count: 'exact' })
    if (search.trim()) {
      const safe = search.trim().replace(/[(),]/g, ' ').replace(/[%_]/g, ' ').trim()
      if (safe) query = query.or(`latin_term.ilike.%${safe}%,uk_english.ilike.%${safe}%,us_english.ilike.%${safe}%,category.ilike.%${safe}%`)
    }
    if (category) query = query.eq('category', category)
    if (chapter) query = query.eq('chapter', chapter)
    const from = page * PAGE_SIZE
    const { data, count, error: queryError } = await query.order('number', { ascending: true }).range(from, from + PAGE_SIZE - 1)
    if (queryError) setError(queryError.message)
    else { setRecords(data || []); setTotal(count || 0) }
    setLoading(false)
  }, [search, category, chapter, page])

  useEffect(() => { loadFilters() }, [loadFilters])
  useEffect(() => { loadRecords() }, [loadRecords])

  const openNew = async () => {
    const { data, error: maxError } = await supabase.from('anatomy_terms').select('number').order('number', { ascending: false }).limit(1).maybeSingle()
    if (maxError) { setError(maxError.message); return }
    setEditing(null)
    setForm({ ...EMPTY_FORM, number: String((data?.number || 0) + 1) })
    setEditorOpen(true)
  }

  const openEdit = (record) => {
    setEditing(record.number)
    setForm(recordToForm(record))
    setEditorOpen(true)
  }

  const updateField = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  const saveRecord = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const payload = formToRecord(form)
    if (!Number.isInteger(payload.number) || payload.number <= 0 || !Number.isInteger(payload.source_page) || payload.source_page <= 0) {
      setError('Please enter a valid record number and source page.')
      setSaving(false)
      return
    }
    const required = ['latin_term', 'uk_english', 'us_english', 'chapter', 'chapter_title', 'section', 'section_title', 'category', 'source', 'source_page']
    const missing = required.find((key) => !String(payload[key] || '').trim())
    if (missing) {
      setError(`Please complete the required field: ${missing.replaceAll('_', ' ')}.`)
      setSaving(false)
      return
    }
    const result = editing == null
      ? await supabase.from('anatomy_terms').insert(payload)
      : await supabase.from('anatomy_terms').update(payload).eq('number', editing)
    if (result.error) setError(result.error.message)
    else {
      setNotice(editing == null ? 'Anatomy record added successfully.' : 'Anatomy record updated successfully.')
      setEditorOpen(false)
      await loadRecords()
      await loadFilters()
    }
    setSaving(false)
  }

  const deleteRecord = async (record) => {
    const confirmed = window.confirm(`Delete record ${record.number}: ${record.latin_term}? This cannot be undone.`)
    if (!confirmed) return
    setError('')
    setNotice('')
    const { error: deleteError } = await supabase.from('anatomy_terms').delete().eq('number', record.number)
    if (deleteError) setError(deleteError.message)
    else { setNotice(`Record ${record.number} was deleted.`); await loadRecords(); await loadFilters() }
  }

  const visiblePageNumbers = useMemo(() => {
    const start = Math.max(0, Math.min(page - 2, pageCount - 5))
    return Array.from({ length: Math.min(5, pageCount) }, (_, i) => start + i)
  }, [page, pageCount])

  return (
    <div className="am-wrap">
      <div className="am-heading-row">
        <div><span className="am-eyebrow">TERMINOLOGY DATABASE</span><h2>Anatomy Manager</h2><p>Manage the anatomical terminology collection stored in Supabase.</p></div>
        <button className="am-primary" onClick={openNew}>＋ Add new term</button>
      </div>

      <div className="am-summary-grid">
        <div className="am-summary"><span>DATABASE RECORDS</span><strong>{total.toLocaleString()}</strong><small>Matching current filters</small></div>
        <div className="am-summary"><span>SHOWING RECORDS</span><strong>{total ? `${firstRecord.toLocaleString()}–${lastRecord.toLocaleString()}` : '0'}</strong><small>{PAGE_SIZE} records per page</small></div>
        <div className="am-summary"><span>DATABASE</span><strong className="am-connected">Connected</strong><small>Supabase · anatomy_terms</small></div>
      </div>

      <div className="am-toolbar">
        <form className="am-search" onSubmit={(e) => { e.preventDefault(); setPage(0); setSearch(searchInput) }}>
          <span>⌕</span><input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search Latin, English or category…" aria-label="Search anatomy terms" />
          {searchInput && <button type="button" onClick={() => { setSearchInput(''); setSearch(''); setPage(0) }}>×</button>}
          <button type="submit">Search</button>
        </form>
        <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(0) }} aria-label="Filter by category"><option value="">All categories</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <select value={chapter} onChange={(e) => { setChapter(e.target.value); setPage(0) }} aria-label="Filter by chapter"><option value="">All chapters</option>{chapters.map((item) => <option key={item.value} value={item.value}>{item.value} · {item.label}</option>)}</select>
      </div>

      {error && <div className="am-message am-error" role="alert">{error}</div>}
      {notice && <div className="am-message am-success" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}

      {editorOpen && (
        <div className="am-editor-backdrop" role="presentation">
          <form className="am-editor" onSubmit={saveRecord}>
            <div className="am-editor-head"><div><span className="am-eyebrow">{editing == null ? 'NEW DATABASE ENTRY' : `EDITING RECORD ${editing}`}</span><h3>{editing == null ? 'Add anatomy term' : 'Edit anatomy term'}</h3></div><button type="button" className="am-close" onClick={() => setEditorOpen(false)} aria-label="Close editor">×</button></div>
            <div className="am-form-grid">
              <label>Record number *<input type="number" min="1" value={form.number} onChange={(e) => updateField('number', e.target.value)} required disabled={editing != null} /></label>
              {textFields.map(([key, label, required]) => <label key={key} className={['chapter_title','section_title','description','image_url','image_source_url'].includes(key) ? 'am-wide' : ''}>{label}{required ? ' *' : ''}<input type={key === 'source_page' ? 'number' : 'text'} min={key === 'source_page' ? '1' : undefined} value={form[key] ?? ''} onChange={(e) => updateField(key, e.target.value)} required={!!required} /></label>)}
              <label className="am-wide">Description<textarea rows="4" value={form.description} onChange={(e) => updateField('description', e.target.value)} placeholder="Add a carefully reviewed description…" /></label>
              <label className="am-wide">Endnotes (one per line)<textarea rows="3" value={form.endnotes} onChange={(e) => updateField('endnotes', e.target.value)} /></label>
            </div>
            <div className="am-editor-actions"><span>* Required fields</span><button type="button" className="am-secondary" onClick={() => setEditorOpen(false)}>Cancel</button><button className="am-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editing == null ? 'Add record' : 'Save changes'}</button></div>
          </form>
        </div>
      )}

      <div className="am-table-card">
        <div className="am-table-head"><div><h3>Terminology records</h3><p>Browse and maintain your source terminology.</p></div><span>{total.toLocaleString()} RESULTS</span></div>
        {loading ? <div className="am-empty">Loading anatomy records…</div> : records.length === 0 ? <div className="am-empty">No matching records found. Try changing your search or filters.</div> : (
          <div className="am-table-scroll"><table className="am-table"><thead><tr><th>No.</th><th>Latin term</th><th>UK English</th><th>US English</th><th>Category</th><th>Chapter</th><th>Actions</th></tr></thead><tbody>
            {records.map((record) => <tr key={record.number}><td className="am-number">{record.number}</td><td><strong>{record.latin_term}</strong>{record.description && <small className="am-description-preview">{record.description}</small>}</td><td>{record.uk_english}</td><td>{record.us_english}</td><td><span className="am-category">{record.category}</span></td><td>{record.chapter}</td><td><div className="am-row-actions"><button onClick={() => openEdit(record)} aria-label={`Edit ${record.latin_term}`}>Edit</button><button className="am-delete" onClick={() => deleteRecord(record)} aria-label={`Delete ${record.latin_term}`}>Delete</button></div></td></tr>)}
          </tbody></table></div>
        )}
        <div className="am-pagination"><span>{total ? `Showing ${firstRecord.toLocaleString()}–${lastRecord.toLocaleString()} of ${total.toLocaleString()}` : 'No records'}</span><div><button disabled={page === 0 || loading} onClick={() => setPage(0)}>First</button><button disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>‹</button>{visiblePageNumbers.map((n) => <button key={n} className={page === n ? 'current' : ''} onClick={() => setPage(n)}>{n + 1}</button>)}<button disabled={page >= pageCount - 1 || loading} onClick={() => setPage((p) => p + 1)}>›</button><button disabled={page >= pageCount - 1 || loading} onClick={() => setPage(pageCount - 1)}>Last</button></div></div>
      </div>
      <p className="am-security-note">Changes are protected by Supabase Row Level Security. Only the authorised owner session can insert, update or delete records.</p>
    </div>
  )
}

export default AnatomyManager
