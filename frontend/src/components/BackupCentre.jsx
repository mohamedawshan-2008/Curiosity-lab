import { useState } from 'react'
import { supabase } from '../lib/supabase'
import './OwnerTools.css'

const PRIMARY_KEYS={subjects:'id',courses:'id',chapters:'id',lessons:'id',study_materials:'id',access_rules:'id',products:'id',pricing_plans:'id',plan_products:'id',discounts:'id',anatomy_terms:'number',community_submissions:'id',community_comments:'id',community_ratings:'id',content_reviews:'id',site_feedback:'id',app_content:'content_key',contributor_permissions:'user_id',user_profiles:'id',user_roles:'user_id'}
const GROUPS=[
 {label:'Learning content',tables:['subjects','courses','chapters','lessons','study_materials','access_rules','products','pricing_plans','plan_products','discounts']},
 {label:'Anatomy dictionary',tables:['anatomy_terms']},
 {label:'Community & feedback',tables:['community_submissions','community_comments','community_ratings','content_reviews','site_feedback']},
 {label:'Platform settings',tables:['app_content','contributor_permissions','user_profiles','user_roles']},
]
function BackupCentre(){
 const [selected,setSelected]=useState(['subjects','courses','chapters','lessons','study_materials','access_rules','products','pricing_plans','plan_products','discounts','anatomy_terms','community_submissions','community_comments','community_ratings','content_reviews','site_feedback','app_content','contributor_permissions','user_profiles','user_roles'])
 const [busy,setBusy]=useState(false)
 const [progress,setProgress]=useState('')
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 function toggle(table){setSelected(v=>v.includes(table)?v.filter(x=>x!==table):[...v,table])}
 async function exportBackup(){
  if(!selected.length){setError('Select at least one table to export.');return}
  setBusy(true);setError('');setNotice('')
  const backup={product:'Curiosity Lab',format_version:1,created_at:new Date().toISOString(),tables:{}}
  try{
   for(let i=0;i<selected.length;i++){
    const table=selected[i];setProgress('Exporting '+table+' ('+(i+1)+'/'+selected.length+')…')
    let start=0;const batchSize=1000;const rows=[]
    while(true){
     const {data,error:e}=await supabase.from(table).select('*').order(PRIMARY_KEYS[table],{ascending:true}).range(start,start+batchSize-1)
     if(e)throw new Error(table+': '+e.message)
     rows.push(...(data||[]))
     if(!data||data.length<batchSize)break
     start+=batchSize
    }
    backup.tables[table]=rows
   }
   const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'})
   const url=URL.createObjectURL(blob)
   const a=document.createElement('a');a.href=url;a.download='curiosity-lab-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)
   setNotice('Backup exported successfully. '+selected.length+' tables included.')
  }catch(e){setError(e.message||'Backup export failed.')}
  setProgress('');setBusy(false)
 }
 return <section className="ot-wrap"><header className="ot-heading"><div><span className="owner-kicker">DATA SAFETY</span><h2>Backup Centre</h2><p>Export platform records into a downloadable JSON backup.</p></div></header>
  <div className="ot-backup-warning">This export includes selected database rows and storage paths. It does not download the actual files stored in Supabase Storage. Keep backup files private because some tables contain contributor and visitor information.</div>
  {error&&<div className="am-message am-error">{error}</div>}{notice&&<div className="am-message am-success">{notice}</div>}
  <div className="ot-backup-groups">{GROUPS.map(group=><div className="ot-panel" key={group.label}><div className="ot-panel-title"><h3>{group.label}</h3><button className="ot-select-all" onClick={()=>setSelected(v=>group.tables.every(t=>v.includes(t))?v.filter(t=>!group.tables.includes(t)):[...new Set([...v,...group.tables])])}>{group.tables.every(t=>selected.includes(t))?'Deselect group':'Select group'}</button></div><div className="ot-table-checks">{group.tables.map(table=><label key={table}><input type="checkbox" checked={selected.includes(table)} onChange={()=>toggle(table)}/><span>{table}</span></label>)}</div></div>)}</div>
  <div className="ot-backup-footer"><span>{selected.length} tables selected</span><button className="am-primary" disabled={busy||!selected.length} onClick={exportBackup}>{busy?'Preparing backup…':'↓ Export JSON backup'}</button></div>
  {progress&&<p className="ot-progress">{progress}</p>}
  <p className="am-security-note">Export runs in your signed-in browser session and respects Row Level Security. No service-role key is used. For disaster recovery, also retain a separate copy of Storage files and database-level backups.</p>
 </section>
}
export default BackupCentre
