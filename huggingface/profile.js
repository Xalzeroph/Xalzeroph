const owner = "Xalzeroph";
const repo = owner + "/" + owner;
const github = "https://github.com/" + repo;
const profile = document.querySelector("#profile");
const langButton = document.querySelector("#language");
const themeButton = document.querySelector("#theme");
const revisions = new Map();
let lang = new URLSearchParams(location.search).get("lang") === "zh" ? "zh" : "en";
let theme = "auto";
try { theme = localStorage.getItem("profile-theme") || "auto"; } catch {}
let generation = 0;
const labels = {
  en:{hub:"Hugging Face resources", intro:"Public models, datasets and Spaces from the Hub.", groups:["Models","Datasets","Spaces"], empty:"No public resources.", failed:"Hub data unavailable.", all:"View on Hugging Face", downloads:"downloads", likes:"likes", auto:"Auto", light:"Light", dark:"Dark"},
  zh:{hub:"Hugging Face 资源",intro:"来自 Hub 的公开模型、数据集与 Spaces。",groups:["模型","数据集","Spaces"],empty:"暂无公开资源。",failed:"Hub 数据暂不可用。",all:"在 Hugging Face 查看",downloads:"下载",likes:"点赞",auto:"自动",light:"浅色",dark:"深色"}
};
const themeQuery = matchMedia("(prefers-color-scheme: dark)");
function applyTheme(){
  if(theme==="auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme=theme;
  themeButton.textContent=labels[lang][theme];
  const dark=theme==="dark"||(theme==="auto"&&themeQuery.matches);
  profile.querySelectorAll("source[data-profile-media]").forEach(s=>{
    const m=s.dataset.profileMedia;
    const active=m.replace(/\s*and\s*\(prefers-color-scheme:\s*dark\)/g,"").replace(/\(prefers-color-scheme:\s*dark\)/g,"all");
    s.media=m.includes("prefers-color-scheme")&&!dark?"not all":active;
  });
}
themeQuery.addEventListener("change",applyTheme);
themeButton.onclick=()=>{theme={auto:"light",light:"dark",dark:"auto"}[theme];try { localStorage.setItem("profile-theme",theme); } catch {}applyTheme()};
function localize(next){
  lang=next;const url=new URL(location.href);url.searchParams.set("lang",lang);history.replaceState(null,"",url);
  render();
}
langButton.onclick=()=>localize(lang==="en"?"zh":"en");
async function fetchText(url){
  const r=await fetch(url);if(!r.ok)throw Error("HTTP "+r.status);return r.text();
}
const sourceRevision = fetchText("./revision.txt").then(s=>s.trim());
async function getSource(language){
  if(!revisions.has(language)) revisions.set(language,Promise.all([fetchText("./profile."+language+".html"),sourceRevision]).then(([html,rev])=>({html,rev,live:true})));
  return revisions.get(language);
}
function renderSource(html,rev){
  const doc=new DOMParser().parseFromString(html,"text/html");
  doc.querySelectorAll("script,iframe,object,embed,form,link,style").forEach(x=>x.remove());
  for(const el of doc.body.querySelectorAll("*")){
    for(const at of [...el.attributes])if(at.name.startsWith("on"))el.removeAttribute(at.name);
    for(const at of ["src","srcset","href"]){
      const val=el.getAttribute(at);if(!val)continue;
      if(/^javascript:/i.test(val)){el.removeAttribute(at);continue}
      if(!val.startsWith("./"))continue;
      const path=val.slice(2);
      if(at==="href"&&(path==="README.md"||path==="README.zh-CN.md")){
        el.href="?lang="+(path==="README.md"?"en":"zh");
        el.addEventListener("click",e=>{e.preventDefault();localize(path==="README.md"?"en":"zh")});
      }else el.setAttribute(at,at==="href"?github+"/blob/"+rev+"/"+path:"./"+path);
    }
    if(el.matches("a[href^='http']")){el.target="_blank";el.rel="noopener noreferrer"}
    if(el.matches("source[media]"))el.dataset.profileMedia=el.media;
  }
  [...doc.images].forEach((img,i)=>{img.loading=i===0?"eager":"lazy";img.decoding="async"});
  profile.replaceChildren(...doc.body.childNodes);
  for(const a of profile.querySelectorAll("a[name]"))if(!a.id)a.id=a.name;
}
function create(tag,txt,cls){
  const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;if(cls)el.className=cls;return el;
}
const kinds=["models","datasets","spaces"];
let hubData;
async function getHub(){
  if(!hubData)hubData=fetch("./hub.json").then(r=>{if(!r.ok)throw Error("HTTP "+r.status);return r.json()}).then(data=>kinds.map(kind=>({status:"fulfilled",value:data[kind]}))).catch(()=>kinds.map(()=>({status:"rejected"})));
  return hubData;
}
async function appendHub(token){
  const l=labels[lang];const section=create("section",undefined,"hub");section.id="hub";
  section.append(create("h3",l.hub),create("p",l.intro,"intro"));
  const grid=create("div",undefined,"hub-grid");section.append(grid);
  const systems=profile.querySelector("#systems");
  const relations=profile.querySelector("#relations");
  if(relations)relations.before(section);else if(systems)systems.after(section);else profile.prepend(section);
  const data=await getHub();if(token!==generation)return;
  data.forEach((result,i)=>{
    const group=create("div",undefined,"hub-group");const list=create("ul");
    const rows=result.status==="fulfilled"?result.value:[];
    group.append(create("h4",l.groups[i]+(result.status==="fulfilled"?" · "+rows.length:"")),list);
    if(result.status!=="fulfilled")list.append(create("li",l.failed));
    else if(!rows.length)list.append(create("li",l.empty));
    for(const item of rows){
      const id=item.id||item.modelId;if(!id)continue;
      const li=create("li"),a=create("a",id.split("/").at(-1));
      const prefix=i===0?"":kinds[i]+"/";
      a.href="https://huggingface.co/"+prefix+id;a.target="_blank";a.rel="noopener";li.append(a);
      const metrics=[];if(typeof item.downloads==="number")metrics.push(item.downloads.toLocaleString()+" "+l.downloads);
      if(typeof item.likes==="number")metrics.push(item.likes.toLocaleString()+" "+l.likes);
      if(metrics.length)li.append(create("small",metrics.join(" · ")));list.append(li);
    }
    grid.append(group);
  });
  const all=create("a",l.all);all.href="https://huggingface.co/"+owner;all.target="_blank";all.rel="noopener";section.append(all);
}
async function render(){
  const token=++generation;document.documentElement.lang=lang==="zh"?"zh-CN":"en";langButton.textContent=lang==="en"?"中文":"English";
  document.querySelector("#hub-nav").textContent=labels[lang].hub;
  profile.setAttribute("aria-busy","true");
  try{
    const data=await getSource(lang);if(token!==generation)return;
    renderSource(data.html,data.rev);applyTheme();
    document.querySelector("#revision").textContent=data.rev.slice(0,8)+(data.live?"":" · snapshot");
    document.querySelector("#source").href=github+"/tree/"+data.rev;
    appendHub(token);
  }catch(e){if(token===generation)profile.replaceChildren(create("p",lang==="zh"?"无法读取主页："+e.message:"Unable to load profile: "+e.message,"status"))}
  finally{if(token===generation)profile.setAttribute("aria-busy","false")}
}
render();
