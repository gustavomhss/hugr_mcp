// No filesystem extraction. Bounded, in-memory ZIP subset for Amplitude Export API.
import {crc32,gunzipSync,inflateRawSync} from "node:zlib";
import {check} from "./core.mjs";
const max=2*1024*1024, utf8=new TextDecoder("utf-8",{fatal:true});
const invalid=()=>{throw Error("invalid_response");};
export function amplitudeArchive(buffer){
  check(Buffer.isBuffer(buffer)&&buffer.length>=22&&buffer.length<=max,"invalid_response");
  try{
    // Require a single-disk, non-ZIP64 central directory. EOCD comment is
    // supported; no local filename is ever interpreted as a path.
    let end=-1;
    for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--){
      if(buffer.readUInt32LE(i)===0x06054b50&&i+22+buffer.readUInt16LE(i+20)===buffer.length){end=i;break;}
    }
    check(end>=0&&buffer.readUInt16LE(end+4)===0&&buffer.readUInt16LE(end+6)===0);
    const entries=buffer.readUInt16LE(end+10),size=buffer.readUInt32LE(end+12),start=buffer.readUInt32LE(end+16);
    check(entries>0&&entries<=64&&entries===buffer.readUInt16LE(end+8)&&start+size===end);
    let p=start,remaining=max;
    const names=new Set(),ranges=[],decoded=[];
    for(let i=0;i<entries;i++){
      check(p+46<=end&&buffer.readUInt32LE(p)===0x02014b50);
      const flags=buffer.readUInt16LE(p+8),method=buffer.readUInt16LE(p+10),crc=buffer.readUInt32LE(p+16),
        compressed=buffer.readUInt32LE(p+20),uncompressed=buffer.readUInt32LE(p+24),nl=buffer.readUInt16LE(p+28),
        el=buffer.readUInt16LE(p+30),cl=buffer.readUInt16LE(p+32),disk=buffer.readUInt16LE(p+34),off=buffer.readUInt32LE(p+42);
      check((flags&~0x808)===0&&[0,8].includes(method)&&disk===0&&nl>0&&nl<=512&&p+46+nl+el+cl<=end&&
        compressed>0&&uncompressed>0&&uncompressed<=max&&off+30<=start);
      const name=buffer.subarray(p+46,p+46+nl);
      const filename=utf8.decode(name);
      check(!names.has(filename)&&/^[A-Za-z0-9_.\/-]+\.json\.gz$/.test(filename)&&!filename.startsWith("/")&&!filename.split("/").includes(".."));
      names.add(filename);
      check(buffer.readUInt32LE(off)===0x04034b50&&buffer.readUInt16LE(off+6)===flags&&buffer.readUInt16LE(off+8)===method);
      const lnl=buffer.readUInt16LE(off+26),lel=buffer.readUInt16LE(off+28),at=off+30+lnl+lel;
      check(lnl===nl&&at+compressed<=start&&buffer.subarray(off+30,off+30+lnl).equals(name));
      check(ranges.every(([a,b])=>off>=b||at+compressed<=a));ranges.push([off,at+compressed]);
      if(!(flags&8))check(buffer.readUInt32LE(off+14)===crc&&buffer.readUInt32LE(off+18)===compressed&&buffer.readUInt32LE(off+22)===uncompressed);
      const packed=buffer.subarray(at,at+compressed);
      const gz=method===0?packed:inflateRawSync(packed,{maxOutputLength:max});
      check(gz.length===uncompressed&&crc32(gz)===crc);
      const plain=gunzipSync(gz,{maxOutputLength:remaining+1});remaining-=plain.length;
      check(remaining>=0,"response_too_large");
      decoded.push(utf8.decode(plain).replace(/\r?\n$/,""));p+=46+nl+el+cl;
    }
    check(p===end);
    return decoded.join("\n");
  }catch(e){if(e.message==="response_too_large"||e.code==="ERR_BUFFER_TOO_LARGE")throw Error("response_too_large");invalid();}
}
// The reporting export contains only two metadata columns. No general CSV
// parser or arbitrary field mapping; fail closed on unexpected columns.
export function intercomMetadata(raw){
  check(typeof raw==="string"&&new TextEncoder().encode(raw).length<=max);
  const lines=raw.replace(/^\uFEFF/,"").trimEnd().split(/\r?\n/);
  check(lines.length<=1001&&lines.length>0,"response_too_large");
  function fields(line){
    const m=/^(?:"([^"]*)"|([^",]*)),(?:"([^"]*)"|([^",]*))$/.exec(line);
    check(m);return [m[1]??m[2],m[3]??m[4]];
  }
  const [id,state]=fields(lines[0]);
  check(["conversation_id","Conversation ID","standard.conversation_id"].includes(id)&&
    ["conversation_state","Conversation state","Conversation State","standard.conversation_state","State","state","Current state","Current State"].includes(state));
  return lines.slice(1).map(line=>{
    const [id,state]=fields(line);
    check(/^\d{1,20}$/.test(id)&&["open","closed","snoozed","opened"].includes(state.toLowerCase()));
    return {id,state:state.toLowerCase()==="opened"?"open":state.toLowerCase()};
  });
}
