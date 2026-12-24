import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './CommunityModeration.css'

const TABS = [
  { id: 'submissions', label: 'Submissions' },
  { id: 'comments', label: 'Comments' },
  { id: 'ratings', label: 'Ratings' },
]
const STATUSES = ['pending', 'published', 'rejected', 'unpublished']

function CommunityModeration() {
  const [tab, setTab] = useState('submissions')
  const [rows, setRows] = useState([])
  const [reviewNotes, setReviewNotes] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [review, setReview] = useState(null)
  const [note, setNote] = useState('')
  const [nextStatus, setNextStatus] = useState('published')
  const [reviewAccessType, setReviewAccessType] = useState('free')
  const [reviewPrice, setReviewPrice] = useState('0')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const table = tab === 'submissions' ? 'community_submissions' : tab === 'comments' ? 'community_comments' : 'community_ratings'
    let query = supabase.from(table).select('*').order('created_at', { ascending: false }).limit(150)
    if (tab === 'submissions') query = query.order('created_at', { ascending: false })
    const [records, reviews] = await Promise.all([
      query,
      tab === 'submissions'
        ? supabase.from('content_reviews').select('submission_id,review_note,new_status,created_at').order('created_at', { ascending: false }).limit(300)
        : Promise.resolve({ data: [], error: null }),
    ])
    if (records.error || reviews.error) setError(records.error?.message || reviews.error?.message)
    else {
      setRows(records.data || [])
      const latest = {}
      for (const item of reviews.data || []) {
        if (!latest[item.submission_id]) latest[item.submission_id] = item
      }
      setReviewNotes(latest)
    }
    setLoading(false)
  }, [tab])

  useEffect(() => { load() }, [load])

  async function moderateSubmission() {
    if (!review) return
    setBusyId(review.id)
    setError('')
    const amount = reviewAccessType === 'paid' ? Number(reviewPrice) : 0
    if (reviewAccessType === 'paid' && (!Number.isFinite(amount) || amount <= 0)) {
      setError('Enter a price greater than zero for a paid submission.')
      setBusyId(null)
      return
    }
    const { data: ownerData } = await supabase.auth.getUser()
    const { error: pricingError } = await supabase.from('community_submissions').update({ access_type: reviewAccessType, price: amount }).eq('id', review.id)
    if (pricingError) { setError(pricingError.message); setBusyId(null); return }
    const { error: ruleError } = await supabase.from('access_rules').upsert({ target_type: 'community_submission', target_id: review.id, access_type: reviewAccessType, is_active: nextStatus === 'published', preview_config: {} }, { onConflict: 'target_type,target_id' })
    const { error: productError } = await supabase.from('products').upsert({ title: review.title, description: review.description || '', target_type: 'community_submission', target_id: review.id, price: amount, currency: 'LKR', status: nextStatus === 'published' && reviewAccessType === 'paid' ? 'active' : 'inactive', created_by: ownerData.user?.id }, { onConflict: 'target_type,target_id' })
    if (ruleError || productError) { setError((ruleError || productError).message); setBusyId(null); return }
    const { error: rpcError } = await supabase.rpc('curiosity_lab_moderate_submission', {
      p_submission_id: review.id,
      p_new_status: nextStatus,
      p_review_note: note,
    })
    if (rpcError) setError(rpcError.message)
    else { setNotice(`Submission marked ${nextStatus}.`); setReview(null); setNote(''); await load() }
    setBusyId(null)
  }

  async function setVisibility(row, visible) {
    setBusyId(row.id)
    setError('')
    const fn = tab === 'comments' ? 'curiosity_lab_moderate_comment' : 'curiosity_lab_moderate_rating'
    const idArg = tab === 'comments' ? 'p_comment_id' : 'p_rating_id'
    const { error: rpcError } = await supabase.rpc(fn, { [idArg]: row.id, p_is_visible: visible })
    if (rpcError) setError(rpcError.message)
    else { setNotice(`${tab === 'comments' ? 'Comment' : 'Rating'} ${visible ? 'made visible' : 'hidden'}.`); await load() }
    setBusyId(null)
  }

  async function openSubmissionFile(row) {
    if (!row.file_path) return
    setBusyId(row.id)
    setError('')
    const { data, error: fileError } = await supabase.storage.from('community-submissions').createSignedUrl(row.file_path, 300)
    if (fileError) setError(fileError.message)
    else if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    setBusyId(null)
  }

  const statusClass = (status) => `cm-status cm-${status}`

  return (
    <div className="cm-wrap">
      <div className="cm-heading"><div><span className="owner-kicker">COMMUNITY GOVERNANCE</span><h2>Community Moderation</h2><p>Review submissions and manage public comments and ratings.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></div>
      <div className="cm-tabs">{TABS.map((item) => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => { setTab(item.id); setNotice(''); setError(''); setReview(null) }}>{item.label}</button>)}</div>
      {error && <div className="am-message am-error" role="alert">{error}</div>}
      {notice && <div className="am-message am-success" role="status">{notice}</div>}
      {review && <div className="cm-review-panel"><div><h3>Review submission</h3><p>{review.title}</p></div><label>Decision<select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>{STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label><label>Access<select value={reviewAccessType} onChange={e=>setReviewAccessType(e.target.value)}><option value="free">Free</option><option value="paid">Paid</option></select></label>{reviewAccessType==='paid'&&<label>Price (LKR)<input type="number" min="0.01" step="0.01" value={reviewPrice} onChange={e=>setReviewPrice(e.target.value)} /></label>}<label>Review note<textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note for the contributor…" /></label><div className="cm-review-actions"><button className="am-secondary" onClick={() => setReview(null)}>Cancel</button><button className="am-primary" disabled={busyId === review.id} onClick={moderateSubmission}>{busyId === review.id ? 'Saving…' : 'Save decision'}</button></div></div>}
      <div className="cm-list-heading"><div><h3>{TABS.find((item) => item.id === tab)?.label}</h3><p>Showing the latest 150 records.</p></div><span>{rows.length} RECORDS</span></div>
      {loading ? <div className="am-empty">Loading community records…</div> : rows.length === 0 ? <div className="am-empty">No {tab} to display.</div> : <div className="cm-list">
        {rows.map((row) => tab === 'submissions' ? (
          <article className="cm-card" key={row.id}>
            <div className="cm-card-main"><div className="cm-card-title"><strong>{row.title}</strong><span className={statusClass(row.status)}>{row.status}</span></div><p>{row.description || 'No description supplied.'}</p><div className="cm-meta"><span>By {row.author_name}</span><span>{row.category}</span><span>{row.access_type==='paid'?'Paid · LKR '+Number(row.price||0).toLocaleString():'Free'}</span><span>{new Date(row.created_at).toLocaleString()}</span></div><div className="cm-contact">Uploader: {row.uploader_email}</div>{(reviewNotes[row.id]?.review_note || row.owner_note) && <div className="cm-owner-note">Latest review ({reviewNotes[row.id]?.new_status || 'previous'}{reviewNotes[row.id]?.created_at ? ' · ' + new Date(reviewNotes[row.id].created_at).toLocaleString() : ''}): {reviewNotes[row.id]?.review_note || row.owner_note}</div>}<div className="cm-links">{row.source_url && <a href={row.source_url} target="_blank" rel="noreferrer">Source ↗</a>}{row.external_url && <a href={row.external_url} target="_blank" rel="noreferrer">External resource ↗</a>}{row.file_path && <button className="cm-file-link" disabled={busyId === row.id} onClick={() => openSubmissionFile(row)}>{busyId === row.id ? 'Preparing file…' : 'Open uploaded file ↗'}</button>}</div></div>
            <div className="cm-card-actions"><button className="am-primary" onClick={() => { setReview(row); setNextStatus(row.status === 'published' ? 'unpublished' : 'published'); setNote(reviewNotes[row.id]?.review_note || row.owner_note || ''); setReviewAccessType(row.access_type || 'free'); setReviewPrice(String(row.price || 0)) }}>Review / change status</button></div>
          </article>
        ) : tab === 'comments' ? (
          <article className="cm-card" key={row.id}><div className="cm-card-main"><div className="cm-card-title"><strong>{row.display_name}</strong><span className={row.is_visible ? 'cm-status cm-published' : 'cm-status cm-hidden'}>{row.is_visible ? 'visible' : 'hidden'}</span></div><p className="cm-user-content">{row.comment_text}</p><div className="cm-meta"><span>{row.commenter_email}</span><span>{new Date(row.created_at).toLocaleString()}</span><span>Submission: {row.submission_id}</span></div></div><div className="cm-card-actions"><button className="am-secondary" disabled={busyId === row.id} onClick={() => setVisibility(row, !row.is_visible)}>{row.is_visible ? 'Hide comment' : 'Show comment'}</button></div></article>
        ) : (
          <article className="cm-card" key={row.id}><div className="cm-card-main"><div className="cm-card-title"><strong>{row.rating} / 5 stars</strong><span className={row.is_visible ? 'cm-status cm-published' : 'cm-status cm-hidden'}>{row.is_visible ? 'visible' : 'hidden'}</span></div><div className="cm-meta"><span>{new Date(row.created_at).toLocaleString()}</span><span>Submission: {row.submission_id}</span><span>Voter: {row.voter_token}</span></div></div><div className="cm-card-actions"><button className="am-secondary" disabled={busyId === row.id} onClick={() => setVisibility(row, !row.is_visible)}>{row.is_visible ? 'Hide rating' : 'Show rating'}</button></div></article>
        ))}
      </div>}
      <p className="am-security-note">Moderation actions use owner-verified Supabase RPC functions and are recorded in the audit log. The list is limited to the latest 150 records.</p>
    </div>
  )
}

export default CommunityModeration
