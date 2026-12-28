
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SilentChaptersEngine } from '../src/audio/compositionEngine.ts';
import { DEFAULT_SETTINGS } from '../src/config/presets.ts';
import { makeZip,textBytes } from '../src/utils/researchZip.ts';
import type { AnalyzedBook } from '../src/types/domain.ts';
const book=JSON.parse(readFileSync(new URL('../public/library/pride-and-prejudice.json',import.meta.url),'utf8')) as AnalyzedBook;
const a=SilentChaptersEngine.generateResearchSession(book,DEFAULT_SETTINGS,'C','test',600);
const b=SilentChaptersEngine.generateResearchSession(book,DEFAULT_SETTINGS,'C','test',600);
const c=SilentChaptersEngine.generateResearchSession(book,DEFAULT_SETTINGS,'A','test',600);
const x=new Uint8Array(await a.midi.arrayBuffer()), y=new Uint8Array(await b.midi.arrayBuffer()), z=new Uint8Array(await c.midi.arrayBuffer());
assert.deepEqual(x,y); assert.notDeepEqual(x,z);
assert.equal(a.metadata.durationSeconds,600);
assert.ok(a.metadata.noteCount>960);
assert.equal(x[9],1); assert.ok(x[11]>=3);
let pos=14; const count=x[10]*256+x[11];
for(let i=0;i<count;i++){
  assert.equal(new TextDecoder().decode(x.slice(pos,pos+4)),'MTrk');
  const len=new DataView(x.buffer,x.byteOffset+pos+4,4).getUint32(0);
  pos+=8+len;
}
assert.equal(pos,x.length);
const zip=makeZip([{name:'generated/test.mid',data:x},{name:'metadata/test.json',data:textBytes(JSON.stringify(a.metadata))}]);
const bytes=new Uint8Array(await zip.arrayBuffer());
assert.equal(new DataView(bytes.buffer).getUint32(0,true),0x04034b50);
assert.equal(new DataView(bytes.buffer).getUint32(bytes.length-22,true),0x06054b50);
assert.throws(()=>SilentChaptersEngine.generateResearchSession(book,DEFAULT_SETTINGS,'C','',60));
console.log('Research regression checks passed:',a.metadata.noteCount,'notes;',count,'tracks; ZIP structure; deterministic seed.');
