import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import './ContributorManager.css'

function ContributorManager() {
  const [rows, setRows] = useState([])
  const [userId, setUserId] = useState('')
  const [canSubmit, setCanSubmit] = useState(true)
  const [canPublish, setCanPublish] = useState(false)
  const [categories, setCategories] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const [permissions, profiles] = await Promise.all([
      supabase.from('contributor_permissions').select('*').order('created_at', { ascending: false }),
      supabase.from('user_profiles').select('id,display_name'),
    ])
    if (permissions.error || profiles.error) setError(permissions.error?.message || profiles.error?.message)
    else {
      const names = Object.fromEntries((profiles.data || []).map(profile => [profile.id, profile.display_name]))
      setRows((permissions.data || []).map(row => ({ ...row, display_name: names[row.user_id] || 'Profile not created' })))
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function grant(event) {
    event.preventDefault()
    const id = userId.trim()
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      setError('Enter a valid Supabase Auth user UUID.')
      return
    }
    setBusy(id); setError(''); setNotice('')
    const { data: auth } = await supabase.auth.getUser()
    const { data: existing, error: readError } = await supabase.from('user_roles').select('role').eq('user_id', id).maybeSingle()
    if (readError) { setError(readError.message); setBusy(''); return }
    if (existing?.role === 'owner') { setError('The owner account cannot be reassigned as a contributor.'); setBusy(''); return }
    const { error: permissionError } = await supabase.from('contributor_permissions').upsert({
      user_id: id,
      can_submit: canSubmit,
      can_publish: canPublish,
      allowed_categories: categories.split(',').map(x => x.trim()).filter(Boolean),
      is_active: true,
      granted_by: auth.user?.id,
    }, { onConflict: 'user_id' })
    if (permissionError) { setError(permissionError.message); setBusy(''); return }
    const { error: roleError } = await supabase.from('user_roles').upsert({
      user_id: id,
      role: canPublish ? 'trusted_contributor' : 'contributor',
      assigned_by: auth.user?.id,
    }, { onConflict: 'user_id' })
    if (roleError) setError(roleError.message)
    else { setNotice('Contributor access granted.'); setUserId(''); setCategories(''); await load() }
    setBusy('')
  }

  async function update(row, patch) {
    setBusy(row.user_id); setError(''); setNotice('')
    const next = { ...row, ...patch }
    const { error: permissionError } = await supabase.from('contributor_permissions').update(patch).eq('user_id', row.user_id)
    if (permissionError) { setError(permissionError.message); setBusy(''); return }
    const { data: auth } = await supabase.auth.getUser()
    const role = !next.is_active ? 'student' : next.can_publish ? 'trusted_contributor' : 'contributor'
    const { error: roleError } = await supabase.from('user_roles').upsert({ user_id: row.user_id, role, assigned_by: auth.user?.id }, { onConflict: 'user_id' })
    if (roleError) setError(roleError.message)
    else { setNotice('Contributor permissions updated.'); await load() }
    setBusy('')
  }

  async function editCategories(row) {
    const input = window.prompt('Enter allowed categories exactly as they appear on the submission form, separated by commas.', (row.allowed_categories || []).join(', '))
    if (input === null) return
    const allowed_categories = input.split(',').map(value => value.trim()).filter(Boolean)
    await update(row, { allowed_categories })
  }

  return <section className="contrib-manager">
    <header className="ot-heading"><div><span className="owner-kicker">COMMUNITY GOVERNANCE</span><h2>Contributor Access</h2><p>Approve who can submit material and who may publish directly.</p></div><button className="am-secondary" onClick={load}>↻ Refresh</button></header>
    <form className="contrib-grant" onSubmit={grant}>
      <h3>Grant contributor access</h3>
      <p>Copy the user's UUID from Supabase Authentication → Users. This creates the permission record and assigns the matching contributor role.</p>
      <label>User UUID<input value={userId} onChange={e => setUserId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" required /></label>
      <label className="contrib-check"><input type="checkbox" checked={canSubmit} onChange={e => setCanSubmit(e.target.checked)} /> Can submit contributions</label>
      <label className="contrib-check"><input type="checkbox" checked={canPublish} onChange={e => setCanPublish(e.target.checked)} /> Trusted contributor — can publish in approved categories</label>
      <label>Allowed categories (comma separated)<input value={categories} onChange={e => setCategories(e.target.value)} placeholder="Biology, Physics, Anatomy" /></label>
      <button className="am-primary" disabled={busy === userId}>{busy === userId ? 'Granting…' : 'Grant access'}</button>
    </form>
    {error && <div className="am-message am-error">{error}</div>}
    {notice && <div className="am-message am-success">{notice}</div>}
    <div className="contrib-list-head"><h3>Current permissions</h3><span>{rows.length} contributors</span></div>
    {loading ? <div className="am-empty">Loading contributor permissions…</div> : rows.length === 0 ? <div className="am-empty">No contributor permissions have been granted.</div> : <div className="contrib-list">{rows.map(row => <article className="contrib-row" key={row.user_id}>
      <div><strong>{row.display_name}</strong><small>{row.user_id}</small><p>Submit: {row.can_submit ? 'Yes' : 'No'} · Publish: {row.can_publish ? 'Yes' : 'No'} · Categories: {(row.allowed_categories || []).join(', ') || 'None'}</p></div>
      <div className="contrib-actions"><button onClick={() => update(row, { is_active: !row.is_active })} disabled={busy === row.user_id}>{row.is_active ? 'Suspend' : 'Activate'}</button><button onClick={() => update(row, { can_submit: !row.can_submit })} disabled={busy === row.user_id}>{row.can_submit ? 'Disable submit' : 'Allow submit'}</button><button onClick={() => update(row, { can_publish: !row.can_publish, allowed_categories: row.allowed_categories || [] })} disabled={busy === row.user_id}>{row.can_publish ? 'Remove publish' : 'Allow publish'}</button><button onClick={() => editCategories(row)} disabled={busy === row.user_id}>Edit categories</button></div>
    </article>)}</div>}
    <p className="am-security-note">Submission access requires both the contributor role and an active permission record. Direct publishing additionally requires trusted-contributor status and an allowed category.</p>
  </section>
}
export default ContributorManager
