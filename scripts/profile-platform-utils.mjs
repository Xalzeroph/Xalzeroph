import crypto from 'node:crypto';

export const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;
export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, finite(value)));
export const isoDate = value => {
  const d = value ? new Date(value) : new Date();
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
};
export const canonical = value => {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
};
export const hash = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex');
export const unique = values => [...new Set((values || []).filter(Boolean))];
export const normalizedEntropy = values => {
  const clean = (values || []).map(finite).filter(v => v > 0);
  if (clean.length <= 1) return 0;
  const total = clean.reduce((a,b)=>a+b,0);
  if (total <= 0) return 0;
  const entropy = -clean.reduce((sum,v)=>{ const p=v/total; return sum + p*Math.log(p); },0);
  return clamp(entropy / Math.log(clean.length));
};
export const gini = values => {
  const clean = (values || []).map(v=>Math.max(0, finite(v))).sort((a,b)=>a-b);
  const n = clean.length, total = clean.reduce((a,b)=>a+b,0);
  if (!n || total <= 0) return 0;
  let weighted = 0;
  for (let i=0;i<n;i++) weighted += (i+1)*clean[i];
  return clamp((2*weighted)/(n*total) - (n+1)/n);
};
export const coefficientOfVariation = values => {
  const clean=(values||[]).map(finite).filter(v=>v>=0);
  if (!clean.length) return 0;
  const mean=clean.reduce((a,b)=>a+b,0)/clean.length;
  if (mean<=0) return 0;
  const variance=clean.reduce((s,v)=>s+(v-mean)**2,0)/clean.length;
  return Math.sqrt(variance)/mean;
};
export const median = values => {
  const clean=(values||[]).map(finite).filter(Number.isFinite).sort((a,b)=>a-b);
  if (!clean.length) return 0;
  const m=Math.floor(clean.length/2);
  return clean.length%2 ? clean[m] : (clean[m-1]+clean[m])/2;
};
export const jaccardScore = (aSize,bSize,intersection) =>
  intersection / Math.max(1, aSize+bSize-intersection);

export const jaccard = (a,b) => {
  const A=a instanceof Set?a:new Set(a||[]), B=b instanceof Set?b:new Set(b||[]);
  const [small,large]=A.size<=B.size?[A,B]:[B,A];
  let intersection=0;
  for(const x of small)if(large.has(x))intersection++;
  return jaccardScore(A.size,B.size,intersection);
};

// The ordered incidence lists enumerate only nonzero intersections. Each
// posting cursor advances exactly once per occurrence. A single sparse row
// holds the counts, so no full pair matrix is materialized.
export function* sharedFeaturePairs(rows) {
  if(!rows.length)return;
  const index=Array.from({length:rows[0].length},()=>new Map());
  for(let i=0;i<rows.length;i++)for(let k=0;k<rows[i].length;k++){
    const dimension=index[k];
    for(const feature of rows[i][k]){
      let posting=dimension.get(feature);
      if(!posting)dimension.set(feature,posting={ids:[],cursor:0});
      posting.ids.push(i);
    }
  }
  for(let i=0;i<rows.length;i++){
    const counts=new Map();
    for(let k=0;k<rows[i].length;k++){
      const dimension=index[k];
      for(const feature of rows[i][k]){
        const posting=dimension.get(feature);
        for(let p=++posting.cursor;p<posting.ids.length;p++){
          const j=posting.ids[p];
          let count=counts.get(j);
          if(!count)counts.set(j,count=new Uint32Array(rows[i].length));
          count[k]++;
        }
      }
    }
    for(const [j,count] of counts)yield {i,j,count};
  }
}
export const words = value => unique(String(value||'').toLowerCase().replace(/[^a-z0-9+.#-]+/g,' ').split(/\s+/).filter(x=>x.length>=3));
export const fnv1a = value => {
  let h=0x811c9dc5;
  for (const ch of Buffer.from(String(value))) { h ^= ch; h=Math.imul(h,0x01000193); }
  return h>>>0;
};
export const daysSince = value => {
  const t=Date.parse(value||'');
  return Number.isFinite(t) ? Math.max(0,(Date.now()-t)/86400000) : 3650;
};
export const niceMilestones = Object.freeze([1,2,5,10,25,50,100,250,500,1000,2500,5000,10000,25000,50000,100000]);
export const nextMilestone = value => niceMilestones.find(x=>x>finite(value)) || Math.ceil(Math.max(1,finite(value))/100000+1)*100000;
export const crossedMilestones = (before, after) => niceMilestones.filter(x=>x>finite(before)&&x<=finite(after));
export const parseHistory = text => String(text||'').split(/\r?\n/).filter(Boolean).map(line=>{ try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
export const readJson = async (fs, file, fallback = {}) => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; } };
export const readText = async (fs, file, fallback = '') => { try { return await fs.readFile(file, 'utf8'); } catch { return fallback; } };
