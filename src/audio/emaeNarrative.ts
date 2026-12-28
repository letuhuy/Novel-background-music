/** Experimental browser realization of the EMAE v0.7/v0.9 research models.
 * Generic original tonal rules. No reference tunes or external APIs.
 * 8-beat abstract state, realized and scored locally; bounded narrative offsets.
 */
import type { AnalysisWindow, EngineSettings } from '../types/domain.ts';
import { SeededRandom, NOTE_NAMES } from './musicTheory.ts';
import { EMAE_PARAMETERS as P } from './emaeParameters.ts';

export type EmaeNote = { beat: number; duration: number; midi: number; velocity: number; role: 'bass'|'inner'|'melody' };
export type EmaeBlock = { notes: EmaeNote[]; target: number[]; actual: number[]; offset: number[]; chord: string; targetError: number };
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(n)?n:(a+b)/2));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const avg=(a:number[])=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const dot=(a:number[],b:number[])=>a.reduce((s,x,i)=>s+x*b[i],0);
const pc=(p:number)=>(p%12+12)%12;
const range=(lo:number,hi:number)=>Array.from({length:hi-lo+1},(_,i)=>lo+i);
const scale=(minor:boolean)=>minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
const transitions=[[1,3,4,5,0],[4,4,3,5,0],[3,5,1],[0,1,4,5],[0,0,0,5,3],[1,3,4,0],[0,0,5]];
function closest(pool:number[],center:number,previous?:number,leapWeight=0) {
  return pool.reduce((best,p)=>Math.abs(p-center)+leapWeight*Math.max(0,Math.abs(p-(previous??p))-5)<Math.abs(best-center)+leapWeight*Math.max(0,Math.abs(best-(previous??best))-5)?p:best,pool[0]??60);
}
function weightedPick(r:SeededRandom,values:number[],weight:(v:number)=>number) {
  let u=r.next()*values.reduce((s,v)=>s+weight(v),0);
  for(const v of values){u-=weight(v);if(u<=0)return v;}return values[values.length-1];
}
function gaussian(r:SeededRandom) {return Math.sqrt(-2*Math.log(Math.max(r.next(),1e-9)))*Math.cos(2*Math.PI*r.next());}
function chordPcs(tonic:number,minor:boolean,degree:number,extra:boolean) {
  const s=scale(minor); const notes=[0,2,4].map(i=>pc(tonic+s[(degree+i)%7]));
  if(minor&&degree===4)notes[1]=pc(tonic+11);
  if(extra)notes.push(pc(tonic+s[(degree+6)%7]));return notes;
}
/** Same broad descriptors as v0.6, using the exact realized event start/end. */
export function describeEmae(notes:EmaeNote[]):number[] {
  let previous=-1,changes=0,poly=0,span=0;
  for(let i=0;i<32;i++){
    const t=i/4+.125, pitches=[...new Set(notes.filter(n=>n.beat<=t&&n.beat+n.duration>t).map(n=>n.midi))];
    poly+=pitches.length;span+=pitches.length?Math.max(...pitches)-Math.min(...pitches):0;
    const mask=pitches.reduce((m,p)=>m|(1<<pc(p)),0);if(i&&mask!==previous)changes++;previous=mask;
  }
  const d=notes.map(n=>n.duration).sort((a,b)=>a-b),mid=Math.floor(d.length/2);
  const median=d.length?(d.length%2?d[mid]:(d[mid-1]+d[mid])/2):0;
  return [Math.log1p(notes.length/8),Math.log1p(poly/32),Math.log1p(span/32),Math.log1p(median),changes/31,new Set(notes.map(n=>Math.floor(n.beat*4))).size/32];
}
export class EmaeNarrativeEngine {
  private stateRng:SeededRandom;
  private noteRng:SeededRandom;
  private history:number[][]=Array.from({length:4},()=>Array(6).fill(0));
  private smoothed=Array(6).fill(0) as number[];
  private degree=0;
  private previousBass=48;
  private previousMelody=69;
  private motif=[0,1,-1,2];
  private block=0;
  private tonic:number;
  private minor:boolean;
  constructor(seed:string,tonic:number,minor:boolean) {
    this.stateRng=new SeededRandom(seed+':state');this.noteRng=new SeededRandom(seed+':realize');
    this.tonic=pc(tonic);this.minor=minor;
    // Warm up the abstract AR process without playing any notes.
    for(let i=0;i<32;i++)this.advance();
  }
  private advance():number[]{
    const input=this.history.flat(),noise=Array.from({length:6},()=>gaussian(this.stateRng));
    const z=P.coef.map((row,i)=>clamp(dot(row,input)+P.intercept[i]+P.sigma*dot(P.innovationRoot[i],noise),P.lo[i],P.hi[i]));
    this.history=[...this.history.slice(1),z];return z;
  }
  next(w:AnalysisWindow,s:EngineSettings,influence:number):EmaeBlock {
    const inf=clamp(influence,0,1);
    // Meso/macro blend and low-pass smoothing, never encode textual content as pitches.
    const tension=clamp(.6*w.tension+.4*w.macroTension,0,1)-.3;
    const valence=clamp(.5*w.valence+.5*w.macroValence,-1,1);
    const energy=clamp(.6*w.intensity+.4*w.musicalDensity,0,1)-.4;
    const desired=[.8*energy+.5*tension,.4*energy+.2*tension,.3*valence+.5*tension,-.65*energy-.3*tension,.45*tension,.65*energy];
    this.smoothed=this.smoothed.map((v,i)=>mix(v,clamp(desired[i]*inf,-.55,.55),.24));
    const z=this.advance();
    const user=[(s.rhythmicDensity-.52)*.7,(s.polyphonicRichness-.62)*.7,(s.harmonicComplexity-.54)*.3,(s.silenceAmount-.18)*-.3,(s.harmonicComplexity-.54)*.5,(s.rhythmicDensity-.52)*.5];
    // Reading guardrails: moderate density, register and dynamics, no abrupt section resets.
    const t=z.map((x,i)=>clamp(x+this.smoothed[i]+user[i],P.lo[i],P.hi[i])*P.sd[i]+P.mu[i]);
    t[0]=clamp(t[0],Math.log1p(.8),Math.log1p(5.5));t[1]=clamp(t[1],Math.log1p(.8),Math.log1p(5));
    t[2]=clamp(t[2],Math.log1p(9),Math.log1p(36));t[3]=clamp(t[3],Math.log1p(.2),Math.log1p(2.8));t[4]=clamp(t[4],0,1);t[5]=clamp(t[5],.18,.85);
    const r=this.noteRng,g=P.genome;
    if(this.block%4===0)this.motif=Array.from({length:4},()=>r.pick([-2,-1,0,1,2]));
    if(this.block>0&&r.next()<clamp(.45+t[4]*.35+inf*tension*.2+(s.musicalNovelty-.46)*.2,.2,.8))this.degree=r.pick(transitions[this.degree]);
    const chord1=chordPcs(this.tonic,this.minor,this.degree,r.next()<s.harmonicComplexity*.4);
    
    if(r.next()<clamp(t[4]*.65+.1,0,.75))this.degree=r.pick(transitions[this.degree]);
    const chord2=chordPcs(this.tonic,this.minor,this.degree,r.next()<s.harmonicComplexity*.4);
    let best:{notes:EmaeNote[];actual:number[];score:number;bass:number;melody:number}|undefined;
    for(let trial=0;trial<3;trial++){
      const structured=r.next()<g.structured_probability, motif=structured&&r.next()<g.motif_probability;
      const density=Math.expm1(t[0]),poly=Math.expm1(t[1]),span=Math.expm1(t[2])*g.span_multiplier;
      const count=clamp(Math.round(density*8*g.density_multiplier*(trial?r.range(.85,1.15):1)),8,60);
      const occ=clamp(Math.round(t[5]*32*g.occupancy_multiplier+(trial?r.range(-3,3):0)),5,Math.min(32,count));
      const pool=range(1,31),grid=[0];
      while(grid.length<occ&&pool.length){const q=weightedPick(r,pool,v=>v%4===0?3:v%2===0?1.6:.8);grid.push(q);pool.splice(pool.indexOf(q),1);}
      grid.sort((a,b)=>a-b);const counts=grid.map(()=>1);
      for(let j=grid.length;j<count;j++){const choices=range(0,grid.length-1).filter(i=>counts[i]<5);if(!choices.length)break;counts[weightedPick(r,choices,i=>(grid[i]%4===0?3:1)/(1+counts[i]))]++;}
      const duration=clamp((.72*Math.expm1(t[3])+.28*poly/Math.max(density,.3))*g.duration_multiplier*(trial?r.range(.8,1.2):1),.25,3.2);
      const bassCenter=clamp(62-span*.58,39,55),melodyCenter=clamp(62+span*.5,61,81);
      let bass=this.previousBass,melody=this.previousMelody,mi=0;const notes:EmaeNote[]=[];
      for(let i=0;i<grid.length;i++){
        const q=grid[i],beat=q/4,pcs=beat<4?chord1:chord2,k=counts[i],voices:{midi:number;role:EmaeNote['role']}[]=[];
        if(q%8===0||(!structured&&q%4===0)){
          bass=closest(range(36,57).filter(p=>pc(p)===pcs[0]),structured?mix(bass,bassCenter,.4):bassCenter);
          voices.push({midi:bass,role:'bass'});
        }
        if(voices.length<k&&(q%4===0||(motif&&q%8===6))&&r.next()<.5+.5*s.melodicProminence){
          const cp=range(57,85).filter(p=>pcs.includes(pc(p)));let candidate=cp;
          let center=structured?mix(melody,melodyCenter,.3):melodyCenter;
          if(motif){const diatonic=range(57,85).filter(p=>scale(this.minor).includes(pc(p-this.tonic)));center=melody+this.motif[mi%4]*2;if(q%8!==0)candidate=diatonic;}
          melody=structured?closest(candidate,center,melody,1):r.pick(candidate);mi++;
          if(!voices.some(v=>v.midi===melody))voices.push({midi:melody,role:'melody'});
        }
        const inner=range(Math.round(Math.max(43,bassCenter+3)),Math.round(Math.min(81,melodyCenter+2))).filter(p=>pcs.includes(pc(p)));
        while(voices.length<k){const available=inner.filter(p=>!voices.some(v=>v.midi===p));if(!available.length)break;
          const note=structured?closest(available,62+r.range(-5,5)):r.pick(available);voices.push({midi:note,role:'inner'});}
        for(const v of voices){
          const d=clamp(Math.round(duration*(v.role==='bass'?1.4:v.role==='melody'?1.15:.85)*r.range(.85,1.15)*8)/8,.125,8-beat);
          const velocity=clamp(.28+s.intensity*.30+inf*tension*.045+(v.role==='melody'?.06:v.role==='inner'?-.04:0)+(q%8===0?.025:0)+r.range(-.025,.025),.12,.65);
          // Avoid overlap on the same pitch; gently retrigger.
          const prev=[...notes].reverse().find(n=>n.midi===v.midi);if(prev&&prev.beat+prev.duration>beat)prev.duration=beat-prev.beat;
          notes.push({...v,beat,duration:d,velocity});
        }
      }
      const clean=notes.filter(n=>n.duration>0);const actual=describeEmae(clean);
      const mel=clean.filter(n=>n.role==='melody').map(n=>n.midi);const leaps=mel.map((p,i)=>Math.max(0,Math.abs(p-(i?mel[i-1]:this.previousMelody))-7));
      const score=avg(actual.map((a,i)=>((a-t[i])/P.sd[i])**2))+g.leap_penalty*avg(leaps)+(mel.length<2?.08:0);
      if(!best||score<best.score)best={notes:clean,actual,score,bass,melody};
    }
    if(!best)throw new Error('EMAE block generation failed');
    this.previousBass=best.bass;this.previousMelody=best.melody;this.block++;
    return {notes:best.notes,target:t,actual:best.actual,offset:[...this.smoothed],chord:NOTE_NAMES[chord1[0]]+(pc(chord1[1]-chord1[0])===3?'m':''),targetError:avg(best.actual.map((a,i)=>((a-t[i])/P.sd[i])**2))};
  }
}
