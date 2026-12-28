import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EmaeNarrativeEngine } from '../src/audio/emaeNarrative.ts';
import { SilentChaptersEngine } from '../src/audio/compositionEngine.ts';
import { DEFAULT_SETTINGS } from '../src/config/presets.ts';
import type { AnalyzedBook, EngineSettings } from '../src/types/domain.ts';
const book=JSON.parse(readFileSync(new URL('../public/library/pride-and-prejudice.json',import.meta.url),'utf8')) as AnalyzedBook;
const settings:EngineSettings={...DEFAULT_SETTINGS,compositionEngine:'emae-v1'};
const calm={...book.windows[0],tension:.05,macroTension:.05,intensity:.1,musicalDensity:.12,valence:.35,macroValence:.35};
const tense={...calm,tension:.95,macroTension:.95,intensity:.9,musicalDensity:.85,valence:-.6,macroValence:-.5};
const a=new EmaeNarrativeEngine('paired',2,true),b=new EmaeNarrativeEngine('paired',2,true);
const controlA=new EmaeNarrativeEngine('paired',2,true),controlB=new EmaeNarrativeEngine('paired',2,true);
let calmDensity=0,tenseDensity=0,calmTarget=0,tenseTarget=0,maxOffsetJump=0,previous=Array(6).fill(0);
for(let i=0;i<64;i++){
  const x=a.next(calm,settings,1),y=b.next(tense,settings,1);
  assert.deepEqual(controlA.next(calm,settings,0),controlB.next(tense,settings,0),'No narrative influence must be text-invariant with matched seeds');
  assert.ok(x.notes.length>0 && y.notes.length>0);
  for(const v of [x,y]){
    assert.ok(v.target.every(Number.isFinite)&&v.actual.every(Number.isFinite));
    assert.ok(v.notes.every(n=>n.midi>=21&&n.midi<=108&&n.beat>=0&&n.beat+n.duration<=8&&n.duration>0&&n.velocity>0&&n.velocity<=1));
    assert.ok(v.offset.every(n=>Math.abs(n)<=.550001));
    for(const midi of new Set(v.notes.map(n=>n.midi))){
      const notes=v.notes.filter(n=>n.midi===midi).sort((a,b)=>a.beat-b.beat);
      for(let j=1;j<notes.length;j++)assert.ok(notes[j-1].beat+notes[j-1].duration<=notes[j].beat+1e-8);
    }
  }
  const offset=i<32?x.offset:y.offset;
  maxOffsetJump=Math.max(maxOffsetJump,...offset.map((n,j)=>Math.abs(n-previous[j])));
  previous=offset;
  calmDensity+=x.actual[0];tenseDensity+=y.actual[0];calmTarget+=x.target[0];tenseTarget+=y.target[0];
}
assert.ok(tenseTarget>calmTarget,'Narrative must alter target density directionally');
assert.ok(tenseDensity>calmDensity,'Realization must respond directionally to narrative density');
const step=new EmaeNarrativeEngine('transition',2,true);let before=step.next(calm,settings,1);
for(let i=0;i<12;i++)before=step.next(calm,settings,1);
const after=step.next(tense,settings,1);
assert.ok(Math.max(...after.offset.map((n,i)=>Math.abs(n-before.offset[i])))<=.2640001,'Narrative offset must slew gradually');
const run=(condition:'A'|'B'|'C')=>SilentChaptersEngine.generateResearchSession(book,settings,condition,'v1-smoke',120);
const p=run('C'),q=run('C'),r=run('A'),sh=run('B');
assert.deepEqual(new Uint8Array(await p.midi.arrayBuffer()),new Uint8Array(await q.midi.arrayBuffer()));
assert.notDeepEqual(new Uint8Array(await p.midi.arrayBuffer()),new Uint8Array(await r.midi.arrayBuffer()));
assert.notDeepEqual(new Uint8Array(await p.midi.arrayBuffer()),new Uint8Array(await sh.midi.arrayBuffer()));
assert.equal(p.metadata.engine,'emae-v1-narrative');assert.equal(p.metadata.durationSeconds,120);
assert.ok(p.metadata.measures.some(m=>m.emae&&m.emae.actual.length===6));
assert.ok(p.metadata.noteCount>100);
console.log(JSON.stringify({test:'EMAE v1',pairedBlocks:64,calmLogDensity:calmDensity/64,tenseLogDensity:tenseDensity/64,calmTarget:calmTarget/64,tenseTarget:tenseTarget/64,sceneStepOffset:Math.max(...after.offset.map((n,i)=>Math.abs(n-before.offset[i]))),midiNotes:p.metadata.noteCount,deterministic:true,conditions:['A','B','C']},null,2));
