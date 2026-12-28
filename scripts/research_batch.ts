
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { SilentChaptersEngine } from '../src/audio/compositionEngine.ts';
import { DEFAULT_SETTINGS } from '../src/config/presets.ts';
import { makeZip,textBytes,type ZipEntry } from '../src/utils/researchZip.ts';
import type { AnalyzedBook, ExperimentCondition } from '../src/types/domain.ts';
// Run from repository root: bun run scripts/research_batch.ts 5 3 C emae-v1
const [minuteArg='5', repArg='3', conditionArg='C', seed='emae-v1']=process.argv.slice(2);
const minutes=Number(minuteArg), reps=Number(repArg);
const conditions=Array.from(new Set(conditionArg.split(','))) as ExperimentCondition[];
if(!Number.isInteger(reps)||reps<1||!Number.isFinite(minutes)||minutes<.5||minutes>30||!seed.trim()||conditions.some(c=>!['A','B','C'].includes(c))) throw new Error('Usage: bun run scripts/research_batch.ts [minutes .5–30] [reps] [A,B,C] [seed]');
const books=readdirSync('public/library').filter(n=>n.endsWith('.json')&&n!=='catalog.json').sort();
const total=books.length*reps*conditions.length;
if(total>100)throw new Error('Maximum 100 sessions per archive');
const entries:ZipEntry[]=[]; const manifest=[['relative_path','work_id','engine','composer','edition','rights','source']];
let done=0;
for(const name of books){
  const book=JSON.parse(readFileSync(resolve('public/library',name),'utf8')) as AnalyzedBook;
  for(let i=0;i<reps;i++) for(const condition of conditions){
    const runSeed=seed+':'+(i+1),workId=book.id+':'+runSeed;
    const result=SilentChaptersEngine.generateResearchSession(book,DEFAULT_SETTINGS,condition,runSeed,minutes*60);
    const stem='session-'+String(++done).padStart(3,'0'),path='generated/'+stem+'.mid';
    entries.push({name:path,data:new Uint8Array(await result.midi.arrayBuffer())});
    entries.push({name:'metadata/'+stem+'.json',data:textBytes(JSON.stringify({...result.metadata,runSeed,workId},null,2))});
    manifest.push([path,workId,DEFAULT_SETTINGS.style+'-'+condition,'Silent Chapters','research-v1','user-generated original procedural composition','Silent Chapters']);
    console.log(done+'/'+total,book.title,condition,runSeed,result.metadata.noteCount+' notes');
  }
}
entries.push({name:'manifest.csv',data:textBytes(manifest.map(row=>row.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\r\n'))});
entries.push({name:'batch.json',data:textBytes(JSON.stringify({minutes,reps,conditions,seed,total,completed:done,settings:DEFAULT_SETTINGS},null,2))});
mkdirSync('research-output',{recursive:true});
writeFileSync('research-output/Silent_Chapters_EMAE_batch.zip',new Uint8Array(await makeZip(entries).arrayBuffer()));
console.log('research-output/Silent_Chapters_EMAE_batch.zip');
