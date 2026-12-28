
import React, { useRef, useState } from 'react';
import type { AnalyzedBook, BookCatalogItem, EngineSettings, ExperimentCondition } from '../types/domain.ts';
import { SilentChaptersEngine } from '../audio/compositionEngine.ts';
import { makeZip, textBytes, downloadBlob, type ZipEntry } from '../utils/researchZip.ts';

type Props = { books: BookCatalogItem[]; settings: EngineSettings; loadBook: (id:string)=>Promise<AnalyzedBook> };
const conditionLabels: Record<ExperimentCondition,string> = { A:'A — neutral baseline',B:'B — shuffled literary windows',C:'C — sequential novel' };
const csv = (rows:string[][]) => rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\r\n');
export function ResearchView({books,settings,loadBook}:Props) {
  const [selected,setSelected]=useState<string[]>([]);
  const [conditions,setConditions]=useState<ExperimentCondition[]>(['C']);
  const [minutes,setMinutes]=useState(5);
  const [replicates,setReplicates]=useState(3);
  const [seed,setSeed]=useState('emae-v1');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [completed,setCompleted]=useState(0);
  const [archive,setArchive]=useState<Blob|null>(null);
  const cancel=useRef(false);
  const total=selected.length*conditions.length*replicates;
  async function run() {
    if (!total || total>100 || !seed.trim() || busy) return;
    cancel.current=false;setBusy(true);setArchive(null);setCompleted(0);
    const entries:ZipEntry[]=[];
    const manifest=[['relative_path','work_id','engine','composer','edition','rights','source']];
    const details:unknown[]=[];let done=0;
    try {
      outer: for(const id of selected){
        if(cancel.current)break;
        setStatus('Loading book…');
        const book=await loadBook(id);
        for(let r=0;r<replicates;r++) for(const condition of conditions){
          if(cancel.current)break outer;
          const runSeed=seed.trim()+':'+(r+1);
          const workId=id+':'+runSeed;
          const stem='session-'+String(done+1).padStart(3,'0');
          setStatus(book.title+' · '+condition+' · seed '+(r+1));
          await new Promise<void>(resolve=>setTimeout(resolve,0));
          if(cancel.current)break outer;
          const result=SilentChaptersEngine.generateResearchSession(book,{...settings},condition,runSeed,minutes*60);
          const path='generated/'+stem+'.mid';
          entries.push({name:path,data:new Uint8Array(await result.midi.arrayBuffer())});
          entries.push({name:'metadata/'+stem+'.json',data:textBytes(JSON.stringify({...result.metadata,runSeed,workId},null,2))});
          manifest.push([path,workId,(settings.compositionEngine??'classic')+'-'+settings.style+'-'+condition,'Silent Chapters','research-v1','user-generated original procedural composition','Silent Chapters']);
          details.push({ path,workId,runSeed,condition,noteCount:result.metadata.noteCount });
          done++;setCompleted(done);
        }
      }
      setStatus(cancel.current?'Cancelled; completed sessions remain available.':'Batch complete.');
    } catch(err) {
      setStatus('Stopped: '+(err instanceof Error?err.message:String(err)));
    } finally {
      try {
        if(entries.length){
          entries.push({name:'manifest.csv',data:textBytes(csv(manifest))});
          entries.push({name:'batch.json',data:textBytes(JSON.stringify({requested:total,completed:done,settings,minutes,conditions,details,clock:'offline simulated measure clock; whole novel compressed over requested duration'},null,2))});
          setArchive(makeZip(entries));
        }
      } catch(err){setStatus('Archive failed: '+String(err));}
      setBusy(false);
    }
  }
  return <section className="mx-auto max-w-3xl px-5 py-10">
    <h1 className="font-serif text-4xl">Research export</h1>
    <p className="mt-3 text-sm text-[#5F574F]">Generate reproducible MIDI sessions using the current composition engine, without audio playback. Each session progresses through the entire selected novel in the requested duration.</p>
    <fieldset disabled={busy} className="mt-6 space-y-6">
      <div><div className="flex justify-between"><h2 className="font-medium">Novels</h2><button type="button" className="underline text-sm" onClick={()=>setSelected(selected.length===books.length?[]:books.map(b=>b.id))}>{selected.length===books.length?'Clear':'Select all'}</button></div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">{books.map(b=><label key={b.id} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={selected.includes(b.id)} onChange={e=>setSelected(e.target.checked?[...selected,b.id]:selected.filter(x=>x!==b.id))}/>{b.title}</label>)}</div>
      </div>
      <div><h2 className="font-medium">Literary conditions</h2><div className="mt-2 space-y-2">{(['A','B','C'] as const).map(c=><label className="flex gap-2 text-sm" key={c}><input type="checkbox" checked={conditions.includes(c)} onChange={e=>setConditions(e.target.checked?[...conditions,c]:conditions.filter(x=>x!==c))}/>{conditionLabels[c]}</label>)}</div></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Minutes per session<select className="mt-1 w-full border rounded p-2" value={minutes} onChange={e=>setMinutes(Number(e.target.value))}>{[2,5,10,20,30].map(n=><option key={n}>{n}</option>)}</select></label>
        <label className="text-sm">Seeds per book/condition<input type="number" min={1} max={20} className="mt-1 w-full border rounded p-2" value={replicates} onChange={e=>setReplicates(Math.max(1,Math.min(20,Math.floor(Number(e.target.value)||1))))}/></label>
        <label className="text-sm">Seed prefix<input className="mt-1 w-full border rounded p-2" value={seed} onChange={e=>setSeed(e.target.value)}/></label>
      </div>
      <p className="text-sm">Engine: <strong>{settings.compositionEngine??'classic'}</strong> · style: <strong>{settings.style}</strong> · {settings.listeningMode} · {settings.tempo} BPM. Change musical parameters in the player before starting.</p>
    </fieldset>
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <button type="button" onClick={()=>void run()} disabled={busy||!total||total>100||!seed.trim()} className="rounded bg-[#1E332B] px-4 py-2 text-white disabled:opacity-40">Generate {total} sessions</button>
      {busy&&<button type="button" className="underline" onClick={()=>{cancel.current=true;setStatus('Stopping after current session…');}}>Cancel</button>}
      {archive&&<button type="button" className="rounded border px-4 py-2" onClick={()=>downloadBlob(archive,'Silent_Chapters_EMAE_batch.zip')}>Download research ZIP</button>}
    </div>
    {total>100&&<p className="mt-2 text-sm text-red-700">Limit batches to 100 sessions to protect mobile memory.</p>}
    {(busy||completed>0)&&<progress className="mt-4 w-full" max={Math.max(1,total)} value={completed}/>}
    <p role="status" className="mt-2 text-sm">{status} {completed>0&&completed+'/'+total}</p>
    <p className="mt-6 text-xs text-[#5F574F]">ZIP contains generated MIDI, session metadata and an EMAE-compatible manifest. Keep the tab open while generating. No samples, accounts or network services are needed after loading the books.</p>
  </section>;
}
