
/** Small dependency-free ZIP writer, STORE mode, UTF-8 names. */
export interface ZipEntry { name: string; data: Uint8Array }
const utf8 = new TextEncoder();
export const textBytes = (s:string) => utf8.encode(s);
const table = Uint32Array.from({length:256},(_,i)=>{
  let n=i;for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;
});
function crc32(data:Uint8Array) {
  let n=0xffffffff;for(const b of data)n=(n>>>8)^table[(n^b)&255];return (n^0xffffffff)>>>0;
}
export function makeZip(entries:ZipEntry[]):Blob {
  if(entries.length>65535)throw new Error('Too many ZIP entries');
  const parts:ArrayBuffer[]=[]; const central:ArrayBuffer[]=[]; let offset=0; let size=0;
  for(const e of entries){
    const name=utf8.encode(e.name);const n=e.data.length;const crc=crc32(e.data);
    const h=new ArrayBuffer(30+name.length);const v=new DataView(h);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);
    v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,n,true);v.setUint32(22,n,true);v.setUint16(26,name.length,true);
    new Uint8Array(h,30).set(name);
    const d=new ArrayBuffer(46+name.length);const w=new DataView(d);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);
    w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,n,true);w.setUint32(24,n,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);
    new Uint8Array(d,46).set(name);
    parts.push(h,Uint8Array.from(e.data).buffer);central.push(d);offset+=h.byteLength+n;size+=d.byteLength;
    if(offset+size>=0xffffffff)throw new Error('ZIP exceeds 4 GB');
  }
  const footer=new ArrayBuffer(22);const f=new DataView(footer);
  f.setUint32(0,0x06054b50,true);f.setUint16(8,entries.length,true);f.setUint16(10,entries.length,true);f.setUint32(12,size,true);f.setUint32(16,offset,true);
  return new Blob([...parts,...central,footer],{type:'application/zip'});
}
export function downloadBlob(blob:Blob,name:string) {
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
