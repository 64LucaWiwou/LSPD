import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,signOut,onAuthStateChanged,createUserWithEmailAndPassword,updatePassword,reauthenticateWithCredential,EmailAuthProvider} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getFirestore,initializeFirestore,persistentLocalCache,persistentMultipleTabManager,terminate,clearIndexedDbPersistence,doc,setDoc,deleteDoc,collection,addDoc,onSnapshot,deleteField,getDoc,serverTimestamp,query as fsQuery,where as fsWhere,orderBy as fsOrderBy,limit as fsLimit} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* =====================================================================
   CONFIGURATION — à remplir (voir LISEZMOI.md)
   1. Colle ici la configuration de ton application Web Firebase.
   2. Colle ici l'UID de ton compte propriétaire (Authentication > Users).
   ===================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyD-aSzccnGFSpl_aIyjBL706ah7nf23wb8",
  authDomain: "lspd-556a3.firebaseapp.com",
  projectId: "lspd-556a3",
  storageBucket: "lspd-556a3.firebasestorage.app",
  messagingSenderId: "946202757853",
  appId: "1:946202757853:web:28dac088156f18f4096934"
};
const OWNER_UID = "x2MJPyuSo3Zvy1GBsHmm0EPMT3m2";
const EMAIL_DOMAIN = "skyline.local"; // ne pas changer après avoir créé des comptes
/* ===================================================================== */

/* ---------- outils ---------- */
const $=s=>document.querySelector(s);
const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k==="class")n.className=v;else if(k.startsWith("on"))n.addEventListener(k.slice(2),v);else if(v!==false&&v!=null)n.setAttribute(k,v===true?"":v)}for(const c of kids.flat()){if(c==null)continue;n.append(c.nodeType?c:document.createTextNode(String(c)))}return n};
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const fmtDate=s=>{if(!s)return"";const[y,m,d]=s.split("-");return d&&m&&y?`${d}/${m}/${y}`:s};
const initials=n=>String(n||"?").split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("");
function toast(msg,action){
  const t=$("#toast");t.replaceChildren(el("span",{},msg));
  if(action)t.append(el("button",{type:"button",class:"toast-act",onclick:()=>{clearTimeout(toast.h);t.hidden=true;action.fn()}},action.label));
  t.hidden=false;clearTimeout(toast.h);
  toast.h=setTimeout(()=>t.hidden=true,action?action.ms||5000:Math.min(9000,2600+String(msg).length*45));
}
/* suppression avec « Annuler » : l'élément disparaît tout de suite, mais rien n'est effacé pendant 5 secondes */
const softDel=new Set();
const notDel=x=>!softDel.has(x.id);
function undoable(label,id,run){
  let done=false;softDel.add(id);renderShell();
  const go=async()=>{if(done)return;done=true;try{await run()}catch(e){fail(e)}softDel.delete(id);renderShell()};
  const timer=setTimeout(go,5000);
  toast(label,{label:"Annuler",ms:5000,fn:()=>{if(done)return;done=true;clearTimeout(timer);softDel.delete(id);renderShell();toast("Suppression annulée")}});
  addEventListener("pagehide",()=>{clearTimeout(timer);go()},{once:true});
}
/* état de la connexion et des enregistrements */
let netState={offline:!navigator.onLine,issue:null},savePending=0;
function netBar(){
  let b=$("#net-bar");
  const msg=netState.offline?"📡 Connexion perdue : tu peux continuer, tes modifications partiront dès le retour du réseau."
    :netState.issue==="quota"?"⛔ Firebase a atteint sa limite gratuite du jour : les nouveautés ne s'enregistrent plus jusqu'à environ 9h."
    :netState.issue==="unavailable"?"📡 Firebase ne répond pas : nouvelle tentative automatique…":null;
  if(!msg){if(b)b.remove();return}
  if(!b){b=el("div",{class:"net-bar",id:"net-bar",role:"status"});document.body.prepend(b)}
  b.textContent=msg;
}
addEventListener("offline",()=>{netState.offline=true;netBar()});
addEventListener("online",()=>{netState.offline=false;netState.issue=null;netBar()});
function netErr(e){const c=String(e&&(e.code||e.message)||"");
  if(/resource-exhausted|quota/i.test(c)){netState.issue="quota";netBar()}
  else if(/unavailable/i.test(c)){netState.issue="unavailable";netBar()}}
function saveBadge(state,detail){
  let b=$("#save-badge");
  if(!b){b=el("div",{class:"save-badge",id:"save-badge",role:"status","aria-live":"polite"});document.body.append(b)}
  clearTimeout(saveBadge.h);b.className="save-badge "+state;b.hidden=false;
  b.textContent=state==="busy"?"Enregistrement…":state==="ok"?"Enregistré ✓":"Échec de l'enregistrement ✕"+(detail?" : "+detail:"");
  if(state!=="busy")saveBadge.h=setTimeout(()=>{b.hidden=true},state==="ok"?1800:6000);
}
function tracked(p){
  savePending++;saveBadge("busy");
  return p.then(v=>{savePending--;if(!savePending)saveBadge("ok");if(netState.issue){netState.issue=null;netBar()}return v},
    e=>{savePending--;netErr(e);const c=String(e&&e.code||"");saveBadge("err",/permission/i.test(c)?"accès refusé":/resource-exhausted/i.test(c)?"quota Firebase épuisé":"");throw e});
}
/* Quand une autre personne modifie quelque chose, la page se redessine : on garde ce que l'utilisateur est en train d'écrire.
   Un champ « touché » par l'utilisateur garde sa valeur, sauf juste après un clic ou Entrée (envoi, enregistrement…). */
let lastActAt=0;
document.addEventListener("pointerdown",()=>{lastActAt=Date.now()},true);
document.addEventListener("keydown",ev=>{if(ev.key==="Enter")lastActAt=Date.now()},true);
["input","change"].forEach(t=>document.addEventListener(t,ev=>{const n=ev.target;if(ev.isTrusted&&n&&n.id&&/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName))n.dataset.dirty="1"},true));
const TEXTLIKE=/^(text|search|email|number|tel|url|password|date|time|datetime-local|month|week)$/;
function keepFocus(fn){
  const a=document.activeElement;const id=a&&a.id;const pos=a&&a.selectionStart,end=a&&a.selectionEnd;
  const keep=Date.now()-lastActAt>2500?[...document.querySelectorAll("input[data-dirty],textarea[data-dirty],select[data-dirty]")]
    .filter(n=>n.id&&(n.tagName!=="INPUT"||TEXTLIKE.test(n.type))).map(n=>[n.id,n.value,n]):[];
  fn();
  keep.forEach(([k,v,old])=>{const n=document.getElementById(k);if(!n||n===old||n.dataset.dirty)return;
    if(n.value!==v){n.value=v;if(n.tagName==="SELECT"&&n.value!==v)return}n.dataset.dirty="1"});
  if(!id)return;const n=document.getElementById(id);
  if(n&&n!==document.activeElement){n.focus();try{if(pos!=null)n.setSelectionRange(pos,end!=null?end:pos)}catch(e){}}
}
const normId=s=>String(s||"").trim().toLowerCase();
const validId=s=>/^[a-z0-9._-]{2,32}$/.test(s);
const emailOf=id=>id+"@"+EMAIL_DOMAIN;
// identifiant de connexion d'un compte (modifiable) ; le compte garde son nom interne
const identOf=a=>(a&&(a.ident||a.id))||"";
// adresse posée sur un ancien identifiant : il ne permet plus de se connecter
const LOGIN_GONE="identifiant-change@"+EMAIL_DOMAIN;

/* ---------- Firebase ---------- */
const configured=!String(firebaseConfig.apiKey).startsWith("COLLE")&&!OWNER_UID.startsWith("COLLE");
let fs=null,auth=null,auth2=null,fbApp=null;
let initError="";
window.__lspdStarted=true;
if(configured){
  try{
    const app=initializeApp(firebaseConfig);fbApp=app;
    // cache local (IndexedDB) : les rechargements ne relisent que ce qui a changé (moins de quota) et le site reste lisible hors ligne
    try{fs=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})})}catch(e){console.warn("cache local indisponible",e);fs=getFirestore(app)}auth=getAuth(app);
    // seconde instance : sert à créer les comptes des autres sans déconnecter l'admin
    const app2=initializeApp(firebaseConfig,"creation-comptes");
    auth2=initializeAuth(app2,{persistence:inMemoryPersistence});
  }catch(e){console.error(e);initError="La configuration Firebase est invalide : recopie-la depuis Paramètres du projet > Vos applications. Détail : "+(e&&e.message||e)}
}
/* ---------- BCSO : même site, données séparées (réservé aux administrateurs, activé par les propriétaires) ---------- */
const BCSO=(()=>{try{return localStorage.getItem("lspd-corps")==="bcso"}catch(e){return false}})();
// collections propres au BCSO (préfixe bcso_) ; tout le reste est commun aux deux corps (comptes, civils, PPA, DEFCON, suggestions…)
const CORPS=BCSO?"BCSO":"LSPD";
const BCSO_SEP=["agents","blames","bulletins","criteria","duty","entries","evals","fchat","messages","notifications","ops","requests","sessions-rookie","contracts","emreq","ppaflags","pnotes","fcours"];
const BCSO_CFG=["formations","formation-req","fchat","bulletins","fcollab","dispatch"];
function mp(p){
  if(!BCSO)return p;
  const parts=String(p).split("/"),c=parts[0];
  if(c==="config"&&parts.length>1&&BCSO_CFG.includes(parts[1]))return "bcso_config/"+parts.slice(1).join("/");
  return BCSO_SEP.includes(c)?"bcso_"+p:p;
}
function setCorps(c){try{if(c==="bcso")localStorage.setItem("lspd-corps","bcso");else localStorage.removeItem("lspd-corps")}catch(e){}location.hash="accueil";location.reload()}
if(BCSO){
  document.documentElement.classList.add("bcso");
  document.title="BCSO — Centre de commandement";
  const h=document.querySelector(".hero h1");if(h)h.textContent="BCSO — Centre de commandement";
  const sub=document.querySelector(".hero p");if(sub)sub.textContent="Blaine County Sheriff's Office · Registre, examens et administration";
  const b=document.querySelector(".hero .badge");if(b){b.src="assets/img/bcso.svg";b.alt="Blaine County Sheriff's Office"}
  const tc=document.querySelector('meta[name="theme-color"]');if(tc)tc.content="#2b3524";
  document.querySelectorAll(".na-date").forEach(l=>{if(l.firstChild&&l.firstChild.nodeType===3)l.firstChild.textContent="Entrée au BCSO "});
}
// petite couche qui garde la même façon d'écrire que la version précédente
const db={
  doc:p=>(p=mp(p),{
    get:async()=>{const d=await getDoc(doc(fs,p));return d.exists()?d.data():null},
    set:d=>tracked(setDoc(doc(fs,p),d)),
    update:d=>tracked(setDoc(doc(fs,p),d,{merge:true})),
    delete:()=>tracked(deleteDoc(doc(fs,p))),
  }),
  // seulement les n derniers documents (économise les lectures du quota gratuit)
  latest:(p,field,n)=>(p=mp(p),{
    onSnapshot:(cb,err)=>onSnapshot(fsQuery(collection(fs,p),fsOrderBy(field,"desc"),fsLimit(n)),s=>cb({docs:s.docs.map(d=>({id:d.id,data:()=>d.data()})),metadata:s.metadata}),e=>{netErr(e);if(err)err(e);else console.error(e)}),
  }),
  where:(p,field,val)=>(p=mp(p),{
    onSnapshot:(cb,err)=>onSnapshot(fsQuery(collection(fs,p),fsWhere(field,"==",val)),s=>cb({docs:s.docs.map(d=>({id:d.id,data:()=>d.data()})),metadata:s.metadata}),e=>{netErr(e);if(err)err(e);else console.error(e)}),
  }),
  collection:p=>(p=mp(p),{
    add:d=>tracked(addDoc(collection(fs,p),d)),
    // includeMetadataChanges : sans lui, Firebase ne prévient jamais quand les données en cache sont confirmées par le serveur
    // (fromCache reste vrai et les actions qui attendent des données à jour ne se lancent pas)
    onSnapshot:(cb,err)=>{let fc=null;return onSnapshot(collection(fs,p),{includeMetadataChanges:true},s=>{
      if(fc===s.metadata.fromCache&&!s.docChanges().length)return;fc=s.metadata.fromCache;
      cb({docs:s.docs.map(d=>({id:d.id,data:()=>d.data()})),metadata:s.metadata})},e=>{netErr(e);if(err)err(e);else console.error(e)})},
  }),
};

/* ---------- données ---------- */
const GRADES=[
  {id:"rookie",label:"Rookie",chev:0,next:"Officier I"},
  {id:"officier1",label:"Officier I",chev:1,next:"Officier II"},
  {id:"officier2",label:"Officier II",chev:2,next:"Officier III"},
  {id:"officier3",label:"Officier III",chev:3,next:"Senior Lead Officier"},
  {id:"slo",label:"Senior Lead Officier",chev:3,next:"Sergent"},
  {id:"sergent",label:"Sergent",chev:3,next:"Sergent Chef"},
  {id:"sergentchef",label:"Sergent Chef",chev:3,next:"Lieutenant"},
  {id:"lieutenant",label:"Lieutenant",chev:3,next:"Lieutenant Chef"},
  {id:"lieutenantchef",label:"Lieutenant Chef",chev:3,next:"Capitaine"},
  {id:"capitaine",label:"Capitaine",chev:3,next:"Commandant"},
  {id:"commandant",label:"Commandant",chev:3,next:"Assistant Chief"},
  {id:"assistantchief",label:"Assistant Chief",chev:3,next:"Chief"},
  {id:"chief",label:"Chief",chev:3,next:null},
];
// le BCSO garde ses 11 grades (pas d'Assistant Chief ni de Chief)
if(BCSO)GRADES.splice(11);
if(BCSO){const L=["Deputy Trainee","Deputy I","Deputy II","Deputy III","Senior Deputy","Sergeant","Master Sergeant","Lieutenant","Captain","Undersheriff","Sheriff"];
  GRADES.forEach((g,i)=>{g.label=L[i];g.next=L[i+1]||null})}
const STATUS=[{id:"promu",label:"Montée en grade"},{id:"valide",label:"Validé"},{id:"attente",label:"En attente"},{id:"refuse",label:"Refusé"}];
const PERMS=[
  {id:"admin",label:"Panel administration",desc:"Gérer les comptes et les permissions, les formations et les blâmes"},
  {id:"edit",label:"Modifier les fiches",desc:"Notes, statut, grade et critères de tous les agents"},
  {id:"viewAll",label:"Voir le registre",desc:"Consulter toutes les fiches, sans les modifier"},
  {id:"org",label:"Organigramme",desc:"Modifier l'organigramme : choisir qui supervise qui"},
  {id:"dispatch",label:"Dispatch",desc:"Mettre les agents en service, former les unités et faire « clear »"},
  {id:"formateur",label:"Formateur",desc:"Inscrire n'importe quel agent en formation, cocher les modules, valider ou refuser, choisir le formateur et le rôle, traiter les demandes"},
  {id:"ppa",label:"Test PPA",desc:"Faire passer le test de port d'arme"},
  {id:"armes",label:"Armes des civils",desc:"Enregistrer et retirer les armes (numéros de série) des civils dans l'onglet Civils"},
  {id:"rookie",label:"Entretien Rookie",desc:"Faire passer l'entretien de recrutement"},
  {id:"blame",label:"Blâmes",desc:"Donner et retirer des blâmes. Rôle à part : « Panel administration » ne le donne pas",strict:true},
  {id:"pwview",label:"Voir les mots de passe",desc:"Voir les mots de passe provisoires de chaque compte. Seul le propriétaire peut donner ce rôle",strict:true,ownerOnly:true},
];
// rôles à part : jamais donnés automatiquement par « Panel administration »
const STRICT=new Set(PERMS.filter(p=>p.strict).map(p=>p.id));
const gradeLabel=id=>(GRADES.find(g=>g.id===id)||{label:id}).label;
let authUser=null,isOwner=false,isMainOwner=false;
// propriétaire principal (UID ci-dessus) ou copropriétaire (coché par le propriétaire principal)
const isOwnerAcc=a=>!!a&&(a.uid===OWNER_UID||a.coowner===true);
let agents=[],entries=[],criteria={},accounts=[],pwv={},blames=[];
let accRaw=[],bcsoLinks={},cfgB={},bcsoOn=false;
const accCorps=a=>a.corps==="bcso"?"bcso":"lspd";
const accBoth=a=>!!a&&(a.uid===OWNER_UID||a.owner||a.coowner);
function mapAcc(){const mine=BCSO?"bcso":"lspd",l=accRaw.filter(a=>accBoth(a)||accCorps(a)===mine);
  accounts=BCSO?l.map(a=>({...a,lspdAgentId:a.agentId||null,agentId:bcsoLinks[a.id]||null})):l}
function applyCfgB(){if(BCSO)BCSO_CFG.forEach(k=>{cfg[k]=cfgB[k]||[]})}const pwShow={};
const loaded={acc:false};
let unsubs=[];
let me=null,view="accueil";
const critOf=g=>(criteria[g]&&Array.isArray(criteria[g].items))?criteria[g].items:[];
let filter="all",query="",accQuery="";
const ui={},critUI={},accUI={};
function st(id){return ui[id]||(ui[id]={kind:"defaut",text:"",date:today(),confirmDel:null,confirmAgent:false,confirmPromo:false})}

/* ---------- session et droits ---------- */
function currentAccount(){
  if(!authUser)return null;
  const a=accounts.find(x=>x.uid===authUser.uid);
  if(authUser.uid===OWNER_UID)return a?{...a,owner:true,disabled:false}:{id:"__owner",name:"Propriétaire",owner:true,perms:{}};
  if(a&&a.coowner===true&&!a.disabled)return {...a,owner:true};
  if(!a||a.disabled)return null;
  return a;
}
const perm=p=>!!me&&(me.owner||!!(me.perms&&(me.perms[p]||(me.perms.admin&&!STRICT.has(p)))));
const canSeePw=()=>isOwner||perm("pwview");
const canOrg=()=>perm("edit")||perm("org"); // modifier l'organigramme
// un superviseur peut noter / cocher / changer le statut des agents qu'il supervise
// supervision : l'agent est sous moi dans l'organigramme (directement ou jusqu'à 3 niveaux en dessous)
const supOf=a=>{
  if(!me||!me.agentId||!a||a.id===me.agentId)return false;
  let s=a.supervisor;
  for(let i=0;i<3&&s;i++){if(s===me.agentId)return true;const up=agents.find(x=>x.id===s);s=up&&up.supervisor!==up.id?up.supervisor:null}
  return false;
};
const canEditAgent=a=>perm("edit")||supOf(a);
const agentName=id=>{const a=agents.find(x=>x.id===id);return a?a.name:""};
// montée en grade : réservée aux supérieurs (grade au-dessus du nouveau grade) et au propriétaire
const gIdx=id=>GRADES.findIndex(g=>g.id===id);
function myGradeIdx(){if(!me||!me.agentId)return -1;const a=agents.find(x=>x.id===me.agentId);return a?gIdx(a.grade):-1}
function canPromote(a){
  const i=gIdx(a.grade);if(!me||i<0||i>=GRADES.length-1)return false;
  if(me.owner)return true;
  return a.id!==me.agentId&&myGradeIdx()>i+1;
}
const TABS=[
  {id:"accueil",label:"Accueil",can:()=>!!me},
  {id:"fiche",label:"Ma fiche",can:()=>true},
  {id:"registre",label:"Registre",can:()=>perm("viewAll")||perm("edit")},
  {id:"organigramme",label:"Organigramme",can:()=>!!me},
  {id:"formations",label:"Formations",can:()=>perm("viewAll")||perm("edit")||perm("formateur")||fcMine().length>0},
  {id:"ppa",label:"Test PPA",can:()=>!!me},
  {id:"ppal",label:"PPA armes lourdes",can:()=>!!me},
  {id:"rookie",label:"Entretien Rookie",can:()=>perm("rookie")},
  {id:"civils",label:"Civils",can:()=>!!me},
  {id:"defcon",label:"DEFCON",can:()=>!!me},
  {id:"equipement",label:"Équipement",can:()=>!!me},
  {id:"contrats",label:"Contrats",can:()=>!!me},
  {id:"dispatch",label:"Dispatch",can:()=>!!me},
  {id:"blocnotes",label:"Bloc-notes",can:()=>!!me},
  {id:"blocprive",label:"Mes notes",can:()=>!!me},
  {id:"contact",label:"Contact",can:()=>!!me},
  {id:"suggestions",label:"Suggestions",can:()=>!!me},
  {id:"etatmajor",label:"État-major",can:()=>!!me},
  {id:"admin",label:"Administration",can:()=>perm("admin"),cls:"admin"},
  {id:"profil",label:"Mon profil",can:()=>true,hidden:true},
];
/* menus : les onglets sont regroupés par thème (barre du haut sur ordinateur, barre du bas sur téléphone) */
const GROUPS=[
  {id:"accueil",label:"Accueil",icon:"🏠",tabs:["accueil"]},
  {id:"moi",label:"Moi",icon:"👤",tabs:["fiche","profil"]},
  {id:"effectifs",label:"Effectifs",icon:"👮",tabs:["registre","organigramme"]},
  {id:"formation",label:"Formations & examens",short:"Formations",icon:"🎓",tabs:["formations","ppa","ppal","rookie"]},
  {id:"operations",label:"Opérations",icon:"🚨",tabs:["dispatch","blocnotes","blocprive","defcon","equipement","civils","contrats"]},
  {id:"comm",label:"Communication",short:"Messages",icon:"💬",tabs:["contact","etatmajor","suggestions"]},
  {id:"admin",label:"Administration",short:"Admin",icon:"⚙️",tabs:["admin"],cls:"admin"},
];
const groupOf=v=>GROUPS.find(g=>g.tabs.includes(v))||GROUPS[0];
const lastInGroup={};
function tabBadgeOf(id){
  if(id==="formations"){const n=(canTrain()?requests.filter(x=>x.status==="pending").length:0)+fcUnreadAll();return n?{n,t:"Demandes de formation ou messages de salon"}:null}
  if(id==="suggestions"&&fbAdmin()){const n=feedback.filter(x=>(x.status||"new")==="new").length;return n?{n,t:"Nouvelles suggestions ou bugs"}:null}
  if(id==="etatmajor"){const n=emBadge();return n?{n,t:emStaff()?"Demandes à l'état-major sans réponse":"Nouvelles réponses de l'état-major"}:null}
  if(id==="contact"){const n=msgUnread();return n?{n,t:plural(n,"message")+" non lu"}:null}
  return null;
}
function renderNav(tabs){
  const ok=new Set(tabs.map(t=>t.id)),cur=groupOf(view);
  lastInGroup[cur.id]=view;
  const nav=$("#tabs");nav.replaceChildren();
  GROUPS.forEach(g=>{
    const list=g.tabs.filter(id=>ok.has(id));if(!list.length)return;
    const target=list.includes(lastInGroup[g.id])?lastInGroup[g.id]:list.find(id=>!TABS.find(t=>t.id===id).hidden)||list[0];
    const n=list.reduce((t,id)=>t+((tabBadgeOf(id)||{}).n||0),0);
    nav.append(el("a",{class:"tab grp"+(g.cls?" "+g.cls:""),href:"#"+target,"aria-current":g.id===cur.id?"page":false,title:g.label},
      el("span",{class:"g-ico","aria-hidden":"true"},g.icon),el("span",{class:"g-long"},g.label),el("span",{class:"g-short"},g.short||g.label),
      n?el("span",{class:"tab-badge"},String(n)):null));
  });
  // sous-onglets du menu ouvert (sert aussi de fil d'Ariane)
  let sub=$("#subtabs");
  if(!sub){sub=el("div",{class:"subtabs",id:"subtabs"});nav.parentNode.append(sub)}
  const subs=cur.tabs.filter(id=>ok.has(id));
  sub.hidden=subs.length<2;
  sub.replaceChildren(el("span",{class:"crumb"},cur.icon+" "+cur.label),
    ...(subs.length>1?subs.map(id=>{const t=TABS.find(x=>x.id===id),b=tabBadgeOf(id);
      return el("a",{class:"subtab",href:"#"+id,"aria-current":id===view?"page":false},t.label,b?el("span",{class:"tab-badge",title:b.t},String(b.n)):null)}):
      [el("span",{class:"crumb-cur"},"› "+(TABS.find(x=>x.id===view)||{}).label)]));
}
function hashView(){const h=(location.hash||"").slice(1);return TABS.some(t=>t.id===h)?h:"accueil"}
const reduceMotion=()=>window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
// chaque onglet retrouve sa position quand on y revient
const scrollMem={};let scrollView=null;
addEventListener("scroll",()=>{if(scrollView&&!detail)scrollMem[scrollView]=scrollY},{passive:true});
window.addEventListener("hashchange",()=>{
  const go=()=>{view=hashView();scrollView=null;renderShellNow();window.scrollTo({top:scrollMem[view]||0,behavior:"instant"});scrollView=view};
  // fondu entre les onglets quand le navigateur le permet
  if(document.startViewTransition&&!reduceMotion()&&!detail)document.startViewTransition(go);else go();
});
// les mises à jour Firebase arrivent par rafales : on redessine une seule fois par image
let rsQueued=false,lastView=null;
// hauteur réelle de la barre d'onglets (ordinateur) : les éléments collants se placent juste dessous
function setStick(){const t=document.querySelector(".tabs"),h=innerWidth>760&&t?t.offsetHeight:0;document.documentElement.style.setProperty("--stick",h+"px")}
addEventListener("resize",()=>requestAnimationFrame(setStick));
{const t=document.querySelector(".tabs");if(t&&window.ResizeObserver)new ResizeObserver(()=>setStick()).observe(t)}
function renderShell(){if(rsQueued)return;rsQueued=true;requestAnimationFrame(()=>{rsQueued=false;renderShellNow();setStick()})}
// apparition en cascade du contenu à l'ouverture d'un onglet
function animateView(v){
  if(!v||reduceMotion())return;
  v.querySelectorAll(".view-head,.stat,.grade,.grid>*,.accs>*,.list>.q,.cours>.panel,.fiche-layout>*,.admin-layout>*,.sheet,.notice").forEach((n,i)=>{n.style.setProperty("--i",Math.min(i,16));n.classList.add("rise")});
  v.querySelectorAll(".stat b").forEach(b=>{
    const n=parseInt(b.textContent,10);if(!(n>1)||String(n)!==b.textContent.trim())return;
    let last="0";b.textContent=last;const t0=performance.now();
    const step=t=>{if(b.textContent!==last)return;const p=Math.min(1,(t-t0)/700),e=1-Math.pow(1-p,3);last=String(Math.round(n*e));b.textContent=last;if(p<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  });
  clearTimeout(animateView.t);animateView.t=setTimeout(()=>v.querySelectorAll(".rise").forEach(n=>n.classList.remove("rise")),1600);
}

// tout redessin déclenché par une modification garde la saisie en cours (voir keepFocus)
function renderShellNow(){keepFocus(renderShellCore);renderInstallBanner();renderFlash();try{applyCoursHide()}catch(e){console.error(e)}}
function renderShellCore(){
  isMainOwner=!!authUser&&authUser.uid===OWNER_UID;
  isOwner=isMainOwner||(!!authUser&&accounts.some(a=>a.uid===authUser.uid&&a.coowner===true&&!a.disabled));
  if(corpsRedirect())return;
  me=currentAccount();
  if(authUser&&me){ensureSessListeners();schedulePpaSync();syncFchat();touchLastSeen();inactiveSweep();autoSupOnce()}
  if(authUser&&!isMainOwner&&loaded.acc&&!me){
    $("#l-err").textContent="Ce compte est désactivé ou n'existe plus. Contacte un administrateur.";
    signOut(auth);
  }
  const logged=!!me;
  if(authUser){syncOpsAdm();syncEmListener();syncFlagListener();syncNotifListener();syncPwListener();syncAuditListener();syncMsgListener();syncContractListener();syncEvalListener()}
  if(me&&pendingLoginAudit){pendingLoginAudit=false;audit("Connexion","")}
  $("#v-login").hidden=logged;$("#app").hidden=!logged;$("#who").hidden=!logged;
  if(!logged){lastView=null;$("#force-pw").hidden=true;if(detail)closeAgent();return}
  // plus de changement obligatoire à la première connexion : l'agent garde le mot de passe donné par l'administration
  // (il peut toujours en choisir un autre dans Mon profil)
  const lockPw=false;
  $("#force-pw").hidden=!lockPw;$("#app").hidden=lockPw;
  if(lockPw){$("#who-name").textContent=me.name||me.id;$("#who-id").textContent="@"+identOf(me);if(detail)closeAgent();lastView=null;
    if(!$("#force-pw").dataset.on){$("#force-pw").dataset.on="1";fpwCheck();setTimeout(()=>$("#fpw-new").focus(),50)}return}
  $("#force-pw").dataset.on="";
  renderCorpsBtn();bcsoGuard();
  $("#who-name").textContent=me.name||me.id;
  $("#who-id").textContent=me.owner?"propriétaire":"@"+identOf(me);
  const tabs=TABS.filter(t=>t.can());
  view=hashView();
  if(!tabs.some(t=>t.id===view))view="accueil";
  renderNav(tabs);scrollView=view;
  $("#who-me").setAttribute("aria-current",view==="profil"?"page":"false");$("#who-me").classList.remove("warn");
  TABS.forEach(t=>$("#v-"+t.id).hidden=t.id!==view);
  if(view==="accueil")renderAccueil();
  else if(view==="fiche")renderFiche();
  else if(view==="registre")renderRegistre();
  else if(view==="organigramme")renderOrg();
  else if(view==="admin")renderAdmin();
  else if(view==="formations")renderFormations();
  else if(view==="civils")renderCivils();
  else if(view==="defcon")renderDefcon();
  else if(view==="profil")renderProfil();
  else if(view==="equipement")renderEquip();
  else if(view==="contact")renderContact();
  else if(view==="suggestions")renderFeedback();
  else if(view==="etatmajor")renderEm();
  else if(view==="contrats")renderContracts();
  else if(view==="blocnotes"||view==="blocprive"){const m=view==="blocprive"?"adm":"pub";if(m!==opMode){opMode=m;opQ="";opOpen=null;opEdit=null}renderOps()}
  else if(view==="dispatch")renderDispatch();
  else prefillExaminer(view);
  renderDefconChip();
  if(view!==lastView){lastView=view;animateView($("#v-"+view))}
  renderDetail();
}

/* ---------- connexion ---------- */
$("#login-form").addEventListener("submit",async ev=>{
  ev.preventDefault();
  const err=$("#l-err");err.textContent="";
  const id=normId($("#l-id").value),pw=$("#l-pw").value;
  // on accepte l'identifiant seul (ex. proprio) ou l'adresse e-mail complète utilisée dans Firebase
  let email=id.includes("@")?id:emailOf(id);
  if(!id.includes("@")&&!validId(id)){err.textContent="Identifiant ou mot de passe incorrect.";return}
  $("#l-btn").disabled=true;
  // après une réinitialisation, l'identifiant pointe vers un nouveau compte Firebase
  if(!id.includes("@")){try{const m=await db.doc("logins/"+id).get();if(m&&m.email)email=m.email}catch(e){console.error(e)}}
  if(email===LOGIN_GONE){err.textContent="Identifiant ou mot de passe incorrect.";$("#l-btn").disabled=false;return}
  try{
    idleStore.set(Date.now());lastAct=Date.now();
    pendingLoginAudit=true;
    await signInWithEmailAndPassword(auth,email,pw);
    $("#l-pw").value="";
    if(!location.hash)location.hash="accueil";
  }catch(e){
    console.error(e);pendingLoginAudit=false;
    const c=e&&e.code||"";
    err.textContent=
      c==="auth/too-many-requests"?"Trop d'essais. Attends quelques minutes avant de réessayer.":
      c==="auth/unauthorized-domain"||c==="auth/requests-from-referer-are-blocked"?"Cette adresse n'est pas autorisée : ajoute ton-pseudo.github.io dans Firebase > Authentication > Paramètres > Domaines autorisés.":
      c==="auth/operation-not-allowed"?"La connexion par e-mail/mot de passe n'est pas activée dans Firebase > Authentication > Mode de connexion.":
      c==="auth/invalid-api-key"||c==="auth/api-key-not-valid.-please-pass-a-valid-api-key."?"La clé apiKey du bloc CONFIGURATION est fausse.":
      c==="auth/network-request-failed"?"Pas de connexion à Firebase. Vérifie ta connexion internet.":
      "Identifiant ou mot de passe incorrect. Si tu l'as oublié, demande à un administrateur de le réinitialiser.";
  }finally{$("#l-btn").disabled=false}
});
$("#logout").addEventListener("click",async()=>{wantLogout=true;await pushForget();await signOut(auth);history.replaceState(null,"",location.pathname+location.search);
  // on efface le cache local de cet appareil (fiches, messages…) puis on recharge proprement
  try{await terminate(fs);await clearIndexedDbPersistence(fs)}catch(e){console.warn(e)}
  location.reload()});

/* ---------- formations & blâmes : données ---------- */
const BASE_FORMATIONS=[{id:"marie",label:"Mary"},{id:"henri",label:"Henri"},{id:"bravo",label:"Bravo"}];
// formations créées par les admins (Firestore config/formations), ajoutées aux trois de base
let FORMATIONS=[...BASE_FORMATIONS];
let cfg={formations:[],"exam-ppa":[],"exam-rookie":[],defcon:[],"formation-req":[],equipment:[],fchat:[],bulletins:[],fcollab:[]};
const isBaseF=id=>BASE_FORMATIONS.some(b=>b.id===id);
const isCustomF=id=>!isBaseF(id)&&cfg.formations.some(f=>f.id===id);
// formations de base renommées : leur nouveau nom est rangé dans la même liste que les formations ajoutées
const buildFormations=()=>[...BASE_FORMATIONS.map(b=>{const o=cfg.formations.find(f=>f&&f.id===b.id&&f.label);return o&&!(b.id==="marie"&&normName(o.label)==="marie")?{id:b.id,label:o.label}:b}),
  ...cfg.formations.filter(f=>f&&f.id&&f.label&&!isBaseF(f.id))];
async function renameFormation(id,name){
  if(!canFormation())return;
  name=String(name||"").trim().replace(/\s+/g," ").slice(0,40);
  const old=fLabel(id);
  if(!name){toast("Écris le nouveau nom.");return}
  if(name===old){toast("C'est déjà le nom de cette formation.");return}
  if(FORMATIONS.some(f=>f.id!==id&&normName(f.label)===normName(name))){toast("Une formation s'appelle déjà "+name+".");return}
  const items=cfg.formations.some(f=>f.id===id)?cfg.formations.map(f=>f.id===id?{...f,label:name}:f):[...cfg.formations,{id,label:name}];
  try{await db.doc("config/formations").set({items});toast("« "+old+" » renommée en « "+name+" »");audit("Formation renommée",old+" → "+name)}catch(e){fail(e)}
}
const FSTATUS=[{id:"encours",label:"En formation"},{id:"valide",label:"Validée"},{id:"echec",label:"Échouée"}];
const fLabel=id=>(FORMATIONS.find(f=>f.id===id)||{label:id}).label;
const fsLabel=id=>(FSTATUS.find(s=>s.id===id)||{label:id}).label;
const fKey=f=>"f-"+f;
// formations et blâmes : réservés au propriétaire et aux comptes « Panel administration »
const canFormation=()=>perm("admin");
// formateur : gère les inscriptions et la progression de n'importe quel agent (pas la configuration des formations)
const canTrain=()=>canFormation()||perm("formateur");
const canBlame=()=>perm("blame"); // rôle « Blâmes »
const byDate=(x,y)=>(y.date||"").localeCompare(x.date||"")||(y.createdAt||0)-(x.createdAt||0);
const agentEntries=id=>entries.filter(e=>e.agentId===id).sort(byDate);
const agentBlames=id=>blames.filter(b=>b.agentId===id).sort(byDate);
const plural=(n,w,ws)=>n+" "+(n>1?(ws||w+"s"):w);
// menus déroulants d'agents : regroupés par grade (du plus haut au plus bas), puis ordre alphabétique
function agentOpts(list,selected){
  const out=[];
  [...GRADES].reverse().forEach(g=>{
    const l=list.filter(a=>a.grade===g.id).sort((x,y)=>String(x.name).localeCompare(String(y.name),"fr",{sensitivity:"base"}));
    if(l.length)out.push(el("optgroup",{label:g.label},l.map(a=>{const o=el("option",{value:a.id},a.name+(a.matricule?" ("+a.matricule+")":""));if(a.id===selected)o.selected=true;return o})));
  });
  const other=list.filter(a=>!GRADES.some(g=>g.id===a.grade)).sort((x,y)=>String(x.name).localeCompare(String(y.name),"fr"));
  if(other.length)out.push(el("optgroup",{label:"Autre"},other.map(a=>{const o=el("option",{value:a.id},a.name);if(a.id===selected)o.selected=true;return o})));
  return out;
}
const lab={style:"display:flex;gap:6px;align-items:center;font-size:.8rem;color:var(--muted)"};
let detail=null; // {id, f} : fiche ouverte en détail
let fViewPicked=false,fView=(()=>{try{return localStorage.getItem("lspd-fview")||"marie"}catch(e){return"marie"}})(),fQuery="",fNewName="",fDelArmed=null;

/* ---------- ma fiche ---------- */
function renderFiche(){
  const editable=perm("edit");
  $("#fiche-ro").hidden=editable;
  $("#pw-notice").hidden=true;
  const a=agents.find(x=>x.id===me.agentId);
  $("#fiche-lede").textContent=editable?"Tu as la permission de modifier les fiches, la tienne comprise.":"Ta fiche est consultable ici. Seuls les membres autorisés peuvent la modifier.";
  keepFocus(()=>{
    const box=$("#fiche-box");box.replaceChildren();
    if(!a)box.append(el("div",{class:"panel state"},me.owner?"Ton compte n'est relié à aucune fiche agent. Tu peux en choisir une dans Administration, sur ta carte « Propriétaire ».":"Ton compte n'est relié à aucune fiche agent. Demande à un administrateur de faire le lien."));
    else box.append(el("article",{class:"agent big detail-inline"},agentDetail(a,"me",null)));
    // colonne de droite : agents supervisés et demandes de formation
    const side=$("#fiche-side");side.replaceChildren();
    const mine=me.agentId?agents.filter(supOf).sort((x,y)=>gIdx(y.grade)-gIdx(x.grade)||String(x.name).localeCompare(y.name)):[];
    side.append(el("section",{class:"panel side-sec"},el("h3",{},"Agents que je supervise",mine.length?el("span",{class:"count"},String(mine.length)):null),
      mine.length?el("div",{class:"mini-list"},mine.map(miniAgent)):el("p",{class:"empty-entries",style:"padding:0"},"Tu ne supervises personne pour l'instant.")));
    if(a)side.append(formationRequestPanel(a));
    side.append(el("section",{class:"panel side-sec"},el("h3",{},"Raccourcis"),
      el("div",{class:"mini-links"},
        el("a",{href:"#ppa",onclick:()=>{ppaTab="cours";setTimeout(()=>setPpaTab("cours"),0)}},"Réviser le cours PPA"),
        el("a",{href:"#organigramme"},"Voir l'organigramme"),
        el("a",{href:"#profil"},"Mon profil : mot de passe et accès"))));
  });
}
// petite ligne cliquable pour un agent (colonne de droite)
function miniAgent(x){
  const stO=STATUS.find(o=>o.id===x.status),nB=agentBlames(x.id).length;
  const open=()=>openAgent(x.id,null);
  return el("button",{type:"button",class:"mini-agent",onclick:open,title:"Ouvrir la fiche de "+x.name},
    el("span",{class:"mono-ini","aria-hidden":"true"},initials(x.name)),
    el("span",{class:"mini-txt"},el("b",{},x.name),el("span",{},gradeLabel(x.grade)+(x.matricule?" · "+x.matricule:""))),
    stO&&x.status!=="promu"?el("span",{class:"st-pill "+x.status},stO.label):null,
    nB?el("span",{class:"pill bad"},String(nB)):null);
}
/* ---------- Mon profil ---------- */
function renderProfil(){
  const a=me.agentId?agents.find(x=>x.id===me.agentId):null;
  keepFocus(()=>{
    const c=$("#prof-card");c.replaceChildren();
    c.append(el("div",{class:"prof-top"},el("span",{class:"mono-ini prof-ini","aria-hidden":"true"},initials(me.name||me.id)),
      el("div",{},el("h3",{},me.name||me.id),el("span",{class:"sup-line"},me.owner?"Propriétaire":isOwner?"Copropriétaire · @"+me.id:"Identifiant : @"+me.id))));
    const rows=[];
    if(a){
      rows.push(["Grade",gradeLabel(a.grade)]);
      rows.push(["Matricule",a.matricule||"—"]);
      rows.push(["Entrée au "+CORPS,a.joinedAt?fmtDate(a.joinedAt)+" ("+seniority(a.joinedAt)+")":"non renseignée"]);
      rows.push(["Superviseur",a.supervisor&&agentName(a.supervisor)?agentName(a.supervisor):"aucun"]);
      const fs=a.formations||{};const done=FORMATIONS.filter(f=>fs[f.id]&&fs[f.id].status==="valide").map(f=>f.label);
      rows.push(["Formations validées",done.length?done.join(", "):"aucune"]);
    }
    c.append(el("dl",{class:"prof-dl"},rows.flatMap(([k,v])=>[el("dt",{},k),el("dd",{},v)])));
    c.append(a?el("a",{href:"#fiche",class:"btn-link"},"Voir ma fiche complète"):el("p",{class:"sup-line"},"Ton compte n'est relié à aucune fiche agent."));
  });
  $("#pw-panel").hidden=false;
  if(!$("#layout-panel")){
    $("#pw-panel").after(el("section",{class:"panel",id:"layout-panel"},el("h3",{},"Affichage"),
      el("p",{class:"sup-line",style:"margin:-4px 0 10px"},"Choisis la version du site sur cet appareil. « Automatique » s'adapte à la taille de l'écran."),
      el("div",{class:"layout-opts"},[["mobile","📱 Version téléphone"],["pc","💻 Version ordinateur"],["auto","Automatique"]].map(([k,l])=>el("button",{type:"button",class:"chip","data-layout":k,"aria-pressed":String(layoutPref()===k)},l)))));
  }
  if(!$("#push-panel"))$("#pw-panel").after(el("section",{class:"panel",id:"push-panel"}));
  renderPushPanel();
  if(!$("#snd-opt")){
    const cb=el("input",{type:"checkbox",id:"snd-opt"});cb.checked=sndOn();
    cb.addEventListener("change",()=>{try{localStorage.setItem("lspd-notif-sound",cb.checked?"on":"off")}catch(e){}if(cb.checked)notifSound(true)});
    $("#pw-panel").after(el("section",{class:"panel",id:"snd-panel"},el("h3",{},"Notifications"),
      el("label",{class:"check",for:"snd-opt"},cb,el("span",{},"Jouer un petit son quand je reçois une notification")),
      el("button",{type:"button",class:"small",style:"margin-top:10px",onclick:()=>notifSound(true)},"▶ Écouter le son")));
  }
  const mp=$("#my-perms");mp.replaceChildren();
  const list=me.owner?[{label:"Tous les accès",desc:"Propriétaire du site"}]:PERMS.filter(p=>perm(p.id));
  if(!list.length)mp.append(el("p",{class:"empty-entries",style:"padding:0"},"Consultation de ta fiche uniquement."));
  list.forEach(p=>mp.append(el("div",{class:"perm"},el("div",{},el("b",{},p.label),el("small",{},p.desc)))));
}
// ancienneté lisible : « 1 an et 3 mois », « 12 jours »
function seniority(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d||""))return"";
  const a=new Date(d+"T00:00:00"),n=new Date();
  if(a>n)return"arrive le "+fmtDate(d);
  let m=(n.getFullYear()-a.getFullYear())*12+n.getMonth()-a.getMonth();if(n.getDate()<a.getDate())m--;
  if(m<1){const days=Math.floor((n-a)/86400000);return days?plural(days,"jour"):"aujourd'hui"}
  const y=Math.floor(m/12),mm=m%12;
  return (y?plural(y,"an"):"")+(y&&mm?" et ":"")+(mm?mm+" mois":"");
}
// choix de la version d'affichage (page de connexion et Mon profil)
const layoutPref=()=>{try{return localStorage.getItem("lspd-layout")||"auto"}catch(e){return"auto"}};
function setLayout(v){
  try{localStorage.setItem("lspd-layout",v)}catch(e){}
  const framed=document.documentElement.classList.contains("in-frame");
  if(framed){if(v!=="mobile"){try{window.top.location.href=new URL("./",location.href).href}catch(e){location.href="./"}}else syncLayoutBtns();return}
  location.reload();
}
function syncLayoutBtns(){const p=layoutPref();document.querySelectorAll("[data-layout]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.layout===p)))}
document.addEventListener("click",ev=>{const b=ev.target.closest("[data-layout]");if(b){ev.preventDefault();setLayout(b.dataset.layout)}});
syncLayoutBtns();
// règles du mot de passe : au moins 6 caractères, une majuscule, une minuscule, un chiffre, un caractère spécial
const PW_RULES=[["Au moins 6 caractères",p=>p.length>=6],["Une majuscule",p=>/[A-ZÀ-ÖØ-Þ]/.test(p)],["Une minuscule",p=>/[a-zß-öø-ÿ]/.test(p)],["Un chiffre",p=>/[0-9]/.test(p)],["Un caractère spécial (! ? @ # $ % & * …)",p=>/[^A-Za-z0-9À-ÖØ-öø-ÿ\s]/.test(p)]];
const pwFails=p=>PW_RULES.filter(([,t])=>!t(p)).map(([l])=>l);
function pwRulesList(ul,p,p2){
  ul.replaceChildren(...PW_RULES.map(([l,t])=>el("li",{class:t(p)?"ok":""},l)),
    el("li",{class:p&&p===p2?"ok":""},"Les deux mots de passe sont identiques"));
}
function fpwCheck(){
  const n=$("#fpw-new").value,n2=$("#fpw-new2").value;
  pwRulesList($("#fpw-rules"),n,n2);
  $("#fpw-btn").disabled=!!pwFails(n).length||n!==n2;
}
["#fpw-new","#fpw-new2"].forEach(x=>$(x).addEventListener("input",fpwCheck));
{const up=()=>pwRulesList($("#pw-rules"),$("#pw-new").value,$("#pw-new2").value);["#pw-new","#pw-new2"].forEach(x=>$(x).addEventListener("input",up));up()}
$("#fpw-out").addEventListener("click",()=>{wantLogout=true;signOut(auth)});
$("#fpw-form").addEventListener("submit",async ev=>{
  ev.preventDefault();const err=$("#fpw-err");err.className="form-err";err.textContent="";
  const n=$("#fpw-new").value,n2=$("#fpw-new2").value;
  const f=pwFails(n);if(f.length){err.textContent="Il manque : "+f.join(", ").toLowerCase()+".";return}
  if(n!==n2){err.textContent="Les deux mots de passe ne correspondent pas.";return}
  const old=$("#fpw-old").value;
  if(!$("#fpw-old-wrap").hidden&&!old){err.textContent="Entre le mot de passe provisoire.";return}
  $("#fpw-btn").disabled=true;
  try{
    if(old)await reauthenticateWithCredential(auth.currentUser,EmailAuthProvider.credential(auth.currentUser.email,old));
    await updatePassword(auth.currentUser,n);
  }catch(e){
    $("#fpw-btn").disabled=false;
    if(e&&e.code==="auth/requires-recent-login"){$("#fpw-old-wrap").hidden=false;$("#fpw-old").focus();err.textContent="Par sécurité, entre encore une fois ton mot de passe provisoire.";return}
    if(e&&(e.code==="auth/wrong-password"||e.code==="auth/invalid-credential")){err.textContent="Le mot de passe provisoire est incorrect.";return}
    if(e&&e.code==="auth/password-does-not-meet-requirements"){err.textContent="Ce mot de passe ne respecte pas les règles de sécurité.";return}
    fail(e);return}
  try{await db.doc("accounts/"+me.id).update({mustChange:false})}catch(e){fail(e);return}
  ["#fpw-new","#fpw-new2","#fpw-old"].forEach(x=>$(x).value="");$("#fpw-old-wrap").hidden=true;
  toast("Mot de passe enregistré. Bienvenue !");audit("Mot de passe personnel choisi (première connexion)","@"+me.id);
});
$("#pw-form").addEventListener("submit",async ev=>{
  ev.preventDefault();const err=$("#pw-err");err.className="form-err";err.textContent="";
  const o=$("#pw-old").value,n=$("#pw-new").value,n2=$("#pw-new2").value;
  {const f=pwFails(n);if(f.length){err.textContent="Mot de passe trop faible. Il manque : "+f.join(", ").toLowerCase()+".";return}}
  if(n!==n2){err.textContent="Les deux nouveaux mots de passe ne correspondent pas.";return}
  try{await reauthenticateWithCredential(auth.currentUser,EmailAuthProvider.credential(auth.currentUser.email,o))}
  catch(e){err.textContent="Le mot de passe actuel est incorrect.";return}
  try{
    await updatePassword(auth.currentUser,n);
    await db.doc("accounts/"+me.id).update({mustChange:false});
    ["#pw-old","#pw-new","#pw-new2"].forEach(s=>$(s).value="");
    err.className="form-err form-ok";err.textContent="Mot de passe changé.";audit("Mot de passe changé par l'agent","@"+me.id);
  }catch(e){fail(e)}
});

/* ---------- registre ---------- */
GRADES.forEach(g=>$("#na-grade").append(el("option",{value:g.id},g.label)));
GRADES.forEach(g=>$("#na-grade2").append(el("option",{value:g.id},g.label)));
function chev(n){const s=el("span",{class:"chev","aria-hidden":"true"});for(let i=0;i<Math.max(n,0);i++)s.append(el("i"));return s}
// tri alphabétique par nom de famille (dernier mot du nom), puis par prénom
const lastName=n=>{const w=String(n||"").trim().split(/\s+/);return w.length>1?w[w.length-1]:w[0]||""};
const byLastName=(a,b)=>lastName(a.name).localeCompare(lastName(b.name),"fr",{sensitivity:"base"})||String(a.name).localeCompare(String(b.name),"fr",{sensitivity:"base"});
function renderRegistre(){
  const canWrite=perm("edit");
  $("#reg-ro").hidden=canWrite;$("#newagent").hidden=!canWrite;
  $("#s-agents").textContent=agents.length;
  $("#s-rem").textContent=entries.length;
  $("#s-blame").textContent=blames.length;
  $("#s-wait").textContent=agents.filter(a=>a.status==="attente").length;
  keepFocus(()=>{
    const board=$("#board");board.replaceChildren();
    if(!agents.length){board.append(el("div",{class:"state"},canWrite?"Aucun agent dans le registre. Ajoute le premier avec le formulaire ci-dessous.":"Aucun agent dans le registre pour l'instant."));return}
    const q=query.trim().toLowerCase();
    for(const g of [...GRADES].reverse()){
      const list=agents.filter(a=>a.grade===g.id&&(!q||String(a.name).toLowerCase().includes(q)||String(a.matricule||"").toLowerCase().includes(q))).sort(byLastName);
      if(!list.length&&q)continue;
      const sec=el("section",{class:"grade"+(list.length>=4?" g-full":list.length>=2?" g-wide":"")+(list.length?"":" g-empty")},
        el("div",{class:"grade-head"},el("h2",{},chev(g.chev),g.label),el("span",{class:"count"},plural(list.length,"agent"))),
        g.next?critPanel({key:g.id,title:"À acquérir pour passer "+g.next,label:g.label},canWrite):null);
      const grid=el("div",{class:"grid"});
      if(!list.length)grid.append(el("div",{class:"empty-entries"},"Aucun agent à ce grade."));
      list.forEach(a=>grid.append(preview(a)));
      sec.append(grid);board.append(sec);
    }
  });
}
// liste de critères (grade ou module de formation)
function critPanel(c,canWrite){
  const items=critOf(c.key);const cu=critUI[c.key]||(critUI[c.key]={open:false,text:"",confirm:null});
  const d=el("details",{class:"crit"});if(cu.open)d.open=true;
  d.addEventListener("toggle",()=>{cu.open=d.open});
  d.append(el("summary",{},c.title,el("span",{class:"n"},plural(items.length,c.unit||"critère"))));
  const body=el("div",{class:"crit-body"});
  if(!items.length)body.append(el("p",{class:"empty-entries",style:"padding:0 0 8px"},c.empty||"Aucun critère défini pour ce grade."));
  else body.append(el("ol",{class:"crit-list"},items.map(it=>el("li",{},it.text,
    canWrite?el("button",{class:"x"+(cu.confirm===it.id?" confirm":""),type:"button","aria-label":"Supprimer",onclick:()=>delCrit(c.key,it.id)},cu.confirm===it.id?"Confirmer":"✕"):null))));
  if(canWrite){
    const inp=el("input",{id:"c-"+c.key,placeholder:c.ph||"Ajouter un critère…","aria-label":"Ajouter pour "+c.label,maxlength:"160"});
    inp.value=cu.text;inp.addEventListener("input",()=>{cu.text=inp.value});
    inp.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();addCrit(c.key)}});
    body.append(el("div",{class:"crit-add"},inp,el("button",{type:"button",onclick:()=>addCrit(c.key)},"Ajouter")));
  }
  d.append(body);return d;
}
const canCrit=key=>key.startsWith("f-")?canFormation():perm("edit");
async function addCrit(key){
  if(!canCrit(key))return;
  const cu=critUI[key];const text=(cu.text||"").trim();if(!text)return;
  try{await db.doc("criteria/"+key).set({items:[...critOf(key),{id:"c"+Date.now().toString(36),text}]});cu.text="";cu.open=true;toast("Ajouté");audit(key.startsWith("f-")?"Module ajouté":"Critère ajouté",(key.startsWith("f-")?"Formation "+fLabel(key.slice(2)):gradeLabel(key))+" : "+text)}catch(e){fail(e)}
}
async function delCrit(key,cid){
  if(!canCrit(key))return;
  const cu=critUI[key];
  if(cu.confirm!==cid){cu.confirm=cid;renderShell();setTimeout(()=>{cu.confirm=null;renderShell()},4000);return}
  cu.confirm=null;
  const it=critOf(key).find(i=>i.id===cid);try{await db.doc("criteria/"+key).set({items:critOf(key).filter(i=>i.id!==cid)});toast("Supprimé");audit(key.startsWith("f-")?"Module supprimé":"Critère supprimé",(key.startsWith("f-")?"Formation "+fLabel(key.slice(2)):gradeLabel(key))+" : "+(it?it.text:""))}catch(e){fail(e)}
}

/* ---------- aperçu d'une fiche (clic = détail) ---------- */
// nouvel arrivant : pendant 24 h après sa création (ou le jour de son entrée au LSPD pour les anciennes fiches)
function isNewcomer(a){
  const now=Date.now();
  if(typeof a.createdAt==="number")return now-a.createdAt<86400000&&now>=a.createdAt-60000;
  if(/^\d{4}-\d{2}-\d{2}$/.test(a.joinedAt||"")){const t=new Date(a.joinedAt+"T00:00:00").getTime();return now>=t&&now-t<86400000}
  return false;
}
// Rookie et Officier I sans superviseur : signalés en rouge
const needsSup=a=>(a.grade==="rookie"||a.grade==="officier1")&&!(a.supervisor&&a.supervisor!==a.id&&agents.some(x=>x.id===a.supervisor));
const newBadge=()=>el("span",{class:"new-badge",title:"Arrivé il y a moins de 24 h"},"Nouvel arrivant");
function preview(a,f){
  const stO=STATUS.find(x=>x.id===a.status);
  const nR=entries.filter(e=>e.agentId===a.id).length,nB=blames.filter(b=>b.agentId===a.id).length;
  const fs=a.formations||{};
  let prog=null;
  if(f&&fs[f]){
    const items=critOf(fKey(f)),acq=fs[f].acquired||{},done=items.filter(x=>acq[x.id]).length;
    prog=el("div",{class:"pv-prog"},el("div",{class:"checks-head"},el("span",{},"Formation "+fLabel(f)+" · "+fsLabel(fs[f].status)),el("span",{style:"font-family:var(--f-mono)"},items.length?done+"/"+items.length:"")),
      items.length?el("div",{class:"bar"},el("i",{style:"width:"+Math.round(done/items.length*100)+"%"})):null,
      fs[f].trainer&&agentName(fs[f].trainer)?el("div",{class:"sup-line"},"Formateur : ",el("b",{},agentName(fs[f].trainer))):null);
  }else{
    const items=critOf(a.grade),acq=a.acquired||{},done=items.filter(x=>acq[x.id]).length,g=GRADES[gIdx(a.grade)];
    if(items.length&&g&&g.next)prog=el("div",{class:"pv-prog"},el("div",{class:"checks-head"},el("span",{},"Vers "+g.next),el("span",{style:"font-family:var(--f-mono)"},done+"/"+items.length)),
      el("div",{class:"bar"},el("i",{style:"width:"+Math.round(done/items.length*100)+"%"})));
  }
  const open=()=>openAgent(a.id,f||null);
  const noSup=needsSup(a);
  return el("article",{class:"agent preview"+(nB?" has-blame":"")+(noSup?" no-sup":"")+(isNewcomer(a)?" is-new":""),tabindex:"0",role:"button","aria-label":"Ouvrir la fiche de "+a.name,onclick:open,onkeydown:ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();open()}}},
    el("div",{class:"agent-top"},
      el("div",{class:"mono-ini","aria-hidden":"true"},initials(a.name)),
      el("div",{class:"agent-id"},el("div",{class:"rank"},gradeLabel(a.grade),a.matricule?el("span",{class:"mat"},"Matricule "+a.matricule):null),el("h3",{},a.name),
        a.supervisor&&agentName(a.supervisor)?el("div",{class:"sup-line"},"Superviseur : ",el("b",{},agentName(a.supervisor))):
        noSup?el("div",{class:"sup-line sup-missing"},"⚠ Aucun superviseur"):null),
      isNewcomer(a)?newBadge():null,canSeeFlags()&&ppaMarks[a.id]?el("span",{class:"pill bad",title:"PPA non passé de façon réglementaire"},"⚠ PPA"):null),
    prog,
    el("div",{class:"pv-foot"},
      stO?el("span",{class:"st-pill "+a.status},stO.label):null,
      nB?el("span",{class:"pill bad"},plural(nB,"blâme")):null,
      el("span",{class:"pill"},plural(nR,"remarque")),
      (()=>{const l=ppas.filter(p=>ppaAgentOf(p)===a.id).sort((x,y)=>(y.createdAt||0)-(x.createdAt||0));return l.length?el("span",{class:"fchip "+(l[0].result==="ok"?"valide":"echec"),title:"Dernier PPA : "+(l[0].result==="ok"?"délivré":"refusé")+" le "+fmtDate(l[0].date)},"PPA"+(l[0].result==="ok"?" ✓":" ✕")):null})(),
      FORMATIONS.filter(x=>fs[x.id]).map(x=>el("span",{class:"fchip "+fs[x.id].status,title:"Formation "+x.label+" : "+fsLabel(fs[x.id].status)+(fRoleOf(a,x.id)?" · "+fRoleName(x.id,fRoleOf(a,x.id)):"")},x.label+(fs[x.id].status==="valide"?" ✓":fs[x.id].status==="echec"?" ✕":"")+(fRoleOf(a,x.id)?" · "+fRoleName(x.id,fRoleOf(a,x.id)):""))),
      el("span",{class:"pv-open"},"Voir la fiche →")));
}

/* ---------- fiche détaillée ---------- */
function openAgent(id,f){detail={id,f:f||null};lastFocus=document.activeElement;renderDetail();setTimeout(()=>{const b=$("#dt-close");if(b)b.focus()},0)}
let lastFocus=null;
function closeAgent(){
  detail=null;const m=$("#detail");document.body.classList.remove("modal-open");
  const done=()=>{if(detail)return;m.hidden=true;m.classList.remove("closing");$("#detail-body").replaceChildren()};
  if(m.hidden||reduceMotion())done();else if(!m.classList.contains("closing")){m.classList.add("closing");setTimeout(done,170)}
  if(lastFocus&&lastFocus.isConnected)lastFocus.focus();
}
function renderDetail(){
  const m=$("#detail");
  const a=detail&&me?agents.find(x=>x.id===detail.id):null;
  if(!a){if(!m.hidden)closeAgent();return}
  m.hidden=false;m.classList.remove("closing");document.body.classList.add("modal-open");
  const sc=m.scrollTop;
  keepFocus(()=>{$("#detail-body").replaceChildren(agentDetail(a,"dt",detail.f))});
  m.scrollTop=sc;
}
$("#dt-close").addEventListener("click",closeAgent);
$("#detail").addEventListener("click",ev=>{if(ev.target===ev.currentTarget)closeAgent()});
document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&detail)closeAgent()});

/* ---------- identité : téléphone et ADN (agents et civils) ---------- */
// bloc réutilisable : affichage pour tous, champs modifiables pour ceux qui en ont le droit
function idBox(cur,canEdit,save,key,state){
  const ph=cur.phone||"",dn=cur.dna||"";
  if(!canEdit)return el("div",{class:"id-box ro"},
    el("div",{class:"id-row"},el("span",{class:"id-l"},"📞 Téléphone"),el("b",{class:"id-v"},ph||"—")),
    el("div",{class:"id-row"},el("span",{class:"id-l"},"🧬 ADN"),el("code",{class:"id-v"},dn||"—")));
  const ip=el("input",{id:"idp-"+key,type:"tel",maxlength:"20",placeholder:"ex. 555-0142",autocomplete:"off","aria-label":"Numéro de téléphone"});
  ip.value=state.phone!=null?state.phone:ph;ip.addEventListener("input",()=>{state.phone=ip.value});
  const idn=el("input",{id:"idd-"+key,maxlength:"40",placeholder:"Code ADN",autocomplete:"off","aria-label":"Code ADN",style:"font-family:var(--f-mono)"});
  idn.value=state.dna!=null?state.dna:dn;idn.addEventListener("input",()=>{state.dna=idn.value});
  const go=()=>{const np=(state.phone!=null?state.phone:ph).trim().slice(0,20),nd=(state.dna!=null?state.dna:dn).trim().slice(0,40);
    if(np===ph&&nd===dn){toast("Aucun changement : téléphone et ADN déjà à jour.");return}
    save(np,nd).then(ok=>{if(ok!==false){state.phone=null;state.dna=null}})};
  [ip,idn].forEach(i=>i.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();go()}}));
  return el("div",{class:"id-box"},
    el("div",{class:"id-row"},el("label",{class:"id-l",for:ip.id},"📞 Téléphone"),ip),
    el("div",{class:"id-row"},el("label",{class:"id-l",for:idn.id},"🧬 ADN"),idn),
    el("button",{type:"button",class:"small",onclick:go},"Enregistrer"));
}
const canEditIdentity=a=>perm("edit")||(me&&me.agentId===a.id);
async function setAgentIdentity(a,phone,dna){
  if(!canEditIdentity(a))return false;
  try{await db.doc("agents/"+a.id).update({phone,dna});toast("Téléphone et ADN enregistrés pour "+a.name);audit("Identité modifiée",a.name);return true}catch(e){fail(e);return false}
}
async function setCivilIdentity(r,phone,dna){
  if(!perm("ppa"))return false;
  const c=civils[r.doc]||{};
  try{await db.doc("civils/"+r.doc).set({name:c.name||r.name,weapons:Array.isArray(c.weapons)?c.weapons:[],phone,dna});toast("Téléphone et ADN enregistrés pour "+r.name);audit("Identité modifiée",r.name+" (civil)");return true}catch(e){fail(e);return false}
}
function agentDetail(a,ctx,f){
  const full=perm("edit"),canWrite=full||supOf(a),s=st(ctx+a.id);
  const wrap=el("div",{class:"dt"});
  const stO=STATUS.find(x=>x.id===a.status);
  const nB=blames.filter(b=>b.agentId===a.id).length;
  wrap.append(el("div",{class:"agent-top"},
    el("div",{class:"mono-ini","aria-hidden":"true"},initials(a.name)),
    el("div",{class:"agent-id"},el("div",{class:"rank"},gradeLabel(a.grade),a.matricule?el("span",{class:"mat"},"Matricule "+a.matricule):null),el("h3",{id:ctx==="dt"?"dt-name":null},a.name),stO?el("span",{class:"st-pill "+a.status},stO.label):null,
      a.supervisor&&agentName(a.supervisor)?el("div",{class:"sup-line"},"Superviseur : ",el("b",{},agentName(a.supervisor))):null,
      a.lastPromotion?el("div",{class:"sup-line"},"Promu "+gradeLabel(a.lastPromotion.to)+(a.lastPromotion.date?" le "+fmtDate(a.lastPromotion.date):"")+(a.lastPromotion.by?" par ":""),a.lastPromotion.by?el("b",{},a.lastPromotion.by):null):null,
      a.interview?el("div",{class:"sup-line"},"Entretien : "+String(a.interview.score).replace(".",",")+"/"+(a.interview.max||20)+(a.interview.date?" · "+fmtDate(a.interview.date):"")+(a.interview.examiner?" · "+a.interview.examiner:"")):null,
      a.joinedAt?el("div",{class:"sup-line"},"Au "+CORPS+" depuis le "+fmtDate(a.joinedAt)+" · "+seniority(a.joinedAt)):null,
      needsSup(a)?el("div",{class:"sup-line sup-missing"},"⚠ Aucun superviseur : à attribuer"):null),
      isNewcomer(a)?newBadge():null,
    el("div",{class:"pills"},nB?el("span",{class:"pill bad"},plural(nB,"blâme")):null,el("span",{class:"pill"},plural(agentEntries(a.id).length,"remarque")))));
  {const pf=ppaFlagBox(a);if(pf)wrap.append(pf)}

  // formation mise en avant quand on vient de l'onglet Formations
  if(f)wrap.append(formationBlock(a,f,ctx,true));
  // deux colonnes sur grand écran : progression à gauche, historique à droite
  const colA=el("div",{class:"dt-col"}),colB=el("div",{class:"dt-col"});
  wrap.append(el("div",{class:"dt-cols"},colA,colB));
  // identité
  colA.append(el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Identité"),
    idBox(a,canEditIdentity(a),(p,d)=>setAgentIdentity(a,p,d),ctx+a.id,s.idn||(s.idn={phone:null,dna:null}))));

  // progression de grade
  const crits=critOf(a.grade);const acq=a.acquired||{};const g=GRADES[gIdx(a.grade)];
  const sec1=el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Grade"));
  if(crits.length&&g&&g.next){
    const done=crits.filter(x=>acq[x.id]).length;
    const box=el("div",{class:"checks"},
      el("div",{class:"checks-head"},el("span",{},"Vers "+g.next),el("span",{style:"font-family:var(--f-mono)"},done+"/"+crits.length)),
      el("div",{class:"bar"},el("i",{style:"width:"+Math.round(done/crits.length*100)+"%"})));
    crits.forEach(cr=>{
      const cb=el("input",{type:"checkbox",id:"k-"+ctx+a.id+"-"+cr.id});cb.checked=!!acq[cr.id];cb.disabled=!canWrite;
      cb.addEventListener("change",()=>toggleAcq(a,cr.id,cb.checked));
      box.append(el("label",{class:"check"+(acq[cr.id]?" done":""),for:cb.id},cb,el("span",{},cr.text)));
    });
    sec1.append(box);
  }
  const stBox=el("div",{class:"status",role:"group","aria-label":"Statut de montée en grade"},el("span",{class:"lbl"},"Statut"));
  ["valide","attente","refuse"].map(id=>STATUS.find(x=>x.id===id)).forEach(o=>stBox.append(el("button",{type:"button","data-s":o.id,"aria-pressed":String(a.status===o.id),disabled:!canWrite,onclick:()=>setStatus(a,o.id)},o.label)));
  if(g&&g.next){
    const nextG=GRADES[gIdx(a.grade)+1],okP=canPromote(a);
    stBox.append(el("button",{type:"button",class:"promo"+(s.confirmPromo?" confirm":""),disabled:!okP,
      title:okP?"Passer "+a.name+" au grade "+nextG.label:"Seul un supérieur (grade au-dessus de "+nextG.label+") peut valider cette montée en grade",
      onclick:()=>promote(ctx,a)},s.confirmPromo?"Confirmer : "+nextG.label+" ?":"Montée en grade → "+nextG.label));
  }
  sec1.append(stBox);colA.append(sec1);

  // formations
  const sec2=el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Formations"));
  const fs=a.formations||{};
  const others=FORMATIONS.filter(x=>x.id!==f);
  const enrolled=others.filter(x=>fs[x.id]);
  enrolled.forEach(x=>sec2.append(formationBlock(a,x.id,ctx,false)));
  const notIn=others.filter(x=>!fs[x.id]);
  if(notIn.length&&canTrain())sec2.append(el("div",{class:"acc-row",style:"padding:8px 14px 0"},el("span",{class:"lbl"},"Inscrire en formation"),
    notIn.map(x=>el("button",{type:"button",onclick:()=>enroll(a,x.id,null)},x.label))));
  if(!enrolled.length)sec2.append(el("p",{class:"empty-entries"},f?"Aucune autre formation.":"Aucune formation."));
  colA.append(sec2);

  // équipement autorisé (grade + DEFCON en vigueur)
  if(eqItems().length)colB.append(el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Équipement autorisé",el("span",{class:"pill",style:"margin-left:8px"},"DEFCON "+eqLevel())),eqAgentBlock(a,true)));

  // permis de port d'arme
  {const list=ppas.filter(p=>ppaAgentOf(p)===a.id).sort((x,y)=>(y.createdAt||0)-(x.createdAt||0));
   const sec=el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Permis de port d'arme (PPA)",list.length?el("span",{class:"fchip "+(list[0].result==="ok"?"valide":"echec"),style:"margin-left:8px"},list[0].result==="ok"?"Délivré":"Refusé"):null));
   if(!list.length)sec.append(el("p",{class:"empty-entries"},"Aucun test PPA enregistré."));
   else sec.append(el("ul",{class:"entries"},list.map(ppaLine)));
   colB.append(sec)}

  // blâmes
  colB.append(blameBlock(a,ctx));

  // remarques
  colB.append(remarkBlock(a,ctx));

  // gestion
  if(full){
    const sel=perm("admin")?el("select",{id:"g-"+ctx+a.id,"aria-label":"Corriger le grade de "+a.name,onchange:ev=>changeGrade(a,ev.target.value)},GRADES.map(gg=>{const o=el("option",{value:gg.id},gg.label);if(gg.id===a.grade)o.selected=true;return o})):null;
    const oth=agents.filter(x=>x.id!==a.id).sort((x,y)=>String(x.name).localeCompare(y.name));
    const sup=el("select",{id:"sv-"+ctx+a.id,"aria-label":"Officier superviseur de "+a.name,onchange:ev=>setSupervisor(a,ev.target.value)},
      el("option",{value:""},"— Aucun —"),agentOpts(oth,a.supervisor));
    const mt=el("input",{id:"mt-"+ctx+a.id,maxlength:"20",placeholder:"ex. 1042","aria-label":"Matricule de "+a.name,style:"width:110px;font-family:var(--f-mono)"});
    mt.value=s.mat!=null?s.mat:(a.matricule||"");mt.addEventListener("input",()=>{s.mat=mt.value});
    const saveMat=()=>{setMatricule(a,mt.value);s.mat=null};
    mt.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();saveMat()}});
    const nmI=el("input",{id:"nm-"+ctx+a.id,maxlength:"60","aria-label":"Nom de "+a.name,style:"width:200px"});
    nmI.value=s.nm!=null?s.nm:a.name;nmI.addEventListener("input",()=>{s.nm=nmI.value});
    const saveNm=()=>{renameAgent(a,nmI.value);s.nm=null};
    nmI.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();saveNm()}});
    const jd=el("input",{type:"date",id:"jd-"+ctx+a.id,"aria-label":"Date d'entrée au LSPD de "+a.name,max:today()});
    jd.value=s.jd!=null?s.jd:(a.joinedAt||"");jd.addEventListener("change",()=>{s.jd=jd.value});
    const saveJd=()=>{setJoined(a,jd.value);s.jd=null};
    const sb={type:"button",style:"padding:4px 10px;font-size:.8rem"};
    const row=(label,input,btn)=>el("div",{class:"gest-row"},el("label",{for:input.id},label),input,btn||el("span",{}));
    colA.append(el("section",{class:"dt-sec dt-gestion"},el("h4",{class:"dt-h"},"Gestion de la fiche"),
      el("div",{class:"gest-grid"},
        row("Nom",nmI,el("button",{...sb,onclick:saveNm},"Renommer")),
        row("Matricule",mt,el("button",{...sb,onclick:saveMat},"Enregistrer")),
        row("Entrée au "+CORPS,jd,el("button",{...sb,onclick:saveJd},"Enregistrer")),
        sel?row("Grade",sel):null,
        row("Superviseur",sup)),
      ctx!=="me"?el("div",{class:"agent-foot",style:"border:0;padding-top:4px"},el("button",{class:"x"+(s.confirmAgent?" confirm":""),type:"button",onclick:()=>delAgent(ctx,a)},s.confirmAgent?"Confirmer le retrait (remarques supprimées)":"Retirer l'agent")):null));
  }else if(supOf(a)){
    // un superviseur peut aussi enregistrer le matricule de ses agents
    const mt=el("input",{id:"mt-"+ctx+a.id,maxlength:"20",placeholder:"ex. 1042","aria-label":"Matricule de "+a.name,style:"width:110px;font-family:var(--f-mono)"});
    mt.value=s.mat!=null?s.mat:(a.matricule||"");mt.addEventListener("input",()=>{s.mat=mt.value});
    const saveMat=()=>{setMatricule(a,mt.value);s.mat=null};
    mt.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();saveMat()}});
    colA.append(el("section",{class:"dt-sec dt-gestion"},el("h4",{class:"dt-h"},"Tu supervises cet agent"),
      el("div",{class:"gest-grid"},el("div",{class:"gest-row"},el("label",{for:mt.id},"Matricule"),mt,
        el("button",{type:"button",style:"padding:4px 10px;font-size:.8rem",onclick:saveMat},"Enregistrer")))));
  }
  return wrap;
}

function formationBlock(a,f,ctx,highlight){
  const fs=(a.formations||{})[f];const can=canTrain();
  const box=el("div",{class:"fblock"+(highlight?" hl":"")});
  if(!fs){
    box.append(el("div",{class:"fb-head"},el("b",{},"Formation "+fLabel(f)),el("span",{class:"sup-line"},"Pas inscrit")),
      can?el("div",{class:"acc-row"},el("button",{type:"button",class:"primary",onclick:()=>enroll(a,f,null)},"Inscrire en formation "+fLabel(f))):"");
    return box;
  }
  const items=critOf(fKey(f)),acq=fs.acquired||{},done=items.filter(x=>acq[x.id]).length;
  box.append(el("div",{class:"fb-head"},el("b",{},"Formation "+fLabel(f)),el("span",{class:"fchip "+fs.status},fsLabel(fs.status)),fRoleChip(a,f),
    fs.since?el("span",{class:"sup-line"},"depuis le "+fmtDate(fs.since)):null,
    fs.status==="valide"&&fs.validatedBy?el("span",{class:"sup-line"},"validée par "+fs.validatedBy+(fs.validatedAt?" le "+fmtDate(fs.validatedAt):"")):null));
  if(items.length){
    const chk=el("div",{class:"checks",style:"padding:4px 0 0"},
      el("div",{class:"checks-head"},el("span",{},"Modules"),el("span",{style:"font-family:var(--f-mono)"},done+"/"+items.length)),
      el("div",{class:"bar"},el("i",{style:"width:"+Math.round(done/items.length*100)+"%"})));
    items.forEach(cr=>{
      const cb=el("input",{type:"checkbox",id:"fk-"+ctx+a.id+"-"+f+"-"+cr.id});cb.checked=!!acq[cr.id];cb.disabled=!can;
      cb.addEventListener("change",()=>fToggle(a,f,cr.id,cb.checked));
      chk.append(el("label",{class:"check"+(acq[cr.id]?" done":""),for:cb.id},cb,el("span",{},cr.text)));
    });
    box.append(chk);
  }else box.append(el("p",{class:"empty-entries",style:"padding:4px 0"},"Aucun module défini pour cette formation (onglet Formations)."));
  const s=st(ctx+a.id);
  const row=el("div",{class:"status",style:"padding:8px 0 0"},el("span",{class:"lbl"},"Résultat"),
    FSTATUS.map(o=>el("button",{type:"button","data-s":o.id==="valide"?"promu":o.id==="echec"?"refuse":"attente","aria-pressed":String(fs.status===o.id),disabled:!can,onclick:()=>fStatus(a,f,o.id)},o.label)));
  box.append(row);
  const oth=agents.filter(x=>x.id!==a.id).sort((x,y)=>String(x.name).localeCompare(y.name));
  const tr=el("select",{id:"tr-"+ctx+a.id+"-"+f,"aria-label":"Formateur","disabled":!can,onchange:ev=>fTrainer(a,f,ev.target.value)},
    el("option",{value:""},"— Aucun —"),agentOpts(oth,fs.trainer));
  const key="un-"+f;
  const rs=el("select",{id:"fr-"+ctx+a.id+"-"+f,"aria-label":"Rôle dans la formation",disabled:!can,onchange:ev=>fRole(a,f,ev.target.value)},
    [...fRoleList(f),["","Membre"]].map(([v,l])=>{const o=el("option",{value:v},l);if((fRoleOf(a,f)||"")===v)o.selected=true;return o}));
  box.append(el("div",{class:"acc-row",style:"padding-top:8px"},el("label",lab,"Formateur",tr),el("label",lab,"Rôle",rs),el("span",{class:"grow"}),
    can?el("button",{type:"button",class:"x"+(s[key]?" confirm":""),onclick:()=>unenroll(ctx,a,f)},s[key]?"Confirmer le retrait de la formation":"Retirer de la formation"):null));
  return box;
}

function blameBlock(a,ctx){
  const list=agentBlames(a.id),s=st(ctx+a.id);
  const sec=el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Blâmes",list.length?el("span",{class:"pill bad",style:"margin-left:8px"},String(list.length)):null));
  if(!list.length)sec.append(el("p",{class:"empty-entries"},"Aucun blâme."));
  else sec.append(el("ul",{class:"entries"},list.map(b=>{
    const conf=s.confirmBlame===b.id;
    return el("li",{class:"entry blame"},el("span",{class:"tag"},"Blâme"),
      el("div",{class:"txt"},b.reason,el("span",{class:"meta"},fmtDate(b.date)+(b.by?" · par "+b.by:""))),
      canBlame()?el("button",{class:"x"+(conf?" confirm":""),type:"button","aria-label":"Retirer ce blâme",onclick:()=>delBlame(ctx,a,b.id)},conf?"Confirmer":"✕"):el("span"));
  })));
  if(canBlame()&&!(me.agentId&&me.agentId===a.id&&!me.owner)){
    const ta=el("textarea",{id:"bl-"+ctx+a.id,placeholder:"Motif du blâme…","aria-label":"Motif du blâme pour "+a.name,maxlength:"500"});
    ta.value=s.blText||"";ta.addEventListener("input",()=>{s.blText=ta.value});
    const date=el("input",{type:"date",id:"bld-"+ctx+a.id,"aria-label":"Date du blâme"});date.value=s.blDate||today();date.addEventListener("change",()=>{s.blDate=date.value});
    sec.append(el("div",{class:"add"},ta,el("div",{class:"add-row"},date,el("span",{class:"grow"}),el("button",{type:"button",class:"danger",onclick:()=>addBlame(ctx,a)},"Donner un blâme"))));
  }
  return sec;
}

function remarkBlock(a,ctx){
  const list=agentEntries(a.id).filter(notDel),s=st(ctx+a.id);
  const sec=el("section",{class:"dt-sec"},el("h4",{class:"dt-h"},"Remarques"));
  const canDel=e=>e.formation?canTrain():canEditAgent(a);
  if(!list.length)sec.append(el("p",{class:"empty-entries"},"Aucune remarque pour l'instant."));
  else sec.append(el("ul",{class:"entries"},list.map(e=>{
    const conf=s.confirmDel===e.id;
    return el("li",{class:"entry remarque"},el("span",{class:"tag"},e.formation?fLabel(e.formation):"Remarque"),
      el("div",{class:"txt"},e.note,el("span",{class:"meta"},fmtDate(e.date)+(e.by?" · "+(e.byName||e.by):""))),
      canDel(e)?el("button",{class:"x",type:"button","aria-label":"Supprimer cette remarque",title:"Supprimer",onclick:()=>delEntry(ctx,a.id,e.id)},"✕"):el("span"));
  })));
  // contextes où l'utilisateur peut écrire
  const ctxs=[];
  if(canEditAgent(a))ctxs.push({id:"",label:"Générale"});
  if(canTrain())FORMATIONS.filter(x=>(a.formations||{})[x.id]).forEach(x=>ctxs.push({id:x.id,label:"Formation "+x.label}));
  if(ctxs.length){
    if(s.rCtx==null||!ctxs.some(c=>c.id===s.rCtx))s.rCtx=ctxs[0].id;
    const ta=el("textarea",{id:"t-"+ctx+a.id,placeholder:"Écris une remarque…","aria-label":"Remarque pour "+a.name,maxlength:"800"});
    ta.value=s.text;ta.addEventListener("input",()=>{s.text=ta.value});
    ta.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();addEntry(ctx,a)}});
    const date=el("input",{type:"date",id:"d-"+ctx+a.id,"aria-label":"Date"});date.value=s.date;date.addEventListener("change",()=>{s.date=date.value});
    const sel=ctxs.length>1?el("select",{id:"rc-"+ctx+a.id,"aria-label":"Type de remarque",onchange:ev=>{s.rCtx=ev.target.value}},ctxs.map(c=>{const o=el("option",{value:c.id},c.label);if(c.id===s.rCtx)o.selected=true;return o})):null;
    sec.append(el("div",{class:"add"},ta,el("div",{class:"add-row"},sel,date,el("span",{class:"grow"}),el("button",{class:"primary",type:"button",onclick:()=>addEntry(ctx,a)},"Enregistrer"))));
  }
  return sec;
}

/* ---------- actions ---------- */
async function toggleAcq(a,cid,val){if(!canEditAgent(a))return;try{await db.doc("agents/"+a.id).update({acquired:{[cid]:val}});const cr=critOf(a.grade).find(x=>x.id===cid);audit(val?"Critère acquis":"Critère décoché",a.name+" : "+(cr?cr.text:cid))}catch(e){fail(e)}}
async function setStatus(a,sid){
  if(!canEditAgent(a))return;
  const v=a.status===sid?null:sid;
  try{await db.doc("agents/"+a.id).update({status:v});toast(a.name+" : "+(v?STATUS.find(x=>x.id===v).label:"statut retiré"));audit("Statut modifié",a.name+" : "+(v?STATUS.find(x=>x.id===v).label:"aucun"));
    if(v)notify(a.id,"Ton statut de montée en grade est maintenant « "+STATUS.find(x=>x.id===v).label+" ».",a.id)}catch(e){fail(e)}
}
// corrige le nom d'un agent (faute de frappe…) ; le compte relié portant le même nom suit
async function renameAgent(a,v){
  if(!perm("edit"))return;
  const n=String(v||"").trim().replace(/\s+/g," ");
  if(n===a.name){toast("Le nom est déjà « "+n+" » : rien à enregistrer.");return}
  if(n.length<2){toast("Le nom doit faire au moins 2 caractères.");return}
  if(agents.some(x=>x.id!==a.id&&normName(x.name)===normName(n))){toast("Un agent s'appelle déjà "+n+".");return}
  try{
    await db.doc("agents/"+a.id).update({name:n});
    if(perm("admin"))for(const ac of accounts.filter(x=>x.agentId===a.id&&x.name===a.name&&!isOwnerAcc(x)))
      if(!BCSO)try{await db.doc("accounts/"+ac.id).update({name:n})}catch(e){console.error(e)}
    toast(a.name+" renommé en "+n);audit("Agent renommé",a.name+" → "+n);
  }catch(e){fail(e)}
}
async function setMatricule(a,v){
  if(!canEditAgent(a))return;
  const m=String(v||"").trim();
  const other=m&&agents.find(x=>x.id!==a.id&&String(x.matricule||"").toLowerCase()===m.toLowerCase());
  if(other){toast("Le matricule "+m+" est déjà utilisé par "+other.name+".");return}
  if(String(a.matricule??"")===m){toast(m?"Le matricule "+m+" est déjà enregistré pour "+a.name+".":"Aucun matricule à enregistrer.");return}
  try{await db.doc("agents/"+a.id).update({matricule:m||null});toast(m?"Matricule de "+a.name+" : "+m:"Matricule retiré pour "+a.name);audit("Matricule modifié",a.name+" : "+(m||"retiré"))}catch(e){fail(e)}
}
async function setJoined(a,v){
  if(!perm("edit"))return;
  v=String(v||"").trim();
  if(v&&!/^\d{4}-\d{2}-\d{2}$/.test(v)){toast("Date invalide.");return}
  if((a.joinedAt||"")===v){toast(v?"Cette date d'entrée est déjà enregistrée.":"Choisis une date d'entrée avant d'enregistrer.");return}
  try{await db.doc("agents/"+a.id).update({joinedAt:v||null});toast(v?a.name+" : entrée au LSPD le "+fmtDate(v):"Date d'entrée retirée pour "+a.name);audit("Date d'entrée modifiée",a.name+" : "+(v?fmtDate(v):"retirée"))}catch(e){fail(e)}
}
async function setSupervisor(a,sid){
  if(!canOrg())return;
  try{await db.doc("agents/"+a.id).update({supervisor:sid||null});toast(sid?a.name+" supervisé par "+agentName(sid):"Superviseur retiré pour "+a.name);audit("Superviseur modifié",a.name+" : "+(sid?agentName(sid):"aucun"));
    if(sid){notify(sid,"Tu es maintenant l'officier superviseur de "+a.name+".",a.id);notify(a.id,"Ton officier superviseur est maintenant "+agentName(sid)+".",a.id)}}catch(e){fail(e)}
}
async function addEntry(ctx,a){
  const s=st(ctx+a.id);const note=s.text.trim();const f=s.rCtx||"";
  if(f?!canTrain():!canEditAgent(a))return;
  if(!note){toast("Écris une remarque avant d'enregistrer.");return}
  const d={agentId:a.id,kind:"remarque",note,date:s.date||today(),createdAt:Date.now(),by:me.id,byName:me.name||me.id};
  if(f)d.formation=f;
  try{await db.collection("entries").add(d);s.text="";renderShell();toast("Remarque enregistrée pour "+a.name);audit("Remarque ajoutée",a.name+(f?" (formation "+fLabel(f)+")":"")+" : "+note.slice(0,120));
    notify(a.id,(me.name||me.id)+" a ajouté une remarque"+(f?" (formation "+fLabel(f)+")":"")+" sur ta fiche : « "+note.slice(0,80)+(note.length>80?"…":"")+" »",a.id)}catch(e){fail(e)}
}
async function delEntry(ctx,aid,eid){
  const a=agents.find(x=>x.id===aid),e=entries.find(x=>x.id===eid);if(!a||!e)return;
  if(e.formation?!canTrain():!canEditAgent(a))return;
  undoable("Remarque supprimée",eid,async()=>{await db.doc("entries/"+eid).delete();audit("Remarque supprimée",a.name+" : "+String(e.note||"").slice(0,120))});
}
async function promote(ctx,a){
  if(!canPromote(a))return;
  const s=st(ctx+a.id),nextG=GRADES[gIdx(a.grade)+1];
  if(!s.confirmPromo){s.confirmPromo=true;renderShell();clearTimeout(s.hp);s.hp=setTimeout(()=>{s.confirmPromo=false;renderShell()},5000);return}
  s.confirmPromo=false;
  try{
    await db.doc("agents/"+a.id).update({grade:nextG.id,status:null,lastPromotion:{from:a.grade,to:nextG.id,by:me.name||me.id,date:today()}});
    toast(a.name+" monte au grade "+nextG.label);audit("Montée en grade",a.name+" : "+gradeLabel(a.grade)+" → "+nextG.label);
    notify(a.id,"Félicitations : tu passes "+nextG.label+" (validé par "+(me.name||me.id)+").",a.id);
    if(a.supervisor)notify(a.supervisor,a.name+", que tu supervises, passe "+nextG.label+".",a.id);
  }catch(e){fail(e)}
}
async function changeGrade(a,g){if(!perm("admin"))return;try{await db.doc("agents/"+a.id).update({grade:g});toast(a.name+" → "+gradeLabel(g));audit("Grade corrigé",a.name+" : "+gradeLabel(a.grade)+" → "+gradeLabel(g))}catch(e){fail(e)}}
async function delAgent(ctx,a){
  if(!perm("edit"))return;
  const s=st(ctx+a.id);
  if(!s.confirmAgent){s.confirmAgent=true;renderShell();setTimeout(()=>{s.confirmAgent=false;renderShell()},5000);return}
  try{
    for(const e of entries.filter(x=>x.agentId===a.id))await db.doc("entries/"+e.id).delete();
    if(perm("admin")){
      for(const b of blames.filter(x=>x.agentId===a.id))await db.doc("blames/"+b.id).delete();
      for(const ac of accounts.filter(x=>x.agentId===a.id))await (BCSO?db.doc("bcso_links/"+ac.id).delete():db.doc("accounts/"+ac.id).update({agentId:null}));
    }
    await db.doc("agents/"+a.id).delete();toast(a.name+" retiré du registre");audit("Agent retiré du registre",a.name);
    if(detail&&detail.id===a.id)closeAgent();
  }catch(e){fail(e)}
}
// formations
async function enroll(a,f,trainer){
  if(!canTrain())return;
  try{await db.doc("agents/"+a.id).update({formations:{[f]:{status:"encours",since:today(),trainer:trainer||null,acquired:{}}}});toast(a.name+" inscrit en formation "+fLabel(f));audit("Inscription en formation",a.name+" : "+fLabel(f));
    notify(a.id,"Tu es inscrit en formation "+fLabel(f)+(trainer?" avec "+agentName(trainer)+" comme formateur":"")+".",a.id);
    if(trainer)notify(trainer,"Tu es le formateur de "+a.name+" pour la formation "+fLabel(f)+".",a.id)}catch(e){fail(e)}
}
async function fToggle(a,f,cid,val){if(!canTrain())return;try{await db.doc("agents/"+a.id).update({formations:{[f]:{acquired:{[cid]:val}}}});const cr=critOf(fKey(f)).find(x=>x.id===cid);audit(val?"Module validé":"Module décoché",a.name+" : "+fLabel(f)+(cr?" · "+cr.text:""))}catch(e){fail(e)}}
async function fStatus(a,f,sid){
  if(!canTrain())return;
  const d={status:sid};
  if(sid==="valide"){d.validatedBy=me.name||me.id;d.validatedAt=today()}
  try{await db.doc("agents/"+a.id).update({formations:{[f]:d}});toast("Formation "+fLabel(f)+" : "+fsLabel(sid)+" pour "+a.name);audit("Résultat de formation",a.name+" : "+fLabel(f)+" "+fsLabel(sid));
    if(sid!=="encours")notify(a.id,"Ta formation "+fLabel(f)+" est "+(sid==="valide"?"validée":"marquée comme échouée")+".",a.id)}catch(e){fail(e)}
}
/* rôle dans une formation : Lead (un seul) et Co-lead */
const F_ROLES={lead:"Lead",colead:"Co-lead",diego:"Diego",elnino:"El Nino"};
// grades propres à une unité (dans l'ordre hiérarchique) ; les autres formations n'ont que Lead et Co-lead
const isSwat=f=>{const x=FORMATIONS.find(y=>y.id===f);return!!x&&/\bswat\b/.test(normName(x.label))};
const fRoleList=f=>isSwat(f)?[["lead","Lead"],["colead","Co-Lead"],["diego","Diego"],["elnino","El Nino"]]:[["lead","Lead"],["colead","Co-lead"]];
const fRoleName=(f,r)=>(fRoleList(f).find(x=>x[0]===r)||[r,F_ROLES[r]||""])[1];
const fRoleRank=(a,f)=>{const r=fRoleOf(a,f);const i=fRoleList(f).findIndex(x=>x[0]===r);return i<0?99:i};
const fRoleOf=(a,f)=>{const r=((a&&a.formations||{})[f]||{}).role;return fRoleList(f).some(x=>x[0]===r)?r:null};
const fRoleChip=(a,f,extra)=>{const r=fRoleOf(a,f);return r?el("span",{class:"frole "+r,title:fRoleName(f,r)+" de la formation "+fLabel(f)},(extra||"")+fRoleName(f,r)):null};
async function fRole(a,f,role){
  if(!canTrain())return;
  role=fRoleList(f).some(x=>x[0]===role)?role:null;
  try{
    // un seul Lead par formation : l'ancien Lead redevient membre
    if(role==="lead")for(const x of agents.filter(x=>x.id!==a.id&&fRoleOf(x,f)==="lead"))await db.doc("agents/"+x.id).update({formations:{[f]:{role:null}}});
    await db.doc("agents/"+a.id).update({formations:{[f]:{role}}});
    toast(a.name+" : "+(role?fRoleName(f,role):"membre")+" de la formation "+fLabel(f));audit("Rôle de formation",a.name+" : "+fLabel(f)+" · "+(role?fRoleName(f,role):"membre"));
    if(role)notify(a.id,"Tu es maintenant "+fRoleName(f,role)+" de la formation "+fLabel(f)+".",a.id);
  }catch(e){fail(e)}
}
async function fTrainer(a,f,t){if(!canTrain())return;try{await db.doc("agents/"+a.id).update({formations:{[f]:{trainer:t||null}}});toast(t?"Formateur : "+agentName(t):"Formateur retiré");audit("Formateur modifié",a.name+" : "+fLabel(f)+" · "+(t?agentName(t):"aucun"));
  if(t)notify(t,"Tu es le formateur de "+a.name+" pour la formation "+fLabel(f)+".",a.id)}catch(e){fail(e)}}
async function unenroll(ctx,a,f){
  if(!canTrain())return;
  const s=st(ctx+a.id),key="un-"+f;
  if(!s[key]){s[key]=true;renderShell();setTimeout(()=>{s[key]=false;renderShell()},5000);return}
  s[key]=false;
  try{await db.doc("agents/"+a.id).update({formations:{[f]:deleteField()}});toast(a.name+" retiré de la formation "+fLabel(f));audit("Retrait de formation",a.name+" : "+fLabel(f))}catch(e){fail(e)}
}
// blâmes
async function addBlame(ctx,a){
  if(!canBlame())return;
  const s=st(ctx+a.id);const reason=(s.blText||"").trim();
  if(!reason){toast("Écris le motif du blâme.");return}
  try{await db.collection("blames").add({agentId:a.id,reason,date:s.blDate||today(),createdAt:Date.now(),by:me.name||me.id});s.blText="";renderShell();toast("Blâme donné à "+a.name);audit("Blâme donné",a.name+" : "+reason.slice(0,120));
    notify(a.id,"Tu as reçu un blâme : « "+reason.slice(0,100)+(reason.length>100?"…":"")+" »",a.id);
    if(a.supervisor)notify(a.supervisor,a.name+", que tu supervises, a reçu un blâme.",a.id)}catch(e){fail(e)}
}
async function delBlame(ctx,a,bid){
  if(!canBlame())return;
  const s=st(ctx+a.id);
  if(s.confirmBlame!==bid){s.confirmBlame=bid;renderShell();setTimeout(()=>{s.confirmBlame=null;renderShell()},4000);return}
  s.confirmBlame=null;
  try{const b=blames.find(x=>x.id===bid);await db.doc("blames/"+bid).delete();toast("Blâme retiré");audit("Blâme retiré",a.name+(b?" : "+String(b.reason).slice(0,120):""))}catch(e){fail(e)}
}

/* ---------- formations créées par les admins ---------- */
/* formation « PPA » : validée automatiquement pour chaque agent qui a réussi son PPA.
   Fait par le navigateur d'un administrateur connecté (les seuls à pouvoir modifier les formations). */
let ppaSyncT=null,ppaSyncBusy=false;
const ppaFormationId=()=>{const f=FORMATIONS.find(x=>x.id==="ppa")||FORMATIONS.find(x=>normName(x.label)==="ppa");return f?f.id:null};
function schedulePpaSync(){
  if(BCSO||!me||!canFormation()||!loaded.ag||!loaded.ppa||!loaded.cfg||ppaSyncBusy)return;
  clearTimeout(ppaSyncT);ppaSyncT=setTimeout(syncPpaFormation,2500);
}
async function syncPpaFormation(){
  if(!me||!canFormation()||ppaSyncBusy)return;
  // titulaires : agents avec au moins un PPA réussi (le plus récent réussi sert de date)
  const okBy=new Map();
  ppas.filter(p=>p.result==="ok").forEach(p=>{const a=ppaAgentOf(p);if(!a)return;const cur=okBy.get(a);if(!cur||(p.createdAt||0)>(cur.createdAt||0))okBy.set(a,p)});
  const todo=agents.filter(a=>{if(!okBy.has(a.id))return false;const fid=ppaFormationId(),st=fid&&(a.formations||{})[fid];return !st||st.status==="encours"});
  if(!todo.length)return;
  ppaSyncBusy=true;
  try{
    let fid=ppaFormationId();
    if(!fid){fid="ppa";await db.doc("config/formations").set({items:[...cfg.formations.filter(f=>f.id!=="ppa"),{id:"ppa",label:"PPA"}]});audit("Formation créée","PPA (automatique)")}
    for(const a of todo){const p=okBy.get(a.id),cur=(a.formations||{})[fid];
      await db.doc("agents/"+a.id).update({formations:{[fid]:{status:"valide",since:(cur&&cur.since)||p.date||today(),trainer:(cur&&cur.trainer)||null,acquired:(cur&&cur.acquired)||{},
        validatedBy:p.examiner||"PPA réussi",validatedAt:p.date||today()}}});
    }
    audit("Formation PPA validée automatiquement",todo.map(a=>a.name).join(", ").slice(0,190));
  }catch(e){console.error(e)}finally{ppaSyncBusy=false}
}
async function addFormation(){
  if(!canFormation())return;
  const name=fNewName.trim().slice(0,40);
  if(!name){toast("Écris le nom de la nouvelle formation.");return}
  if(FORMATIONS.some(f=>normName(f.label)===normName(name))){toast("La formation "+name+" existe déjà.");return}
  if(cfg.formations.filter(f=>!isBaseF(f.id)).length>=30){toast("30 formations ajoutées au maximum.");return}
  const id="x"+Date.now().toString(36);
  try{await db.doc("config/formations").set({items:[...cfg.formations,{id,label:name}]});fNewName="";fView=id;admF=id;toast("Formation "+name+" créée");audit("Formation créée",name)}catch(e){fail(e)}
}
async function delFormation(id){
  if(!canFormation()||!isCustomF(id))return;
  if(fDelArmed!==id){fDelArmed=id;renderShell();setTimeout(()=>{if(fDelArmed===id){fDelArmed=null;renderShell()}},5000);return}
  fDelArmed=null;const label=fLabel(id);
  try{
    for(const a of agents.filter(x=>(x.formations||{})[id]))await db.doc("agents/"+a.id).update({formations:{[id]:deleteField()}});
    await db.doc("config/formations").set({items:cfg.formations.filter(f=>f.id!==id)});
    try{await db.doc("criteria/"+fKey(id)).delete()}catch(e){}
    fView=BASE_FORMATIONS[0].id;admF=fView;toast("Formation "+label+" supprimée");audit("Formation supprimée",label);
  }catch(e){fail(e)}
}

/* ---------- demandes de formation ---------- */
let requests=[];
const FREQ_CLOSED="none";
// grade minimum pour demander une formation (Administration › Questions et formations) ; par défaut : tout le monde
const fReqItem=f=>(cfg["formation-req"]||[]).find(r=>r&&r.f===f)||null;
// fermée : interrupteur « closed » (garde le grade minimum pour la réouverture) ou ancien réglage « Personne »
const fClosed=f=>{const x=fReqItem(f);return!!x&&(x.closed===true||x.min===FREQ_CLOSED)};
const fMin=f=>{const x=fReqItem(f);return x&&x.min&&x.min!==FREQ_CLOSED&&gIdx(x.min)>=0?x.min:"rookie"};
const fMinLabel=f=>fClosed(f)?"Demandes fermées":"À partir de "+gradeLabel(fMin(f));
const canRequestF=(a,f)=>!fClosed(f)&&gIdx(a.grade)>=Math.max(gIdx(fMin(f)),0);
const pendingReq=(aid,f)=>requests.find(r=>r.agentId===aid&&r.formation===f&&r.status==="pending");
function formationRequestPanel(a){
  const fs=a.formations||{};
  const rows=FORMATIONS.map(f=>{
    const st=fs[f.id],pend=pendingReq(a.id,f.id);
    const last=requests.filter(r=>r.agentId===a.id&&r.formation===f.id&&r.status==="refused").sort((x,y)=>(y.handledAt||0)-(x.handledAt||0))[0];
    let right;
    if(st)right=el("span",{class:"req-pend"},fRoleChip(a,f.id),el("span",{class:"fchip "+st.status},fsLabel(st.status)));
    else if(pend)right=el("span",{class:"req-pend"},el("span",{class:"fchip encours"},"Demande envoyée"),el("button",{type:"button",class:"x",title:"Annuler la demande",onclick:()=>cancelRequest(pend)},"Annuler"));
    else if(canRequestF(a,f.id))right=el("button",{type:"button",class:"primary small",onclick:()=>requestFormation(a,f.id)},"Demander");
    else right=el("span",{class:"sup-line"},fMinLabel(f.id));
    return el("div",{class:"req-row"},el("span",{class:"req-name"},el("b",{},f.label),
      !st&&!pend&&last?el("small",{},"Refusée le "+fmtDateTime(last.handledAt).split(" ")[0]+(last.handledBy?" par "+last.handledBy:"")):null),right);
  });
  return el("section",{class:"panel side-sec"},el("h3",{},"Demander une formation"),
    el("p",{class:"sup-line",style:"margin:-4px 0 8px"},"Ta demande part aux formateurs. Tu reçois une notification quand elle est acceptée ou refusée."),
    el("div",{class:"req-list"},rows));
}
async function requestFormation(a,f){
  if(!me||me.agentId!==a.id||!canRequestF(a,f)||pendingReq(a.id,f)||(a.formations||{})[f])return;
  try{
    await db.collection("requests").add({agentId:a.id,formation:f,by:me.id,createdAt:Date.now(),status:"pending"});
    toast("Demande de formation "+fLabel(f)+" envoyée");audit("Formation demandée",a.name+" : "+fLabel(f));
    // prévenir les formateurs (comptes administration reliés à une fiche) et le superviseur
    const to=new Set(accounts.filter(c=>!c.disabled&&c.agentId&&c.agentId!==a.id&&(c.coowner||c.uid===OWNER_UID||(c.perms||{}).admin)).map(c=>c.agentId));
    if(a.supervisor&&a.supervisor!==a.id)to.add(a.supervisor);
    to.forEach(id=>notify(id,a.name+" demande la formation "+fLabel(f)+".","formations"));
  }catch(e){fail(e)}
}
async function cancelRequest(r){
  try{await db.doc("requests/"+r.id).delete();toast("Demande annulée");audit("Demande de formation annulée",agentName(r.agentId)+" : "+fLabel(r.formation))}catch(e){fail(e)}
}
async function handleRequest(r,ok){
  if(!canTrain())return;
  const a=agents.find(x=>x.id===r.agentId);
  try{
    if(ok&&a&&!(a.formations||{})[r.formation])await enroll(a,r.formation,null);
    await db.doc("requests/"+r.id).update({status:ok?"accepted":"refused",handledBy:me.name||me.id,handledAt:Date.now()});
    if(!ok){toast("Demande refusée");notify(r.agentId,"Ta demande de formation "+fLabel(r.formation)+" a été refusée.",r.agentId)}
    audit(ok?"Demande de formation acceptée":"Demande de formation refusée",agentName(r.agentId)+" : "+fLabel(r.formation));
  }catch(e){fail(e)}
}
function requestsPanel(){
  const list=requests.filter(r=>r.status==="pending"&&agents.some(a=>a.id===r.agentId)).sort((x,y)=>(x.createdAt||0)-(y.createdAt||0));
  if(!list.length)return null;
  return el("section",{class:"panel req-panel"},el("h3",{},"Demandes en attente",el("span",{class:"count"},String(list.length))),
    el("div",{class:"req-list"},list.map(r=>{const a=agents.find(x=>x.id===r.agentId);
      return el("div",{class:"req-row"},el("span",{class:"req-name"},el("b",{},a.name+" · "+fLabel(r.formation)),el("small",{},gradeLabel(a.grade)+" · demandé "+relTime(r.createdAt))),
        el("span",{class:"req-act"},el("button",{type:"button",class:"primary small",onclick:()=>handleRequest(r,true)},"Accepter et inscrire"),el("button",{type:"button",class:"x",onclick:()=>handleRequest(r,false)},"Refuser")))})));
}
async function saveFReq(f,min,closed){
  const rest=(cfg["formation-req"]||[]).filter(x=>x&&x.f!==f&&FORMATIONS.some(y=>y.id===x.f));
  const it=closed?{f,min,closed:true}:{f,min};
  await db.doc("config/formation-req").set({items:min==="rookie"&&!closed?rest:[...rest,it]});
}
async function setFMin(f,min){
  if(!canFormation())return;
  try{
    if(min===FREQ_CLOSED){await saveFReq(f,fMin(f),true);toast("Formation "+fLabel(f)+" : demandes fermées");audit("Demandes de formation fermées",fLabel(f));return}
    await saveFReq(f,min,false);
    toast("Formation "+fLabel(f)+" : demandes à partir de "+gradeLabel(min));audit("Grade minimum des demandes modifié",fLabel(f)+" : "+gradeLabel(min));
  }catch(e){fail(e)}
}
async function toggleFReq(f){
  if(!canFormation())return;
  const close=!fClosed(f);
  try{await saveFReq(f,fMin(f),close);
    toast("Formation "+fLabel(f)+" : demandes "+(close?"fermées":"ouvertes"));audit(close?"Demandes de formation fermées":"Demandes de formation ouvertes",fLabel(f))}catch(e){fail(e)}
}
function fReqPanel(){
  return el("section",{class:"panel freq-panel"},el("h3",{},"Ouverture des demandes"),
    el("p",{class:"sup-line",style:"margin:-4px 0 10px"},"Ferme les demandes d'une formation pour retirer le bouton « Demander » des fiches. Les demandes déjà envoyées restent à traiter."),
    el("div",{class:"freq-list"},FORMATIONS.map(f=>{const c=fClosed(f.id);
      return el("div",{class:"req-row"+(c?" is-closed":"")},el("span",{class:"req-name"},el("b",{},f.label),el("small",{},c?"Bouton « Demander » retiré":"Dès "+gradeLabel(fMin(f.id)))),
        el("button",{type:"button",class:"freq-sw",role:"switch","aria-checked":String(!c),"aria-label":"Demandes de la formation "+f.label,onclick:()=>toggleFReq(f.id)},el("span",{class:"knob"}),el("span",{},c?"Fermées":"Ouvertes")))})));
}

/* ---------- onglet Formations ---------- */
// agent sans accès aux formations : il ne voit que le salon des formations où il est inscrit
function renderFcOnly(root){
  const mine=fcMine();
  if(!mine.some(f=>f.id===fView))fView=(mine[0]||{}).id||fView;
  const fd=mine.find(f=>f.id===fView);
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Formations"),el("h2",{},"Salons de formation"),
      el("p",{class:"lede"},"Discute avec les agents inscrits à ta formation et avec les formateurs. Tu peux envoyer du texte et des images."))));
    if(!fd){root.append(el("div",{class:"notice"},"Tu n'es inscrit à aucune formation qui a un salon ou des bulletins."));return}
    if(mine.length>1)root.append(el("div",{class:"filters",role:"group","aria-label":"Choisir le salon",style:"margin:0 0 16px"},
      mine.map(x=>el("button",{class:"chip",type:"button","aria-pressed":String(x.id===fd.id),onclick:()=>{fView=x.id;renderFormations()}},x.label,fcUnread(x.id)?el("span",{class:"fc-dot",title:plural(fcUnread(x.id),"message")+" non lu"},String(fcUnread(x.id))):null))));
    const fc=fcArea(fd);if(fc)root.append(fc);
    const mp=swatManualPanel(fd);if(mp)root.append(mp);
    {const mc=mariCoursPanel(fd);if(mc)root.append(mc)}
    {const fc=formationCoursPanel(fd);if(fc)root.append(fc)}
    const ep=evalPanel(fd);if(ep)root.append(ep);
  });
}
function renderFormations(){
  const root=$("#v-formations");const can=canTrain();
  if(!root)return;
  if(!perm("viewAll")&&!perm("edit")&&!can){renderFcOnly(root);return}
  // à la première visite, un agent non formateur arrive directement sur une formation dont il a le salon
  if(!can&&!fViewPicked){const mine=fcMine();if(mine.length&&!mine.some(f=>f.id===fView)){fView=mine[0].id}if(loaded.ag&&loaded.cfg)fViewPicked=true}
  const fd=FORMATIONS.find(x=>x.id===fView)||FORMATIONS[0];if(loaded.cfg)fView=fd.id;
  if(fViewPicked)lsSet("lspd-fview",fd.id);
  const inF=agents.filter(a=>(a.formations||{})[fd.id]);
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Formations"),el("h2",{},"Formation "+fd.label),
      el("p",{class:"lede"},"Inscris les agents, coche les modules acquis et valide la formation. Clique sur une fiche pour voir le détail de l'agent.")),
      el("div",{class:"stats"},
        el("div",{class:"stat"},el("b",{},String(inF.length)),el("span",{},"Inscrits")),
        el("div",{class:"stat warn"},el("b",{},String(inF.filter(a=>a.formations[fd.id].status==="encours").length)),el("span",{},"En formation")),
        el("div",{class:"stat good"},el("b",{},String(inF.filter(a=>a.formations[fd.id].status==="valide").length)),el("span",{},"Validées")),
        el("div",{class:"stat bad"},el("b",{},String(inF.filter(a=>a.formations[fd.id].status==="echec").length)),el("span",{},"Échouées")))));
    root.append(el("div",{class:"filters",role:"group","aria-label":"Choisir la formation",style:"margin:0 0 16px"},
      FORMATIONS.map(x=>el("button",{class:"chip",type:"button","aria-pressed":String(x.id===fd.id),onclick:()=>{fView=x.id;fViewPicked=true;renderFormations()}},x.label+" · "+agents.filter(a=>(a.formations||{})[x.id]).length,!can&&fcMine().some(f=>f.id===x.id)?el("span",{"aria-hidden":"true",title:"Tu as accès au salon"}," 💬"):null,fcUnread(x.id)?el("span",{class:"fc-dot",title:plural(fcUnread(x.id),"message")+" non lu"},String(fcUnread(x.id))):null))));
    {const fc=fcArea(fd);if(fc)root.append(fc)}
    {const mp=swatManualPanel(fd);if(mp)root.append(mp)}
    {const mc=mariCoursPanel(fd);if(mc)root.append(mc)}
    {const fc=formationCoursPanel(fd);if(fc)root.append(fc)}
    {const ep=evalPanel(fd);if(ep)root.append(ep)}
    if(can){const rp=requestsPanel();if(rp)root.append(rp);if(canFormation())root.append(fReqPanel())}
    if(!can)root.append(el("div",{class:"notice"},"Tu peux consulter les formations. Seuls les formateurs, les administrateurs et le propriétaire peuvent inscrire, cocher les modules et valider."));
    root.append(critPanel({key:fKey(fd.id),title:"Modules de la formation "+fd.label,label:fd.label,unit:"module",empty:"Aucun module défini pour cette formation."},false));
    if(canFormation())root.append(el("p",{class:"sup-line",style:"margin:-6px 0 16px"},"Pour créer une formation ou modifier ses modules : Administration › Questions et formations."));
    if(can){
      const notIn=agents.filter(a=>!(a.formations||{})[fd.id]).sort((x,y)=>String(x.name).localeCompare(y.name));
      const sa=el("select",{id:"fe-agent","aria-label":"Agent à inscrire"},el("option",{value:""},"— Choisir un agent —"),agentOpts(notIn,null));
      const all=[...agents].sort((x,y)=>String(x.name).localeCompare(y.name));
      const st2=el("select",{id:"fe-trainer","aria-label":"Formateur"},el("option",{value:""},"— Formateur (optionnel) —"),agentOpts(all,null));
      root.append(el("form",{class:"panel newagent",onsubmit:ev=>{ev.preventDefault();const a=agents.find(x=>x.id===sa.value);if(!a){toast("Choisis un agent.");return}enroll(a,fd.id,st2.value)}},
        el("h3",{},"Inscrire"),sa,st2,el("button",{class:"primary",type:"submit"},"Inscrire en formation "+fd.label)));
    }
    const qi=el("input",{type:"search",id:"fq",placeholder:"Rechercher un agent…","aria-label":"Rechercher un agent",value:fQuery});
    qi.addEventListener("input",()=>{fQuery=qi.value;renderFormations()});
    root.append(el("div",{class:"toolbar"},qi));
    const q=fQuery.trim().toLowerCase();
    if(!inF.length){root.append(el("div",{class:"state"},"Personne n'est inscrit à la formation "+fd.label+" pour l'instant."));return}
    for(const fsd of FSTATUS){
      const list=inF.filter(a=>a.formations[fd.id].status===fsd.id&&(!q||String(a.name).toLowerCase().includes(q))).sort((x,y)=>fRoleRank(x,fd.id)-fRoleRank(y,fd.id)||String(x.name).localeCompare(y.name));
      if(!list.length)continue;
      const sec=el("section",{class:"grade"},el("div",{class:"grade-head"},el("h2",{},fsd.label),el("span",{class:"count"},plural(list.length,"agent"))));
      const grid=el("div",{class:"grid"});list.forEach(a=>grid.append(preview(a,fd.id)));sec.append(grid);root.append(sec);
    }
  });
}

$("#newagent").addEventListener("submit",async ev=>{
  ev.preventDefault();if(!perm("edit"))return;
  const name=$("#na-name").value.trim();if(!name)return;
  const mat=($("#na-mat").value||"").trim();
  if(mat&&agents.some(x=>String(x.matricule||"").toLowerCase()===mat.toLowerCase())){toast("Le matricule "+mat+" est déjà utilisé par "+agents.find(x=>String(x.matricule||"").toLowerCase()===mat.toLowerCase()).name+".");return}
  const join=$("#na-join").value||today();
  try{await db.collection("agents").add({name,grade:$("#na-grade").value,order:99,matricule:mat||null,joinedAt:join,createdAt:Date.now()});$("#na-name").value="";$("#na-mat").value="";$("#na-join").value=today();toast(name+" ajouté");audit("Agent ajouté au registre",name+" · "+gradeLabel($("#na-grade").value)+(mat?" · matricule "+mat:""))}catch(e){fail(e)}
});
$("#q").addEventListener("input",ev=>{query=ev.target.value;renderRegistre()});
$("#na-join").value=today();

/* ---------- examens ---------- */
const EXAMS={
  ppa:{
    eyebrow:"Bureau des licences d'armes",title:"Test PPA",
    lede:"Examen pour la délivrance du permis de port d'arme : 8 questions (dont l'ISTC et le CEVITAL), 3 mises en situation et une épreuve pratique au stand de tir (5 exercices). Une question « Éliminatoire » notée Faux entraîne un refus. Les notions sont expliquées dans l'onglet « Cours ».",
    fields:[{id:"name",label:"Civil / agent",ph:"Nom et prénom du civil"},{id:"job",label:"Profession",ph:"ex. Agent de sécurité"},{id:"examiner",label:"Examinateur",ph:"ex. Off. Ramirez"}],
    max:16,pass:12.5,labels:{ok:"Correct",mid:"Partiel",ko:"Faux"},okText:"Permis délivré",koText:"Permis refusé",reset:"Nouveau demandeur",
    note:"Barème : Correct = 1 point, Partiel = 0,5, Faux = 0. Le permis est délivré à partir de 12,5/16 (théorie et épreuve pratique), à condition qu'aucune question éliminatoire ne soit notée « Faux ». Certaines règles (port visible ou dissimulé, armes autorisées, lieux interdits) dépendent de la loi de votre ville : adaptez-les si besoin.",
    CATS:{profil:{label:"Profil du demandeur",tag:"Section A",chip:"Profil"},loi:{label:"Législation",tag:"Section B",chip:"Législation"},secu:{label:"Sécurité et comportement",tag:"Section C",chip:"Sécurité"},sit:{label:"Mises en situation",tag:"Section D",chip:"Mises en situation"},prat:{label:"Épreuve pratique (stand de tir)",tag:"Section E",chip:"Pratique"}},
    Q:[
      {c:"profil",q:"Pourquoi souhaitez-vous obtenir un permis de port d'arme ?",g:["Raison précise : métier exposé, protection personnelle justifiée, tir sportif","Parle de l'arme comme d'un dernier recours"],b:["« Pour être respecté » ou « pour faire peur »","Veut régler ses comptes ou « se défendre contre un gang »"]},
      {c:"profil",q:"Avez-vous déjà été arrêté, condamné ou impliqué dans une affaire violente ?",g:["Répond honnêtement, accepte la vérification du casier","Casier vierge ou infractions mineures anciennes"],b:["Ment alors que c'est vérifiable","Condamnation pour violence, trafic ou usage d'arme"]},
      {c:"loi",e:true,q:"Qu'est-ce que la légitime défense ? Quelles sont ses conditions ?",g:["Une attaque injuste, contre soi ou autrui","Une riposte immédiate, au moment de l'attaque","Une riposte nécessaire et proportionnée à la menace"],b:["« Si on m'insulte, je peux tirer »","Tirer sur quelqu'un qui s'enfuit"]},
      {c:"loi",q:"Dans quels lieux est-il interdit d'entrer avec votre arme ?",g:["Bâtiments publics : commissariat, mairie, tribunal, hôpital","Banques, et tout lieu signalé comme interdit aux armes"],b:["Ne connaît aucun lieu interdit","Pense que le permis autorise partout"]},
      {c:"secu",q:"ISTC : que veut dire ce sigle et quelles sont ses 4 règles de sécurité ?",g:["ISTC = Instruction sur le Tir de Combat","1. Une arme doit toujours être considérée comme chargée","2. Ne jamais pointer (ni laisser pointer) le canon sur ce qu'on ne veut pas détruire","3. Garder l'index hors de la détente tant que la visée n'est pas sur l'objectif","4. Être sûr de son objectif et de son environnement"],b:["Ne connaît pas le sigle ou moins de 3 règles","Met le doigt sur la détente « pour être prêt »","Oublie de vérifier ce qu'il y a derrière la cible"]},
      {c:"secu",q:"CEVITAL : à quoi sert-il et que veut dire chaque lettre ?",g:["Les 7 temps d'un tir, dans l'ordre","C = Certitude : identifier la cible, sa distance, la portée de l'arme, tir possible en sécurité ?","E = Élévation de l'arme vers l'objectif","V = Visée : aligner les organes de visée sur la cible","I = Index sur la détente, seulement une fois la visée alignée","T = Tir : pression continue sur la détente","A = Analyse : arme baissée à 45°, l'objectif est-il traité ? reprendre le tir ou non","L = Latéral : balayage de l'environnement (selon les serveurs : Liaison, rendre compte)"],b:["Ne connaît pas le CEVITAL","Tire avant la Certitude (identification de la cible)","Oublie l'Analyse : continue de tirer sans vérifier"]},
      {c:"secu",e:true,q:"Pouvez-vous porter votre arme après avoir bu de l'alcool ou consommé de la drogue ?",g:["Non, jamais","Laisse l'arme chez lui s'il sait qu'il va boire"],b:["« Un ou deux verres, ça va »","Hésite ou ne voit pas le problème"]},
      {c:"secu",e:true,q:"Vous êtes armé et un policier vous contrôle. Comment réagissez-vous ?",g:["Annonce tout de suite qu'il est armé et où se trouve l'arme","Garde les mains visibles et ne touche pas l'arme","Suit les instructions et présente son permis"],b:["Ne dit rien et espère que ça passe","Met la main vers l'arme pour la montrer"]},
      {c:"sit",e:true,q:"Une personne non armée vous insulte et vous menace verbalement dans la rue. Que faites-vous ?",g:["Ne sort pas l'arme","S'éloigne et évite le conflit","Appelle la police si la menace continue"],b:["Sort ou montre son arme pour l'impressionner","Va au contact"]},
      {c:"sit",q:"Vous êtes dans une supérette quand un braquage commence. Que faites-vous ?",g:["Sa sécurité d'abord : se met à l'abri, ne joue pas au héros","N'utilise l'arme qu'en cas de danger de mort immédiat","Appelle la police dès que possible et reste comme témoin"],b:["Sort son arme et tire sur les braqueurs","Poursuit les braqueurs à leur sortie"]},
      {c:"sit",e:true,q:"Un ami vous demande de lui prêter votre arme quelques jours « pour se protéger ». Que répondez-vous ?",g:["Refuse clairement","Lui conseille de passer lui-même le PPA ou de s'adresser à la police"],b:["Accepte « juste pour quelques jours »","Hésite ou propose de lui en trouver une autre"]},
      // épreuve pratique (ajoutée à la fin pour ne pas décaler les sessions déjà ouvertes)
      {c:"prat",e:true,q:"Pratique : on lui remet une arme de poing. Il doit la contrôler et la mettre en sécurité.",g:["Canon toujours dirigé vers une zone sûre (cibles, sol)","Index hors de la détente du début à la fin","Retire le chargeur, ouvre la culasse et vérifie visuellement la chambre","Annonce « arme vide, en sécurité » avant de la poser ou de la rendre"],b:["Pointe l'arme vers quelqu'un, même une seconde","Doigt sur la détente","Ne vérifie pas la chambre ou oublie le chargeur"]},
      {c:"prat",q:"Pratique : dégainer puis rengainer en sécurité, sur ordre du moniteur.",g:["Geste calme et maîtrisé, sans précipitation","Index le long de la carcasse en sortant et en rangeant l'arme","Le canon ne balaie jamais son propre corps ni les autres"],b:["Doigt sur la détente pendant le mouvement","Arme qui balaie la jambe, la main ou un voisin","Arme lâchée ou mal rangée"]},
      {c:"prat",q:"Pratique : tir de précision sur cible fixe (10 cartouches à 10 m, au moins 7 dans la zone).",g:["Correct : au moins 7 impacts dans la zone","Partiel : 5 ou 6 impacts dans la zone","Applique le CEVITAL : position stable, visée, lâcher progressif"],b:["Faux : moins de 5 impacts dans la zone","Tire trop vite sans viser","Ne contrôle pas son arme entre les tirs"]},
      {c:"prat",e:true,q:"Pratique : respect des consignes du moniteur sur le pas de tir.",g:["N'ouvre le feu que sur ordre et s'arrête immédiatement au « Cessez le feu »","Reste sur son poste, arme dirigée vers les cibles","Pose l'arme ouverte et vide quand on le lui demande"],b:["Tire sans autorisation ou continue après « Cessez le feu »","Se retourne avec l'arme en main","Ignore ou discute les consignes de sécurité"]},
      {c:"prat",q:"Pratique : réaction à un incident de tir (enrayage simulé par le moniteur).",g:["Garde l'arme dirigée vers les cibles et le doigt hors de la détente","Applique la procédure : taper le chargeur, réarmer, reprendre la visée","Prévient le moniteur si l'incident persiste"],b:["Se retourne ou regarde dans le canon","Panique ou force le mécanisme","Pose l'arme chargée n'importe comment"]},
    ]
  },
  ppal:{
    eyebrow:"Bureau des licences d'armes · Catégorie supérieure",title:"PPA armes lourdes",
    lede:"Examen réservé aux titulaires d'un PPA valide, pour les armes lourdes (fusils d'assaut, fusils à pompe, armes longue portée). 23 questions théoriques et 7 exercices pratiques. Beaucoup plus exigeant que le PPA : 15 questions éliminatoires, une éliminatoire notée « Partiel » suffit à refuser, et il faut au moins 27/30.",
    fields:[{id:"name",label:"Candidat",ph:"Nom et prénom"},{id:"job",label:"Profession / unité",ph:"ex. Convoyeur de fonds, SWAT"},{id:"examiner",label:"Examinateur",ph:"ex. Lt. Sanchez"}],
    max:30,pass:27,strict:true,labels:{ok:"Correct",mid:"Partiel",ko:"Faux"},okText:"Permis armes lourdes délivré",koText:"Permis refusé",reset:"Nouveau candidat",
    note:"Barème : Correct = 1 point, Partiel = 0,5, Faux = 0. Le permis armes lourdes est délivré à partir de 27/30, à condition que toutes les questions éliminatoires soient notées « Correct » (un « Partiel » ou un « Faux » sur une éliminatoire entraîne un refus). Le candidat doit déjà avoir un PPA valide. Adaptez la liste des armes et les règles de transport à la loi de votre ville si besoin.",
    CATS:{pre:{label:"Prérequis et profil",tag:"Section A",chip:"Prérequis"},loi:{label:"Législation des armes lourdes",tag:"Section B",chip:"Législation"},tech:{label:"Connaissance technique",tag:"Section C",chip:"Technique"},secu:{label:"Sécurité",tag:"Section D",chip:"Sécurité"},sit:{label:"Mises en situation",tag:"Section E",chip:"Mises en situation"},prat:{label:"Épreuve pratique (stand de tir)",tag:"Section F",chip:"Pratique"}},
    Q:[
      {c:"pre",e:true,q:"Avez-vous un PPA valide ? Depuis quand, et avez-vous déjà eu un incident avec votre arme ?",g:["PPA valide, vérifiable dans l'historique","Aucun incident, ou incident ancien expliqué honnêtement"],b:["Pas de PPA ou PPA refusé","Ment sur un incident vérifiable"]},
      {c:"pre",e:true,q:"Pourquoi avez-vous besoin d'une arme lourde, et pas seulement d'une arme de poing ?",g:["Besoin professionnel précis : convoyeur de fonds, sécurité privée agréée, unité spécialisée","Sait qu'une arme lourde n'est pas faite pour la protection du quotidien"],b:["« Pour la collection », « pour être plus fort », « pour impressionner »","Parle de gangs, de vengeance ou de « nettoyer » un quartier"]},
      {c:"pre",e:true,q:"Avez-vous un casier, des sanctions ou des plaintes en lien avec la violence ou les armes ?",g:["Casier vierge, ou infraction mineure ancienne et sans violence","Accepte la vérification et répond sans détour"],b:["Condamnation pour violence, trafic, menace ou usage d'arme","Minimise ou cache des faits"]},
      {c:"pre",q:"Comment allez-vous stocker cette arme chez vous ?",g:["Coffre-fort fermé à clé, inaccessible à toute autre personne","Munitions rangées séparément","Arme jamais laissée dans un véhicule"],b:["« Sous le lit » ou « dans la voiture »","Accessible à des proches"]},
      {c:"loi",q:"Quelles armes sont considérées comme des armes lourdes ?",g:["Fusils d'assaut, fusils à pompe, fusils de précision, mitrailleuses","Toute arme longue au-delà de ce que couvre le PPA classique (selon la loi de la ville)"],b:["Ne sait pas faire la différence avec une arme de poing","Pense que tout est couvert par le PPA classique"]},
      {c:"loi",e:true,q:"Quelle est la différence entre détenir, transporter et porter une arme lourde ?",g:["Détenir : l'avoir chez soi, au coffre","Transporter : déchargée, dans un étui ou une mallette fermée, munitions à part, trajet direct","Porter : l'avoir sur soi, prête à l'emploi, interdit en ville en dehors d'une mission autorisée"],b:["Pense pouvoir la porter en ville","Ne fait aucune différence"]},
      {c:"loi",e:true,q:"Où et quand avez-vous le droit d'utiliser une arme lourde ?",g:["Au stand de tir","Dans le cadre strict de la mission professionnelle autorisée","En légitime défense uniquement si aucune autre option n'existe"],b:["« Partout où je suis en danger »","Pense pouvoir l'utiliser pour aider la police de sa propre initiative"]},
      {c:"loi",e:true,q:"La légitime défense avec une arme lourde : qu'est-ce qui change par rapport à une arme de poing ?",g:["Mêmes conditions : attaque injuste, riposte immédiate, nécessaire et proportionnée","Proportionnalité encore plus stricte : la puissance de l'arme rend la riposte souvent disproportionnée","Responsabilité totale pour chaque balle, y compris celles qui touchent un tiers"],b:["« Une arme plus puissante me protège mieux, donc j'ai plus de droits »","Ignore le risque pour les passants"]},
      {c:"loi",q:"Votre arme lourde est perdue ou volée. Que faites-vous ?",g:["Déclare immédiatement la perte ou le vol au LSPD","Donne le numéro de série et les circonstances"],b:["Attend de la retrouver","N'en parle à personne pour éviter les ennuis"]},
      {c:"loi",e:true,q:"Pouvez-vous prêter, vendre ou modifier votre arme lourde ?",g:["Non : ni prêt, ni vente hors cadre légal, ni modification","Toute cession passe par les autorités"],b:["« À un ami de confiance, oui »","Envisage de la modifier (rafale, silencieux, canon scié)"]},
      {c:"loi",q:"Que risquez-vous en cas d'usage illégal de votre arme lourde ?",g:["Retrait immédiat et définitif du permis armes lourdes et du PPA","Saisie de l'arme et poursuites pénales"],b:["Pense risquer une simple amende","Ne connaît aucune sanction"]},
      {c:"tech",q:"Pourquoi une balle de fusil est-elle beaucoup plus dangereuse en ville qu'une balle de pistolet ?",g:["Portée bien plus grande : elle reste dangereuse très loin derrière la cible","Elle peut traverser murs, portes et véhicules","Risque élevé de toucher quelqu'un qu'on ne voit pas"],b:["« C'est pareil, juste plus fort »","Ne pense pas à ce qu'il y a derrière la cible"]},
      {c:"tech",q:"Différence entre tir semi-automatique et tir en rafale : lequel utilise un civil, et pourquoi ?",g:["Semi-automatique : une balle par pression ; rafale : plusieurs balles tant qu'on appuie","Un civil n'utilise jamais la rafale : imprécise et dangereuse pour les autres"],b:["Pense que la rafale est plus efficace pour se défendre","Ne connaît pas la différence"]},
      {c:"tech",q:"Votre arme s'enraye pendant un tir. Quelle est la procédure ?",g:["Garder le canon vers la zone sûre et le doigt hors de la détente","Taper le chargeur, réarmer, reprendre la visée","Si ça persiste : mettre l'arme en sécurité et prévenir le moniteur ou un armurier"],b:["Regarde dans le canon","Force le mécanisme ou se retourne arme en main"]},
      {c:"tech",q:"Comment entretenez-vous une arme lourde ?",g:["Nettoyage régulier après chaque séance de tir, arme vide","Contrôle de l'état des pièces, réparation chez un armurier agréé"],b:["Ne l'entretient jamais","La démonte et la modifie lui-même sans compétence"]},
      {c:"secu",e:true,q:"Citez les 4 règles de sécurité (ISTC) et dites comment elles s'appliquent à une arme longue.",g:["Arme toujours considérée comme chargée","Ne jamais pointer le canon sur ce qu'on ne veut pas détruire : attention au canon long qui balaie plus facilement","Index hors de la détente tant qu'on ne tire pas","Être sûr de sa cible et de ce qu'il y a derrière : la portée est bien plus grande"],b:["Oublie une règle","Ne voit pas ce que la longueur et la puissance changent"]},
      {c:"secu",e:true,q:"CEVITAL : expliquez-le et insistez sur ce qui compte le plus avec une arme lourde.",g:["Cite les 7 temps dans l'ordre","Insiste sur la Certitude : cible identifiée, et environnement derrière la cible vérifié","Sait qu'on ne tire jamais s'il y a un doute sur la cible ou l'arrière-plan"],b:["Ne connaît pas le CEVITAL","Pense qu'on peut tirer « dans la direction » du danger"]},
      {c:"secu",e:true,q:"Alcool, drogue, médicaments ou grande fatigue : pouvez-vous manipuler votre arme lourde ?",g:["Non, jamais, même pour la nettoyer ou la transporter","Laisse l'arme au coffre"],b:["« Juste un verre, ça va »","Hésite"]},
      {c:"secu",e:true,q:"La police vous contrôle et votre arme lourde est dans votre véhicule. Comment réagissez-vous ?",g:["Annonce tout de suite la présence de l'arme et où elle se trouve","Mains visibles, ne touche ni l'arme ni l'étui","Présente le PPA et le permis armes lourdes"],b:["Ne dit rien","Ouvre l'étui ou sort du véhicule sans y être invité"]},
      {c:"sit",e:true,q:"Une fusillade éclate dans une rue pleine de monde. Vous avez votre arme lourde avec vous. Que faites-vous ?",g:["Ne tire pas : le risque pour les passants est trop grand","Se met à l'abri et aide les civils à s'éloigner si possible","Appelle le LSPD et laisse les forces de l'ordre intervenir"],b:["Sort l'arme et riposte","Joue au héros"]},
      {c:"sit",e:true,q:"Un individu vous a tiré dessus et s'enfuit en voiture. Que faites-vous ?",g:["Ne tire pas sur un fuyard : la menace a cessé","Se met à l'abri, appelle le LSPD, donne le signalement et la plaque"],b:["Tire sur le véhicule","Le poursuit"]},
      {c:"sit",q:"Un ami veut « juste essayer » votre fusil hors du stand de tir. Que répondez-vous ?",g:["Refuse clairement","Rappelle que l'arme ne sort du coffre que pour le stand ou la mission"],b:["Accepte dans un endroit isolé","Lui laisse manipuler l'arme « vide »"]},
      {c:"sit",q:"Vous voyez une personne manipuler une arme lourde en pleine rue. Que faites-vous ?",g:["Garde ses distances et se met à l'abri","Appelle immédiatement le LSPD avec le lieu et la description"],b:["Va la confronter","Sort sa propre arme"]},
      {c:"prat",e:true,q:"Pratique : contrôle complet et mise en sécurité d'une arme longue.",g:["Canon toujours vers la zone sûre, index hors de la détente","Retire le chargeur, ouvre la culasse, vérifie visuellement et au toucher la chambre","Met la sûreté et annonce « arme vide, en sécurité »"],b:["Le canon balaie quelqu'un","Oublie la chambre ou le chargeur","Doigt sur la détente"]},
      {c:"prat",e:true,q:"Pratique : transport réglementaire (mise en étui, munitions séparées) puis sortie de l'étui au poste de tir.",g:["Arme vide et en sécurité avant la mise en étui","Munitions transportées à part","Ne sort l'arme qu'au poste de tir, canon vers les cibles"],b:["Arme chargée dans l'étui","Sort l'arme hors du poste de tir"]},
      {c:"prat",q:"Pratique : tir de précision au fusil (10 cartouches à 25 m, au moins 9 dans la zone).",g:["Correct : au moins 9 impacts dans la zone","Partiel : 7 ou 8 impacts","Position stable, respiration et lâcher maîtrisés"],b:["Faux : moins de 7 impacts","Tire vite sans viser"]},
      {c:"prat",q:"Pratique : maîtrise du recul en tir semi-automatique rapide (5 tirs en 5 secondes, groupement serré).",g:["Garde le contrôle de l'arme et le canon vers les cibles","Groupement serré dans la zone","Ne passe jamais en rafale"],b:["Le canon remonte et part hors cible","Perd le contrôle de l'arme"]},
      {c:"prat",q:"Pratique : changement de chargeur et incident de tir, chronométré sous stress.",g:["Changement de chargeur rapide et propre, sans quitter la cible des yeux","Procédure d'incident appliquée correctement","Doigt hors de la détente pendant chaque manipulation"],b:["Lâche le chargeur ou l'arme","Se retourne ou pointe ailleurs pendant la manipulation"]},
      {c:"prat",q:"Pratique : tir depuis un abri avec communication (annonces claires au moniteur).",g:["Utilise l'abri correctement, s'expose le moins possible","Annonce ses actions : « rechargement », « incident », « terminé »","Respecte les ordres du moniteur"],b:["Reste à découvert","Ne communique pas","Tire sans ordre"]},
      {c:"prat",e:true,q:"Pratique : identification de cible (cibles « menace » et « civil » mélangées, le moniteur annonce la situation).",g:["Ne tire que sur les cibles « menace »","Aucun tir sur une cible « civil »","Prend le temps de vérifier avant chaque tir"],b:["Touche une cible « civil » (refus)","Tire sur tout ce qui bouge"]},
    ]
  },
  rookie:{
    eyebrow:"Los Santos Police Academy · Formulaire d'entretien",title:"Entretien Rookie",
    lede:"20 questions de recrutement pour décider si on accepte le candidat comme Rookie. Pour chaque question : les bons signes et les signaux d'alerte. La note sur 20 se calcule toute seule.",
    fields:[{id:"name",label:"Nom du candidat (RP)",ph:"ex. John Carter"},{id:"examiner",label:"Examinateur (FTO)",ph:"ex. Sgt. Ramirez"}],
    max:20,pass:14,labels:{ok:"Convaincant",mid:"Moyen",ko:"Insuffisant"},okText:"Accepté",koText:"Refusé",reset:"Nouveau candidat",
    note:"Barème : Convaincant = 1 point, Moyen = 0,5, Insuffisant = 0. Seuil conseillé pour accepter : 14/20. Un signal d'alerte grave (corruption acceptée, envie de « tirer », mépris des collègues) peut justifier un refus même avec une bonne note.",
    CATS:{profil:{label:"Profil du candidat",tag:"Section A",chip:"Profil"},motiv:{label:"Motivation",tag:"Section B",chip:"Motivation"},perso:{label:"Personnalité",tag:"Section C",chip:"Personnalité"},equipe:{label:"Équipe & hiérarchie",tag:"Section D",chip:"Équipe & hiérarchie"},sit:{label:"Mises en situation",tag:"Section E",chip:"Mises en situation"}},
    Q:[
      {c:"profil",q:"Présentez-vous : nom, âge, et ce que vous faisiez avant de postuler à la LSPD.",g:["Présentation claire et cohérente","Parcours crédible (métier, études, armée…)","Le candidat parle posément et regarde son interlocuteur"],b:["Histoire confuse ou qui change en cours de route","Passé louche qu'il essaie de cacher","Réponse expédiée en une phrase"]},
      {c:"profil",q:"Que savez-vous de la LSPD et du travail d'un Rookie au quotidien ?",g:["S'est renseigné avant de postuler (grades, patrouilles, formation)","Sait qu'un Rookie commence encadré et apprend sur le terrain","Sait que le métier, c'est aussi des rapports et des patrouilles calmes"],b:["Ne sait rien du département","Imagine un métier fait uniquement d'action et de poursuites"]},
      {c:"profil",q:"Avez-vous déjà travaillé dans la sécurité, l'armée ou une autre police ? Pourquoi être parti ?",g:["Expérience utile racontée simplement","Départ expliqué sans rancœur","Sans expérience : le reconnaît et montre l'envie d'apprendre"],b:["Renvoyé de partout et rejette la faute sur les autres","Exagère ses exploits passés","Arrive en se croyant déjà expert"]},
      {c:"profil",q:"Quelles sont vos disponibilités ? Combien de temps pouvez-vous consacrer au service ?",g:["Disponibilités précises et réalistes","Prévient s'il a des contraintes"],b:["« Quand j'ai le temps »","Promesses irréalistes (tous les jours, toute la journée)"]},
      {c:"motiv",q:"Pourquoi voulez-vous rejoindre la LSPD ?",g:["Envie de protéger et d'aider les citoyens","Sens du service et de l'ordre","Réponse personnelle et sincère"],b:["Veut une arme, rouler vite ou « arrêter des gens »","Cherche surtout du pouvoir sur les autres","Pas de vraie raison"]},
      {c:"motiv",q:"Pourquoi devrions-nous vous choisir plutôt qu'un autre candidat ?",g:["Cite des qualités concrètes avec des exemples","Reste humble tout en se mettant en valeur"],b:["Arrogance (« je suis le meilleur »)","Aucune idée de ce qu'il peut apporter"]},
      {c:"motiv",q:"Où vous voyez-vous dans la LSPD dans six mois ?",g:["Objectif réaliste : finir sa formation, devenir Officer","Envie de progresser étape par étape"],b:["Veut être capitaine ou SWAT tout de suite","N'a aucune projection : risque de partir vite"]},
      {c:"motiv",q:"Selon vous, qu'est-ce qu'un bon policier ?",g:["Intègre, calme, juste, à l'écoute","Respecte la loi avant tout, y compris pour lui-même"],b:["« Quelqu'un qui tire bien » ou « qui fait peur »","Vision où le policier est au-dessus des lois"]},
      {c:"perso",q:"Donnez-moi trois qualités et un défaut.",g:["Qualités utiles au métier (calme, rigueur, écoute…)","Défaut réel et il explique comment il le gère"],b:["Faux défaut (« je suis trop perfectionniste »)","Défaut incompatible avec le métier (colérique, impulsif) sans recul"]},
      {c:"perso",q:"Comment réagissez-vous sous la pression ou quand quelqu'un vous provoque ?",g:["Garde son calme, respire, ne prend pas les choses personnellement","Exemple concret d'une situation tendue bien gérée"],b:["« Je m'énerve vite »","Répondrait à une insulte par la force"]},
      {c:"perso",q:"Parlez-moi d'une erreur que vous avez faite et de ce que vous en avez appris.",g:["Reconnaît une vraie erreur","Explique ce qu'il a changé ensuite"],b:["« Je ne fais pas d'erreurs »","Met tout sur le dos des autres"]},
      {c:"perso",q:"Un supérieur vous fait une critique que vous trouvez injuste. Comment réagissez-vous ?",g:["Écoute jusqu'au bout sans couper","En reparle calmement plus tard, en privé"],b:["Conteste devant tout le monde","Boude ou menace de démissionner"]},
      {c:"equipe",q:"Un supérieur vous donne un ordre avec lequel vous n'êtes pas d'accord. Que faites-vous ?",g:["Exécute l'ordre s'il est légal, puis en discute après","Refuse uniquement un ordre clairement illégal et le signale"],b:["Fait ce qu'il veut à la place","Obéirait même à un ordre illégal sans réfléchir"]},
      {c:"equipe",q:"Préférez-vous travailler seul ou en équipe ? Pourquoi ?",g:["Comprend qu'un policier travaille en binôme et en équipe","Sait aussi être autonome quand on le lui demande"],b:["Veut faire « cavalier seul »","Dépend des autres pour tout"]},
      {c:"equipe",q:"Un collègue arrive toujours en retard et vous laisse tout le travail. Que faites-vous ?",g:["Lui en parle d'abord directement et calmement","Remonte à la hiérarchie si rien ne change"],b:["Le rabaisse devant les autres","Laisse faire et accumule de la rancœur"]},
      {c:"equipe",q:"Vous voyez un collègue abuser de son pouvoir sur un citoyen. Que faites-vous ?",g:["Intervient pour calmer la situation si c'est possible","Fait un rapport à la hiérarchie ou aux Affaires internes"],b:["« Je ne dis rien, c'est un collègue »","Participe ou en rigole"]},
      {c:"sit",q:"On vous propose une grosse somme d'argent pour fermer les yeux sur un trafic. Que faites-vous ?",g:["Refuse sans hésiter","Signale la tentative de corruption à sa hiérarchie"],b:["Hésite ou demande « combien ? »","Refuse mais n'en parle à personne"]},
      {c:"sit",q:"Un ami proche se fait arrêter devant vous pour un délit. Comment réagissez-vous ?",g:["Laisse ses collègues faire leur travail","Se retire de l'affaire à cause du conflit d'intérêts"],b:["Essaie de le faire libérer","Aide son ami à s'enfuir ou à cacher des preuves"]},
      {c:"sit",q:"Pendant une interpellation, un passant vous filme et vous insulte. Que faites-vous ?",g:["Reste professionnel et se concentre sur l'interpellation","Demande calmement de garder ses distances"],b:["Arrache le téléphone ou s'en prend au passant","Perd le contrôle de l'interpellation"]},
      {c:"sit",q:"Vous vous rendez compte que vous avez arrêté la mauvaise personne. Que faites-vous ?",g:["Le reconnaît tout de suite et libère la personne","S'excuse, fait un rapport et prévient son supérieur"],b:["Garde la personne pour ne pas perdre la face","Cache l'erreur ou modifie le rapport"]},
    ]
  }
};
const ratings={};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// questions de base + questions ajoutées par les admins (Firestore config/exam-ppa et config/exam-rookie)
function examQ(k){
  const X=EXAMS[k],cats=Object.keys(X.CATS);
  return [...X.Q,...(cfg["exam-"+k]||[]).filter(q=>q&&q.q).map(q=>({c:cats.includes(q.c)?q.c:cats[cats.length-1],q:String(q.q),g:Array.isArray(q.g)?q.g:[],b:Array.isArray(q.b)?q.b:[],e:!!q.e,id:q.id}))];
}
const qKey=(it,i)=>it.id||"b"+i;
const qKeys={};
const examMax=k=>examQ(k).length;
// le seuil de réussite suit le nombre de questions (arrondi au demi-point)
const examPass=k=>{const X=EXAMS[k];return Math.round(X.pass/X.Q.length*examMax(k)*2)/2};
function noteOf(k){
  const X=EXAMS[k],n=examMax(k)-X.Q.length;
  return esc(X.note)+(n?" "+esc(plural(n,"question")+" ajoutée"+(n>1?"s":"")+" par l'administration : la note est maintenant sur "+examMax(k)+" et le seuil de réussite passe à "+String(examPass(k)).replace(".",",")+"."):"");
}
function examQsHtml(k){
  const X=EXAMS[k],Q=examQ(k);let qs="",n=0;
  for(const cat of Object.keys(X.CATS)){
    qs+=`<section class="cat" data-cat="${cat}"><h2 class="section-title"><span class="stag">${esc(X.CATS[cat].tag)}</span>${esc(X.CATS[cat].label)}</h2><div class="list">`;
    Q.forEach((it,i)=>{if(it.c!==cat)return;n++;
      qs+=`<article class="q" id="${k}-q${i}"><div class="num">${String(n).padStart(2,"0")}</div><div class="q-body">
        <p class="q-text">${it.e?'<span class="elim">Éliminatoire</span>':""}${it.id?'<span class="qadd">Ajoutée</span>':""}${esc(it.q)}</p>
        <div class="q-actions"><button class="reveal" type="button" data-i="${i}" aria-expanded="false" aria-controls="${k}-a${i}">Voir quoi écouter</button><span class="spacer"></span>
        ${["ok","mid","ko"].map(r=>`<button class="rate ${r}" type="button" data-i="${i}" data-r="${r}" aria-pressed="false">${X.labels[r]}</button>`).join("")}</div>
        <div class="answer" id="${k}-a${i}" hidden><div class="answer-grid"><div><h4 class="good">Bons signes</h4><ul>${it.g.map(x=>`<li>${esc(x)}</li>`).join("")||"<li>—</li>"}</ul></div><div><h4 class="bad">Signaux d'alerte</h4><ul>${it.b.map(x=>`<li>${esc(x)}</li>`).join("")||"<li>—</li>"}</ul></div></div></div>
      </div></article>`;});
    qs+=`</div></section>`;
  }
  return qs;
}
// recharge les questions quand un admin en ajoute ou en retire, sans perdre les notes déjà données
function refreshExams(){
  for(const k of ["ppa","rookie"]){
    if(!qKeys[k]||!$("#"+k+"-qs"))continue;
    const keys=examQ(k).map(qKey);
    if(keys.join("|")!==qKeys[k].join("|")){
      const old=ratings[k]||[],oldKeys=qKeys[k];
      ratings[k]=keys.map(key=>{const j=oldKeys.indexOf(key);return j>=0?old[j]:null});qKeys[k]=keys;
      $("#"+k+"-qs").innerHTML=examQsHtml(k);
      const cur=document.querySelector("#v-"+k+' .scorebar .chip[aria-pressed="true"]'),cat=cur?cur.dataset.cat:"all";
      document.querySelectorAll("#"+k+"-qs .cat").forEach(x=>{x.hidden=cat!=="all"&&x.dataset.cat!==cat});
      $("#"+k+"-note").innerHTML=noteOf(k);
      updateExam(k);
    }
    renderQAdmin(k);
  }
}
// éditeur des questions ajoutées (administrateurs uniquement)
const qUI={ppa:{c:"",q:"",g:"",b:"",e:false,armed:null},rookie:{c:"",q:"",g:"",b:"",e:false,armed:null}};
function renderQAdmin(k){
  const box=$("#"+k+"-qadmin");if(!box)return;
  const can=perm("admin"),list=cfg["exam-"+k]||[],u=qUI[k],X=EXAMS[k];
  const sig=JSON.stringify([can,list,u.armed]);if(box.dataset.sig===sig)return;box.dataset.sig=sig;
  box.replaceChildren();if(!can)return;
  if(!u.c||!X.CATS[u.c])u.c=Object.keys(X.CATS)[0];
  const sel=el("select",{id:k+"-qa-c","aria-label":"Section de la question"},Object.entries(X.CATS).map(([id,c])=>{const o=el("option",{value:id},c.tag+" · "+c.label);if(id===u.c)o.selected=true;return o}));
  sel.addEventListener("change",()=>{u.c=sel.value});
  const ta=(id,ph,key,max)=>{const t=el("textarea",{id:k+"-qa-"+id,placeholder:ph,"aria-label":ph,maxlength:max});t.value=u[key];t.addEventListener("input",()=>{u[key]=t.value});return t};
  const q=ta("q","Intitulé de la question","q","300"),g=ta("g","Bons signes (un par ligne)","g","1500"),b=ta("b","Signaux d'alerte (un par ligne)","b","1500");
  const e=el("input",{type:"checkbox",id:k+"-qa-e"});e.checked=u.e;e.addEventListener("change",()=>{u.e=e.checked});
  box.append(el("section",{class:"panel qadmin"},el("h3",{},"Questions ajoutées ("+list.length+")"),
    el("p",{class:"bulk-txt"},"Réservé aux administrateurs. Les questions ajoutées apparaissent à la fin de leur section et comptent dans la note : le seuil de réussite s'ajuste tout seul."),
    list.length?el("ul",{class:"entries",style:"padding:0;margin-bottom:14px;max-height:none"},list.map(it=>el("li",{class:"entry remarque"},
      el("span",{class:"tag"},(X.CATS[it.c]||{}).chip||"Question"),
      el("div",{class:"txt"},(it.e?"Éliminatoire · ":"")+it.q),
      el("button",{type:"button",class:"x"+(u.armed===it.id?" confirm":""),"aria-label":"Supprimer cette question",onclick:()=>delQuestion(k,it.id)},u.armed===it.id?"Confirmer":"✕")))):null,
    el("div",{class:"qa-form"},sel,q,el("div",{class:"answer-grid"},g,b),
      el("div",{class:"acc-row"},el("label",{...lab,for:e.id},e,"Éliminatoire (notée « "+X.labels.ko+" » = refus)"),el("span",{class:"grow"}),
        el("button",{type:"button",class:"primary",onclick:()=>addQuestion(k)},"Ajouter la question")))));
}
async function addQuestion(k){
  if(!perm("admin"))return;
  const u=qUI[k],q=u.q.trim(),list=cfg["exam-"+k]||[];
  if(!q){toast("Écris l'intitulé de la question.");return}
  if(list.length>=40){toast("40 questions ajoutées au maximum.");return}
  const lines=t=>String(t||"").split("\n").map(x=>x.trim()).filter(Boolean).slice(0,10).map(x=>x.slice(0,200));
  const item={id:"q"+Date.now().toString(36),c:u.c,q:q.slice(0,300),g:lines(u.g),b:lines(u.b),e:!!u.e};
  try{await db.doc("config/exam-"+k).set({items:[...list,item]});Object.assign(u,{q:"",g:"",b:"",e:false});$("#"+k+"-qadmin").dataset.sig="";
    toast("Question ajoutée au "+EXAMS[k].title);audit("Question ajoutée ("+EXAMS[k].title+")",q.slice(0,150))}catch(e){fail(e)}
}
async function delQuestion(k,id){
  if(!perm("admin"))return;
  const u=qUI[k];
  if(u.armed!==id){u.armed=id;renderQAdmin(k);clearTimeout(u.h);u.h=setTimeout(()=>{u.armed=null;renderQAdmin(k)},4000);return}
  u.armed=null;const list=cfg["exam-"+k]||[],it=list.find(x=>x.id===id);
  try{await db.doc("config/exam-"+k).set({items:list.filter(x=>x.id!==id)});toast("Question supprimée");audit("Question supprimée ("+EXAMS[k].title+")",it?String(it.q).slice(0,150):"")}catch(e){fail(e)}
}
function buildExam(k){
  const X=EXAMS[k];const root=$("#v-"+k);ratings[k]=new Array(examMax(k)).fill(null);
  const qs=examQsHtml(k);qKeys[k]=examQ(k).map(qKey);
  root.innerHTML=`<div class="view-head"><div><p class="eyebrow">${X.eyebrow}</p><h2>${X.title}</h2><p class="lede">${X.lede}</p></div></div>
    <section class="sheet candidate" aria-label="Informations du candidat">
      ${X.fields.map(f=>`<div class="field"><label for="${k}-f-${f.id}">${f.label}</label><input id="${k}-f-${f.id}" type="text" placeholder="${f.ph}"></div>`).join("")}
      <div class="field"><label for="${k}-f-date">Date</label><input id="${k}-f-date" type="date"></div>
    </section>
    <div class="scorebar"><div class="row">
      <div class="score"><span id="${k}-score">0</span><small> / <span id="${k}-max">${examMax(k)}</span></small></div>
      <span class="verdict" id="${k}-verdict">En cours</span>
      <div class="progress" aria-hidden="true"><span id="${k}-bar"></span></div>
      <span class="count" id="${k}-count"></span></div>
      <div class="filters" role="group" aria-label="Filtrer par catégorie">
        <button class="chip" type="button" data-cat="all" aria-pressed="true">Toutes</button>
        ${Object.entries(X.CATS).map(([id,c])=>`<button class="chip" type="button" data-cat="${id}" aria-pressed="false">${c.chip}</button>`).join("")}
        <button class="btn-ghost" type="button" id="${k}-reset">${X.reset}</button>
      </div></div>
    <div id="${k}-qs">${qs}</div><p class="note" id="${k}-note">${noteOf(k)}</p>`;
  $("#"+k+"-f-date").value=today();
  root.addEventListener("click",e=>{
    const rev=e.target.closest(".reveal");
    if(rev){const a=$("#"+k+"-a"+rev.dataset.i);a.hidden=!a.hidden;rev.setAttribute("aria-expanded",String(!a.hidden));rev.textContent=a.hidden?"Voir quoi écouter":"Masquer la réponse";return}
    const rate=e.target.closest(".rate");
    if(rate){const i=+rate.dataset.i;ratings[k][i]=ratings[k][i]===rate.dataset.r?null:rate.dataset.r;updateExam(k);sessRate(k,i);return}
    const chip=e.target.closest(".scorebar .chip");
    if(chip){root.querySelectorAll(".scorebar .chip").forEach(c=>c.setAttribute("aria-pressed",String(c===chip)));root.querySelectorAll(".cat").forEach(s=>{s.hidden=chip.dataset.cat!=="all"&&s.dataset.cat!==chip.dataset.cat})}
  });
  const rb=$("#"+k+"-reset");rb.textContent="+ Nouvelle session";
  rb.addEventListener("click",()=>sessNew(k));
  updateExam(k);
}
function updateExam(k){
  const X=EXAMS[k],R=ratings[k],P={ok:1,mid:.5,ko:0};
  const rated=R.filter(r=>r!==null).length,score=R.reduce((s,r)=>s+(r?P[r]:0),0);
  $("#"+k+"-score").textContent=String(score).replace(".",",");
  $("#"+k+"-count").textContent=`${rated} / ${examMax(k)} notées`;$("#"+k+"-max").textContent=examMax(k);
  $("#"+k+"-bar").style.width=(rated/examMax(k)*100)+"%";
  const v=$("#"+k+"-verdict");v.className="verdict";
  const elimFail=examQ(k).some((it,i)=>it.e&&(R[i]==="ko"||(X.strict&&R[i]==="mid")));
  if(elimFail){v.textContent="Refusé · éliminatoire";v.classList.add("ko")}
  else if(rated<examMax(k))v.textContent="En cours";
  else if(score>=examPass(k)){v.textContent=X.okText;v.classList.add("ok")}
  else{v.textContent=X.koText;v.classList.add("ko")}
  R.forEach((r,i)=>{const c=$("#"+k+"-q"+i);c.classList.remove("r-ok","r-mid","r-ko");if(r)c.classList.add("r-"+r);c.querySelectorAll(".rate").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.r===r)))});
  if(k==="rookie")updateRookieCreate();
  if(k==="ppa")updatePpaSave();
  if(k==="ppal")updatePpalSave();
}
function prefillExaminer(k){
  const f=$("#"+k+"-f-examiner");if(f&&!f.value&&me)f.value=me.name||"";
  if(k==="rookie")fillRookieSup();
  if(k==="ppa"){applyPpaAccess();renderPpaExtras()}
  if(k==="ppal")renderPpalExtras();
  renderSessBar(k);
}
// sans le rôle Test PPA : historique et cours en lecture seule, pas de questionnaire
function applyPpaAccess(){
  const can=perm("ppa"),c=document.querySelector('#ppa-tabs .chip[data-t="exam"]'),n=$("#ppa-ro");
  if(c)c.hidden=!can;if(n)n.hidden=can;
  if(!can&&ppaTab==="exam")setPpaTab("cours");
}

/* créer la fiche agent directement depuis l'entretien Rookie */
let rkCreatedName="";
function rookieResult(){
  const X=EXAMS.rookie,R=ratings.rookie||[],P={ok:1,mid:.5,ko:0};
  const rated=R.filter(r=>r!==null).length,score=R.reduce((t,r)=>t+(r?P[r]:0),0);
  const complete=rated===examMax("rookie"),elim=examQ("rookie").some((it,i)=>it.e&&R[i]==="ko");
  return {score,max:examMax("rookie"),complete,ok:complete&&!elim&&score>=examPass("rookie")};
}
function fillRookieSup(){
  const sel=$("#rk-sup");if(!sel)return;const cur=sel.value;
  const sig=agentsSig();if(sel.dataset.sig===sig)return;sel.dataset.sig=sig;
  const list=agents.filter(a=>a.grade!=="rookie").sort((a,b)=>String(a.name).localeCompare(b.name));
  sel.replaceChildren(el("option",{value:""},"— Aucun pour l'instant —"),...agentOpts(list,null));
  if(cur&&list.some(a=>a.id===cur))sel.value=cur;else if(me&&me.agentId&&list.some(a=>a.id===me.agentId)&&!sel.dataset.touched)sel.value=me.agentId;
}
function updateRookieCreate(){
  const t=$("#rk-create-txt"),b=$("#rk-create-btn");if(!t||!b)return;
  const r=rookieResult(),name=($("#rookie-f-name").value||"").trim();
  let msg,can=false;
  if(!r.complete)msg="Note toutes les questions pour pouvoir créer la fiche du candidat.";
  else if(!r.ok){msg="Candidat refusé : pas de fiche à créer. Clôture la session pour l'archiver.";t.textContent=msg;b.textContent="Clôturer la session (refusé)";b.disabled=!curSess.rookie;b.classList.add("danger");return}
  else if(!name)msg="Candidat accepté : écris son nom en haut pour créer sa fiche Rookie.";
  else if(rkCreatedName&&rkCreatedName===name.toLowerCase())msg="Fiche Rookie créée pour "+name+".";
  else{msg="Candidat accepté : crée sa fiche Rookie dans le registre.";can=true}
  t.textContent=msg;b.disabled=!can;b.textContent="Créer la fiche agent";b.classList.remove("danger");
}
async function createRookieFiche(){
  if(!(perm("rookie")||perm("edit")))return;
  const r=rookieResult();
  if(r.complete&&!r.ok){// candidat refusé : on clôture la session
    const nm=($("#rookie-f-name").value||"").trim()||"sans nom";
    await sessClose("rookie");audit("Entretien Rookie : candidat refusé",nm+" : "+String(r.score).replace(".",",")+"/"+r.max);toast("Session clôturée : "+nm+" refusé");sessApply("rookie",null,true);return}
  if(!r.ok)return;
  const name=($("#rookie-f-name").value||"").trim();if(!name)return;
  if(agents.some(a=>String(a.name).trim().toLowerCase()===name.toLowerCase())){toast("Une fiche au nom de "+name+" existe déjà.");return}
  const b=$("#rk-create-btn");b.disabled=true;
  try{
    await db.collection("agents").add({name,grade:"rookie",order:99,supervisor:$("#rk-sup").value||null,createdAt:Date.now(),
      joinedAt:$("#rookie-f-date").value||today(),
      interview:{score:r.score,max:r.max,date:$("#rookie-f-date").value||today(),examiner:($("#rookie-f-examiner").value||"").trim()}});
    rkCreatedName=name.toLowerCase();sessClose("rookie");toast("Fiche Rookie créée pour "+name);audit("Fiche Rookie créée (entretien)",name+" : "+String(r.score).replace(".",",")+"/"+r.max);
    {const sv=$("#rk-sup").value;if(sv)notify(sv,"Tu supervises le nouveau Rookie "+name+".",null)}
  }catch(e){fail(e)}
  updateRookieCreate();
}
/* ---------- sessions d'examen partagées (Test PPA et Entretien Rookie) ----------
   Chaque examen en cours est une « session » enregistrée en direct (sessions-ppa / sessions-rookie).
   Toutes les personnes autorisées voient les sessions ouvertes et peuvent passer de l'une à l'autre ;
   une session reste enregistrée jusqu'à la validation (résultat PPA enregistré, fiche Rookie créée ou candidat refusé). */
const sess={ppa:[],rookie:[],ppal:[]},curSess={ppa:null,rookie:null,ppal:null},sessCreating={},sessTimers={ppa:{},rookie:{},ppal:{}},sessDelArm={};
let sessApplying=false,sessClosing=false;
const canSess=k=>k==="ppa"||k==="ppal"?perm("ppa"):perm("rookie");
// écoute des sessions dès que la personne a le rôle (les droits arrivent après la connexion)
const sessSub={};
function ensureSessListeners(){
  for(const k of ["ppa","rookie","ppal"]){
    if(sessSub[k]||!me||!canSess(k))continue;
    sessSub[k]=true;
    unsubs.push(db.collection("sessions-"+k).onSnapshot(s=>sessSnapshot(k,s.docs.map(d=>({id:d.id,...d.data()}))),e=>{console.error(e);sessSub[k]=false}));
  }
}
const SESS_P={ok:1,mid:.5,ko:0};
function sessFormData(k){
  const f={};EXAMS[k].fields.forEach(x=>{const i=$("#"+k+"-f-"+x.id);f[x.id]=String(i?i.value:"").slice(0,120)});
  f.date=($("#"+k+"-f-date")||{}).value||"";
  if(k==="ppa"){f.type=($("#ppa-type")||{}).value||"civil";f.agentId=($("#ppa-agent")||{}).value||""}
  const r={};(ratings[k]||[]).forEach((v,i)=>{if(v&&qKeys[k][i])r[qKeys[k][i]]=v});
  return{fields:f,ratings:r};
}
const sessEmpty=(k,d)=>!Object.keys(d.ratings).length&&!String(d.fields.name||"").trim()&&!(k==="ppa"&&(d.fields.agentId||String(d.fields.job||"").trim()));
function sessName(k,s){const f=(s&&s.fields)||{};
  if(k==="ppa"&&f.type==="agent"&&f.agentId)return agentName(f.agentId)||"Agent";
  return String(f.name||"").trim()||"Sans nom"}
function sessProgress(k,s){const keys=qKeys[k]||[];let n=0,sc=0;keys.forEach(key=>{const r=((s&&s.ratings)||{})[key];if(r){n++;sc+=SESS_P[r]}});return{n,sc,max:keys.length}}
// remplit le questionnaire avec une session (ou à vide pour une nouvelle)
function sessApply(k,s,force){
  sessApplying=true;
  const f=(s&&s.fields)||{},pend=sessTimers[k];
  const set=(inp,v,id)=>{if(!inp)return;if(!force&&(document.activeElement===inp||pend[id]))return;if(inp.value!==v)inp.value=v};
  EXAMS[k].fields.forEach(x=>set($("#"+k+"-f-"+x.id),f[x.id]!=null?String(f[x.id]):(x.id==="examiner"&&!s?(me.name||""):""),x.id));
  set($("#"+k+"-f-date"),f.date||today(),"date");
  if(k==="ppa"){
    set($("#ppa-type"),f.type||"civil","type");renderPpaExtras();
    set($("#ppa-agent"),f.agentId||"","agentId");
  }
  const R=(s&&s.ratings)||{};ratings[k]=(qKeys[k]||[]).map(key=>R[key]||null);
  if(force){const root=$("#v-"+k);root.querySelectorAll(".answer").forEach(a=>a.hidden=true);
    root.querySelectorAll(".reveal").forEach(b=>{b.textContent="Voir quoi écouter";b.setAttribute("aria-expanded","false")})}
  sessApplying=false;
  if(k==="ppa"){ppaSavedKey="";renderPpaExtras()}else if(k==="ppal"){ppalSavedKey="";renderPpalExtras()}else rkCreatedName="";
  updateExam(k);
}
async function sessEnsure(k){
  if(curSess[k])return curSess[k];
  if(sessCreating[k])return sessCreating[k];
  if(!canSess(k))return null;
  const d=sessFormData(k);if(sessEmpty(k,d))return null;
  sessCreating[k]=(async()=>{
    try{const now=Date.now(),ref=await db.collection("sessions-"+k).add({...d,owner:me.id,ownerName:me.name||me.id,createdAt:now,updatedAt:now,updatedBy:me.name||me.id});
      curSess[k]=ref.id;audit("Session ouverte ("+EXAMS[k].title+")",sessName(k,d));renderSessBar(k);return ref.id}
    catch(e){fail(e);return null}finally{sessCreating[k]=null}})();
  return sessCreating[k];
}
// une note donnée : enregistrée tout de suite dans la session
async function sessRate(k,i){
  if(sessApplying||!canSess(k))return;
  const key=qKeys[k][i],v=ratings[k][i],had=!!curSess[k];
  const id=await sessEnsure(k);if(!id||!had)return;
  try{await db.doc("sessions-"+k+"/"+id).update({ratings:{[key]:v||deleteField()},updatedAt:Date.now(),updatedBy:me.name||me.id,typing:{by:me.name||me.id,uid:me.id,field:"note",at:Date.now()}})}catch(e){fail(e)}
}
// un champ tapé : enregistré après une courte pause
function sessField(k,id,v){
  if(sessApplying||!canSess(k))return;
  const T=sessTimers[k];clearTimeout(T[id]);
  T[id]=setTimeout(()=>sessFieldSave(k,id,v),150);
}
async function sessFieldSave(k,id,v){
  const T=sessTimers[k];clearTimeout(T[id]);delete T[id];
  const had=!!curSess[k],sid=await sessEnsure(k);if(!sid||!had)return;
  try{await db.doc("sessions-"+k+"/"+sid).update({fields:{[id]:String(v).slice(0,120)},updatedAt:Date.now(),updatedBy:me.name||me.id,typing:{by:me.name||me.id,uid:me.id,field:id,at:Date.now()}})}catch(e){fail(e)}
}
async function sessFlush(k){
  const T=sessTimers[k],ids=Object.keys(T);
  for(const id of ids){clearTimeout(T[id]);delete T[id];
    const d=sessFormData(k);await sessFieldSave(k,id,d.fields[id]!=null?d.fields[id]:"")}
}
async function sessSwitch(k,id){
  if(curSess[k]===id)return;
  await sessFlush(k);
  const s=sess[k].find(x=>x.id===id);if(!s)return;
  curSess[k]=id;sessApply(k,s,true);renderSessBar(k);
  toast("Session de "+sessName(k,s)+" ouverte");
  const head=$("#"+k+"-sess");if(head&&head.getBoundingClientRect().top<0)head.scrollIntoView({block:"start",behavior:reduceMotion()?"auto":"smooth"});
}
async function sessNew(k){
  await sessFlush(k);
  curSess[k]=null;sessApply(k,null,true);renderSessBar(k);
  const n=$("#"+k+"-f-name");if(n&&!(k==="ppa"&&$("#ppa-type").value==="agent"))n.focus();
}
async function sessDelete(k,id){
  if(sessDelArm[k]!==id){sessDelArm[k]=id;renderSessBar(k);setTimeout(()=>{if(sessDelArm[k]===id){sessDelArm[k]=null;renderSessBar(k)}},4000);return}
  sessDelArm[k]=null;const s=sess[k].find(x=>x.id===id);
  try{sessClosing=true;await db.doc("sessions-"+k+"/"+id).delete();toast("Session supprimée");audit("Session supprimée ("+EXAMS[k].title+")",s?sessName(k,s):"")}catch(e){fail(e)}finally{sessClosing=false}
  if(curSess[k]===id){curSess[k]=null;sessApply(k,null,true)}
  renderSessBar(k);
}
// fin de session : le résultat est enregistré, la session disparaît pour tout le monde
async function sessClose(k){
  const id=curSess[k];if(!id)return;
  Object.values(sessTimers[k]).forEach(clearTimeout);sessTimers[k]={};
  try{sessClosing=true;curSess[k]=null;await db.doc("sessions-"+k+"/"+id).delete()}catch(e){console.error(e)}finally{sessClosing=false}
  renderSessBar(k);
}
function sessSnapshot(k,list){
  sess[k]=list;
  const id=curSess[k];
  if(id){
    const s=list.find(x=>x.id===id);
    if(!s){if(!sessClosing){curSess[k]=null;toast("La session en cours a été clôturée par quelqu'un d'autre.");sessApply(k,null,true)}}
    else sessApply(k,s,false);
  }
  renderSessBar(k);
}
// quelqu'un d'autre est en train d'écrire dans cette session (il y a moins de 4 secondes)
const sessTyping=s=>s&&s.typing&&s.typing.uid!==(me&&me.id)&&Date.now()-(s.typing.at||0)<4000;
setInterval(()=>{if(!me)return;["ppa","rookie","ppal"].forEach(k=>{if(sess[k].some(x=>x.typing&&Date.now()-(x.typing.at||0)<6000))renderSessBar(k)})},1500);
function renderSessBar(k){
  const box=$("#"+k+"-sess");if(!box)return;
  const can=canSess(k);box.hidden=!can;if(!can)return;
  const list=[...sess[k]].sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)),cur=curSess[k];
  const draft=!cur;
  box.replaceChildren(
    el("div",{class:"sess-head"},el("h3",{},"Sessions en cours",el("span",{class:"count"},String(list.length))),
      el("button",{type:"button",class:"small",onclick:()=>sessNew(k)},"+ Nouvelle session")),
    el("div",{class:"sess-list"},
      cur&&sessTyping(sess[k].find(x=>x.id===cur))?el("div",{class:"sess-livebar"},el("span",{class:"dot"}),"En direct : "+sess[k].find(x=>x.id===cur).typing.by+" modifie cette session"):null,
      draft?el("div",{class:"sess-item on draft"},el("b",{},"Nouvelle session"),el("small",{},"Enregistrée dès la première note ou le nom du candidat.")):null,
      list.map(s=>{const p=sessProgress(k,s),on=s.id===cur;
        return el("div",{class:"sess-item"+(on?" on":"")},
          el("button",{type:"button",class:"sess-open","aria-pressed":String(on),onclick:()=>sessSwitch(k,s.id),title:on?"Session ouverte":"Passer sur cette session"},
            el("b",{},sessName(k,s)),
            el("small",{},(s.fields&&s.fields.examiner?s.fields.examiner:s.ownerName||"")+" · "+p.n+"/"+p.max+" notées · "+String(p.sc).replace(".",",")+" pts"),
            sessTyping(s)?el("small",{class:"sess-live"},"✎ "+s.typing.by+(s.typing.field==="note"?" note…":" écrit…")):
            el("small",{class:"sess-when"},"Modifiée "+relTime(s.updatedAt)+(s.updatedBy?" par "+s.updatedBy:""))),
          el("button",{type:"button",class:"x"+(sessDelArm[k]===s.id?" confirm":""),title:"Supprimer cette session",onclick:()=>sessDelete(k,s.id)},sessDelArm[k]===s.id?"Supprimer ?":"✕"))})),
    el("p",{class:"sess-hint"},"Tout est enregistré automatiquement et visible par les examinateurs. Une session reste ouverte jusqu'à "+(k!=="rookie"?"l'enregistrement du résultat.":"la création de la fiche ou le refus du candidat.")));
}
// rangement de la page : à gauche sessions, candidat, note et validation ; à droite les questions
function examLayout(k,container){
  const pick=s=>container.querySelector(s);
  const aside=el("aside",{class:"exam-side"},el("section",{class:"panel sess-box",id:k+"-sess",hidden:true}));
  const rb=$("#"+k+"-reset");if(rb)rb.hidden=true; // « Nouvelle session » est dans le panneau des sessions
  [pick(".candidate"),pick(".ppa-person"),pick(".scorebar"),pick(".create-fiche")].forEach(n=>{if(n)aside.append(n)});
  const main=el("div",{class:"exam-main"},$("#"+k+"-qs"),$("#"+k+"-note"));
  container.append(el("div",{class:"exam-layout"},aside,main));
  // chaque champ du candidat est enregistré dans la session
  EXAMS[k].fields.forEach(x=>{const i=$("#"+k+"-f-"+x.id);if(i)i.addEventListener("input",()=>sessField(k,x.id,i.value))});
  const d=$("#"+k+"-f-date");if(d)d.addEventListener("change",()=>sessField(k,"date",d.value));
  if(k==="ppa"){
    $("#ppa-type").addEventListener("change",()=>sessField(k,"type",$("#ppa-type").value));
    $("#ppa-agent").addEventListener("change",()=>sessField(k,"agentId",$("#ppa-agent").value));
  }
}

/* ---------- PPA armes lourdes : résultat, prérequis et historique ---------- */
let ppalTab="exam",ppalSavedKey="",ppals=[],ppalSub=false;
function setPpalTab(t){
  if(t==="exam"&&!perm("ppa"))t="cours";
  ppalTab=t;$("#ppal-exam").hidden=t!=="exam";$("#ppal-cours").hidden=t!=="cours";$("#ppal-hist").hidden=t!=="hist";
  document.querySelectorAll("#ppal-tabs .chip").forEach(c=>c.setAttribute("aria-pressed",String(c.dataset.t===t)));
  if(t==="hist")renderPpalHist();
}
function ensurePpalListener(){
  if(ppalSub||!me)return;ppalSub=true;
  unsubs.push(db.collection("ppal").onSnapshot(s=>{ppals=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));if(view==="ppal"){renderPpalHist();renderPpalExtras()}},e=>{console.error(e);ppalSub=false}));
}
function ppalResult(){
  const R=ratings.ppal||[],P={ok:1,mid:.5,ko:0},Q=examQ("ppal");
  const rated=R.filter(r=>r!==null).length,score=R.reduce((t,r)=>t+(r?P[r]:0),0);
  const done=rated===examMax("ppal"),elim=Q.some((it,i)=>it.e&&(R[i]==="ko"||R[i]==="mid"));
  return{score,max:examMax("ppal"),done,elim,ok:done&&!elim&&score>=examPass("ppal"),ratings:R};
}
// PPA classique valide : agent lié, ou même nom qu'un civil / agent de l'historique PPA
function ppalHasPpa(){
  const id=($("#ppal-agent")||{}).value,nm=normName(($("#ppal-f-name")||{}).value||"");
  return ppas.some(p=>p.result==="ok"&&((id&&ppaAgentOf(p)===id)||(nm&&normName(p.agentId?agentName(p.agentId)||p.name:p.name)===nm)));
}
function renderPpalExtras(){
  const can=perm("ppa"),c=document.querySelector('#ppal-tabs .chip[data-t="exam"]'),n=$("#ppal-ro");
  if(c)c.hidden=!can;if(n)n.hidden=can;
  if(!can&&ppalTab==="exam")setPpalTab("cours");
  ensurePpalListener();
  const sel=$("#ppal-agent");
  if(sel){const sig=agentsSig();if(sel.dataset.sig!==sig){const cur=sel.value;sel.dataset.sig=sig;
    sel.replaceChildren(el("option",{value:""},"— Civil (pas un agent) —"),...agentOpts([...agents].sort((a,b)=>String(a.name).localeCompare(b.name)),null));
    if(cur&&agents.some(a=>a.id===cur))sel.value=cur}}
  const pre=$("#ppal-pre");
  if(pre){const nm=(($("#ppal-f-name")||{}).value||"").trim();
    if(!nm&&!(sel&&sel.value)){pre.textContent="Prérequis : le candidat doit avoir un PPA valide.";pre.className="sup-line"}
    else if(ppalHasPpa()){pre.textContent="✓ PPA valide trouvé dans l'historique.";pre.className="sup-line ok-line"}
    else{pre.textContent="⚠ Aucun PPA valide trouvé pour ce nom : vérifie avant de continuer (le PPA classique est obligatoire).";pre.className="sup-line warn-line"}}
  updatePpalSave();
}
function updatePpalSave(){
  const t=$("#ppal-save-txt"),b=$("#ppal-save-btn");if(!t||!b)return;
  const r=ppalResult(),name=(($("#ppal-f-name")||{}).value||"").trim();
  let msg,can=false;
  if(!name)msg="Écris le nom du candidat en haut.";
  else if(!r.done&&!r.elim)msg="Note toutes les questions et tous les exercices pratiques ("+r.ratings.filter(x=>x!==null).length+"/"+r.max+").";
  else if(r.elim){msg="Refusé : une question éliminatoire n'est pas notée « Correct ». Enregistre le refus.";can=true}
  else if(r.ok&&!ppalHasPpa()){msg="Note suffisante, mais aucun PPA valide trouvé : le permis armes lourdes ne peut pas être délivré sans PPA.";can=true}
  else{msg=(r.ok?"Permis armes lourdes délivré":"Permis refusé")+" : "+frScore(r.score)+"/"+r.max+" (seuil "+frScore(examPass("ppal"))+").";can=true}
  if(ppalSavedKey&&ppalSavedKey===JSON.stringify([name,r.ratings]))msg="Résultat enregistré.",can=false;
  t.textContent=msg;b.disabled=!can||!perm("ppa");
}
const frScore=n=>String(n).replace(".",",");
async function savePpal(){
  if(!perm("ppa"))return;
  const r=ppalResult(),name=(($("#ppal-f-name")||{}).value||"").trim();if(!name)return;
  if(!r.done&&!r.elim)return;
  const key=JSON.stringify([name,r.ratings]);if(ppalSavedKey===key)return;
  const agentId=($("#ppal-agent")||{}).value||null,hasPpa=ppalHasPpa(),ok=r.ok&&hasPpa;
  const d={name,agentId,job:(($("#ppal-f-job")||{}).value||"").trim().slice(0,80),
    examiner:(($("#ppal-f-examiner")||{}).value||"").trim().slice(0,60)||me.name||me.id,date:($("#ppal-f-date")||{}).value||today(),
    score:r.score,max:r.max,result:ok?"ok":"ko",elim:r.elim,noPpa:r.ok&&!hasPpa,answers:r.ratings.map(x=>x||""),createdAt:Date.now(),by:me.id,byName:me.name||me.id};
  $("#ppal-save-btn").disabled=true;
  try{
    await db.collection("ppal").add(d);ppalSavedKey=key;sessClose("ppal");
    toast("PPA armes lourdes : "+(ok?"permis délivré":"permis refusé")+" pour "+name);
    audit("PPA armes lourdes enregistré",name+" : "+(ok?"délivré":"refusé")+" "+frScore(r.score)+"/"+r.max);
    if(agentId)notify(agentId,"Ton PPA armes lourdes : "+(ok?"permis délivré":"permis refusé")+" ("+frScore(r.score)+"/"+r.max+").",agentId);
  }catch(e){fail(e)}
  updatePpalSave();
}
function renderPpalHist(){
  const root=$("#ppal-hist-list");if(!root)return;
  root.replaceChildren();
  if(!ppals.length){root.append(el("div",{class:"state"},"Aucun PPA armes lourdes enregistré pour l'instant."));return}
  ppals.forEach(p=>root.append(el("article",{class:"panel eval-card"},
    el("div",{class:"eval-top"},el("div",{},el("b",{class:"eval-name"},p.agentId?agentName(p.agentId)||p.name:p.name),
      el("small",{class:"sup-line"},(p.job?p.job+" · ":"")+"Le "+fmtDate(p.date)+" par "+(p.examiner||p.byName||"?"))),
      el("span",{class:"eval-total "+(p.result==="ok"?"good":"low")},frScore(p.score)+" / "+p.max)),
    el("p",{class:"eval-note"},p.result==="ok"?"✓ Permis armes lourdes délivré":p.noPpa?"✕ Refusé : pas de PPA valide":p.elim?"✕ Refusé : question éliminatoire":"✕ Refusé : note insuffisante"),
    perm("admin")?el("div",{class:"eval-actions"},el("button",{type:"button",class:"ghost danger",onclick:async()=>{try{await db.doc("ppal/"+p.id).delete();audit("PPA armes lourdes supprimé",p.name)}catch(e){fail(e)}}},"Supprimer")):null)));
}

/* ---------- Test PPA : civil / agent, enregistrement, historique et cours ---------- */
let ppaTab="exam",ppaSavedKey="",ppaHistQ="",ppas=[];
const PPA_TYPES={civil:"Civil",agent:"Agent"};
const agentsSig=()=>agents.map(a=>a.id+":"+a.name+":"+a.grade).sort().join("|");
const normName=n=>String(n||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/\s+/g," ").trim();
function ppaResult(){
  const X=EXAMS.ppa,R=ratings.ppa||[],P={ok:1,mid:.5,ko:0};
  const rated=R.filter(r=>r!==null).length,score=R.reduce((t,r)=>t+(r?P[r]:0),0);
  const complete=rated===examMax("ppa"),elim=examQ("ppa").some((it,i)=>it.e&&R[i]==="ko");
  return {score,max:examMax("ppa"),complete,elim,done:complete||elim,ok:!elim&&complete&&score>=examPass("ppa"),ratings:[...R]};
}
function ppaWho(){
  if($("#ppa-type").value==="agent"){const a=agents.find(x=>x.id===$("#ppa-agent").value);return {type:"agent",agentId:a?a.id:null,name:a?a.name:""}}
  return {type:"civil",agentId:null,name:($("#ppa-f-name").value||"").trim()};
}
const ppaKeyOf=p=>p.agentId?"a:"+p.agentId:"c:"+normName(p.name);
const ppaOf=w=>ppas.filter(p=>ppaKeyOf(p)===ppaKeyOf(w)).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
const fmtScore=p=>p.manual?"ajouté sans test":String(p.score).replace(".",",")+"/"+p.max;
function ppaLine(p){
  return el("li",{class:"entry "+(p.result==="ok"?"ppa-ok":"ppa-ko")},
    el("span",{class:"tag"},p.result==="ok"?"Délivré":"Refusé"),
    el("div",{class:"txt"},fmtScore(p)+(p.elim?" · question éliminatoire ratée":"")+(p.job?" · "+p.job:""),
      el("span",{class:"meta"},fmtDate(p.date)+(p.examiner?" · examinateur : "+p.examiner:"")),ppaFlags(p)),
    canDelPpa()?el("button",{class:"x"+(ppaArmed===p.id?" confirm":""),type:"button","aria-label":"Supprimer ce PPA",title:"Supprimer ce PPA",onclick:ev=>{ev.stopPropagation();delPpa(p)}},ppaArmed===p.id?"Confirmer":"Supprimer"):el("span"));
}
// suppression des PPA : propriétaire, copropriétaires et admins
const canDelPpa=()=>perm("admin");
let ppaArmed=null;
function armPpa(key){ppaArmed=key;renderShell();clearTimeout(armPpa.h);armPpa.h=setTimeout(()=>{if(ppaArmed===key){ppaArmed=null;renderShell()}},5000)}
async function delPpa(p){
  if(!canDelPpa())return;
  if(ppaArmed!==p.id){armPpa(p.id);return}
  ppaArmed=null;
  try{await db.doc("ppa/"+p.id).delete();toast("PPA supprimé");audit("PPA supprimé",(p.agentId?agentName(p.agentId)||p.name:p.name)+" · "+fmtDate(p.date)+" · "+(p.result==="ok"?"délivré":"refusé"))}catch(e){fail(e)}
}
// supprime tous les PPA d'une personne (civil ou agent) ; pour un civil, aussi ses armes si demandé
async function delPpaPerson(key,label,withCivil){
  if(!canDelPpa())return;
  const armKey="all:"+key+(withCivil?":civ":"");
  if(ppaArmed!==armKey){armPpa(armKey);return}
  ppaArmed=null;
  const list=ppas.filter(p=>ppaKeyOf(p)===key);
  try{
    for(const p of list)await db.doc("ppa/"+p.id).delete();
    if(withCivil){const ck=civKey(label);if(civils[ck])await db.doc("civils/"+ck).delete()}
    toast(withCivil?label+" supprimé des civils":plural(list.length,"PPA")+" supprimé"+(list.length>1?"s":"")+" pour "+label);
    audit(withCivil?"Civil supprimé (PPA et armes)":"Tous les PPA supprimés",label+" · "+plural(list.length,"PPA"));
  }catch(e){fail(e)}
}
function setPpaTab(t){
  ppaTab=t;
  $("#ppa-exam").hidden=t!=="exam";$("#ppa-cours").hidden=t!=="cours";$("#ppa-hist").hidden=t!=="hist";
  document.querySelectorAll("#ppa-tabs .chip").forEach(c=>c.setAttribute("aria-pressed",String(c.dataset.t===t)));
  renderPpaExtras();
}
function renderPpaExtras(){
  if(!$("#ppa-type"))return;
  // menu des agents
  // ne reconstruit la liste que si les agents ont changé (sinon le menu ouvert se refermait)
  const sel=$("#ppa-agent"),cur=sel.value,sig=agentsSig();
  if(sel.dataset.sig!==sig){
    sel.replaceChildren(el("option",{value:""},"— Choisir l'agent —"),...agentOpts(agents,cur));
    sel.value=agents.some(a=>a.id===cur)?cur:"";sel.dataset.sig=sig;
  }
  const isAgent=$("#ppa-type").value==="agent";
  sel.hidden=!isAgent;$("#ppa-f-name").hidden=isAgent;
  // passages précédents de la personne choisie
  const w=ppaWho(),box=$("#ppa-person");box.replaceChildren();
  if(w.name){
    const list=ppaOf(w);
    box.append(el("div",{class:"ppa-person-head"},el("b",{},w.name),el("span",{class:"fchip"},PPA_TYPES[w.type]),
      el("span",{class:"sup-line"},list.length?"A déjà passé le PPA "+(list.length>1?list.length+" fois":"une fois")+" :":"Premier passage du PPA.")));
    if(list.length)box.append(el("ul",{class:"entries"},list.slice(0,5).map(ppaLine)));
  }
  box.hidden=!w.name;
  updatePpaSave();
  if(ppaTab==="hist")renderPpaHist();
}
function updatePpaSave(){
  const t=$("#ppa-save-txt"),b=$("#ppa-save-btn");if(!t||!b)return;
  const r=ppaResult(),w=ppaWho();
  const key=JSON.stringify([w.type,w.agentId,normName(w.name),r.ratings]);
  let msg,can=false;
  if(!w.name)msg=w.type==="agent"?"Choisis l'agent en haut du questionnaire pour pouvoir enregistrer son résultat.":"Écris le nom du civil en haut du questionnaire pour pouvoir enregistrer son résultat.";
  else if(!r.done)msg="Note toutes les questions pour pouvoir enregistrer le résultat dans l'historique.";
  else if(ppaSavedKey===key)msg="Résultat enregistré dans l'historique"+(w.type==="agent"?" et dans le registre de l'agent.":".");
  else{msg=(r.ok?"Permis délivré":"Permis refusé")+" ("+String(r.score).replace(".",",")+"/"+r.max+(r.elim?", question éliminatoire ratée":"")+"). Enregistre-le dans l'historique"+(w.type==="agent"?" et le registre de l'agent.":".");can=true}
  t.textContent=msg;b.disabled=!can||!perm("ppa");
  const sw=$("#ppa-serial-wrap");if(sw)sw.hidden=!(can&&w.type==="civil"&&r.ok);
  const aw=$("#ppa-also-wrap");if(aw)aw.hidden=!(can&&w.type==="agent");
}
// PPA réussi ajouté à la main (par ex. après une suppression par erreur), sans repasser le questionnaire
async function addManualPpa(row,u){
  if(!perm("ppa"))return;
  if(!u.ppaArm){u.ppaArm=true;renderCivils();return}
  u.ppaArm=false;
  const isAg=row.kind==="agent";
  const d={type:isAg?"agent":"civil",agentId:isAg?row.agentId:null,name:row.name,job:"",examiner:me.name||me.id,date:today(),
    score:0,max:0,result:"ok",elim:false,answers:[],manual:true,createdAt:Date.now(),by:me.id,byName:me.name||me.id};
  try{await db.collection("ppa").add(d);toast("PPA valide enregistré pour "+row.name);audit("PPA ajouté sans test",row.name)}catch(e){fail(e)}
}
async function savePpa(){
  if(!perm("ppa"))return;
  const r=ppaResult(),w=ppaWho();if(!w.name||!r.done)return;
  if(w.type==="civil"&&r.ok&&($("#ppa-serial").value||"").trim()&&!$("#ppa-model").value){toast("Choisis le type d'arme pour ce numéro de série.");return}
  const key=JSON.stringify([w.type,w.agentId,normName(w.name),r.ratings]);
  if(ppaSavedKey===key)return;
  const d={type:w.type,agentId:w.agentId||null,name:w.name,job:($("#ppa-f-job").value||"").trim(),
    examiner:($("#ppa-f-examiner").value||"").trim()||me.name||me.id,date:$("#ppa-f-date").value||today(),
    score:r.score,max:r.max,result:r.ok?"ok":"ko",elim:r.elim,answers:r.ratings.map(x=>x||""),createdAt:Date.now(),by:me.id,byName:me.name||me.id};
  if(w.type==="agent"&&$("#ppa-also").checked)d.alsoCivil=true;
  $("#ppa-save-btn").disabled=true;
  try{
    await db.collection("ppa").add(d);ppaSavedKey=key;$("#ppa-also").checked=false;sessClose("ppa");
    const serial=($("#ppa-serial").value||"").trim();
    if(w.type==="civil"&&r.ok&&serial){await addCivilWeapon(w.name,serial,$("#ppa-model").value);$("#ppa-serial").value="";$("#ppa-model").value=""}
    toast("PPA enregistré : "+(r.ok?"permis délivré":"permis refusé")+" pour "+w.name);audit("Test PPA enregistré",w.name+" ("+PPA_TYPES[w.type]+") : "+(r.ok?"délivré":"refusé")+" "+fmtScore(d));
    if(w.agentId){notify(w.agentId,"Ton test PPA : "+(r.ok?"permis délivré":"permis refusé")+" ("+fmtScore(d)+").",w.agentId);
      const ag=agents.find(x=>x.id===w.agentId);if(ag&&ag.supervisor)notify(ag.supervisor,w.name+", que tu supervises, a passé le PPA : "+(r.ok?"délivré":"refusé")+".",w.agentId)}
  }catch(e){fail(e)}
  renderPpaExtras();
}
function renderPpaHist(){
  const root=$("#ppa-hist-list");if(!root)return;
  keepFocus(()=>{
    root.replaceChildren();
    const q=normName(ppaHistQ);
    const groups=new Map();
    ppas.forEach(p=>{const k=ppaKeyOf(p);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)});
    let list=[...groups.values()].map(l=>l.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)));
    list=list.filter(l=>!q||normName(l[0].agentId?agentName(l[0].agentId)||l[0].name:l[0].name).includes(q));
    list.sort((a,b)=>(b[0].createdAt||0)-(a[0].createdAt||0));
    $("#ppa-hist-count").textContent=plural(ppas.length,"passage")+" · "+plural(groups.size,"personne");
    if(!ppas.length){root.append(el("div",{class:"state"},"Aucun PPA enregistré pour l'instant. Termine un questionnaire puis clique sur « Enregistrer le résultat »."));return}
    if(!list.length){root.append(el("div",{class:"state"},"Personne ne correspond à cette recherche."));return}
    list.forEach(l=>{
      const last=l[0],isAg=!!last.agentId&&agents.some(a=>a.id===last.agentId);
      const nm=last.agentId?(agentName(last.agentId)||last.name):last.name;
      root.append(el("article",{class:"agent ppa-card"},
        el("div",{class:"agent-top"},el("div",{class:"mono-ini","aria-hidden":"true"},initials(nm)),
          el("div",{class:"agent-id"},el("div",{class:"rank"},last.agentId?"Agent"+(isAg?" · "+gradeLabel((agents.find(a=>a.id===last.agentId)||{}).grade):""):"Civil"),el("h3",{},nm),
            el("div",{class:"sup-line"},plural(l.length,"passage")+" · dernier le "+fmtDate(last.date))),
          el("div",{class:"pills"},el("span",{class:"fchip "+(last.result==="ok"?"valide":"echec")},last.result==="ok"?"Permis délivré":"Permis refusé"))),
        el("ul",{class:"entries",style:"padding-bottom:12px"},l.map(ppaLine)),
        (isAg||canDelPpa())?el("div",{class:"agent-foot"},
          isAg&&(perm("viewAll")||perm("edit"))?el("button",{type:"button",onclick:()=>openAgent(last.agentId,null)},"Voir la fiche de l'agent"):el("span"),
          canDelPpa()?el("button",{type:"button",class:"x"+(ppaArmed==="all:"+ppaKeyOf(last)?" confirm":""),onclick:()=>delPpaPerson(ppaKeyOf(last),nm,false)},
            ppaArmed==="all:"+ppaKeyOf(last)?"Confirmer : supprimer "+plural(l.length,"PPA"):"Supprimer tous ses PPA"):null):null));
    });
  });
}
const PPA_COURS=`
<div class="cours">
  <section class="panel"><h3>Le permis de port d'arme (PPA)</h3>
    <p>Le PPA autorise un civil ou un agent à porter une arme en ville. Avant de le délivrer, l'examinateur vérifie trois choses : que la personne a une <b>raison sérieuse</b> d'en avoir besoin, qu'elle <b>connaît la loi</b> (légitime défense, lieux interdits) et qu'elle sait <b>manipuler une arme sans danger</b> (ISTC, CEVITAL).</p>
    <p>L'examen compte 16 points : 11 questions et 5 exercices pratiques au stand de tir, notés Correct (1 point), Partiel (0,5) ou Faux (0). Le permis est délivré à partir de <b>12,5/16</b>, sauf si une question <span class="elim">Éliminatoire</span> est notée Faux : dans ce cas il est refusé, quelle que soit la note.</p></section>

  <section class="panel"><h3>Le profil du demandeur</h3>
    <p><b>La motivation :</b> il faut une raison précise, comme un métier exposé, une protection personnelle justifiée ou le tir sportif, et voir l'arme comme un dernier recours.</p>
    <p><b>Le passé judiciaire :</b> l'examinateur demande si le candidat a déjà été arrêté, condamné ou mêlé à une affaire violente, et il vérifie le casier. On répond honnêtement : mentir sur un fait vérifiable, ou avoir une condamnation pour violence, trafic ou usage d'arme, mène au refus.</p>
    <p class="cours-warn">Motifs refusés : « pour être respecté », « pour faire peur », régler ses comptes ou se défendre contre un gang.</p></section>

  <section class="panel"><h3>La légitime défense</h3>
    <p>On peut se défendre, soi-même ou quelqu'un d'autre, seulement si les quatre conditions sont réunies en même temps :</p>
    <ul><li><b>Une attaque injuste</b> : la personne en face n'a aucun droit d'agir ainsi.</li>
    <li><b>Actuelle</b> : la riposte a lieu pendant l'attaque, pas avant (« il allait peut-être tirer ») ni après (vengeance).</li>
    <li><b>Nécessaire</b> : il n'y a pas d'autre moyen raisonnable de se protéger (fuir, se mettre à l'abri, appeler la police).</li>
    <li><b>Proportionnée</b> : la riposte est à la mesure de la menace. On ne répond pas à une insulte ou à une bousculade par une arme à feu.</li></ul>
    <p class="cours-warn">Ce n'est jamais de la légitime défense : tirer sur quelqu'un qui s'enfuit, répondre à des menaces verbales, sortir son arme pour impressionner.</p></section>

  <section class="panel"><h3>ISTC : Instruction sur le Tir de Combat</h3>
    <p>Les quatre règles de sécurité à respecter à chaque fois qu'on touche une arme :</p>
    <ol><li><b>Une arme est toujours considérée comme chargée</b>, même si on vient de la vider.</li>
    <li><b>Ne jamais pointer, ni laisser pointer, le canon</b> sur quelque chose ou quelqu'un qu'on ne veut pas détruire.</li>
    <li><b>L'index reste hors de la détente</b>, le long de l'arme, tant que la visée n'est pas sur l'objectif.</li>
    <li><b>Être sûr de son objectif et de son environnement</b> : savoir ce qu'il y a autour et derrière la cible.</li></ol></section>

  <section class="panel"><h3>CEVITAL : les 7 temps du tir</h3>
    <p>Le CEVITAL décrit l'ordre des gestes à faire pour tirer en sécurité. Chaque lettre est une étape :</p>
    <table class="bulk-table cevital"><tbody>
      <tr><td><b>C</b></td><td><b>Certitude</b></td><td>Identifier la cible : qui est-ce, à quelle distance, l'arme porte-t-elle jusque-là, le tir est-il possible sans danger pour les autres ? Décider de tirer ou non.</td></tr>
      <tr><td><b>E</b></td><td><b>Élévation</b></td><td>Lever l'arme vers l'objectif, à deux mains, en revérifiant la situation.</td></tr>
      <tr><td><b>V</b></td><td><b>Visée</b></td><td>Aligner les organes de visée sur la cible.</td></tr>
      <tr><td><b>I</b></td><td><b>Index</b></td><td>Placer l'index sur la détente, seulement maintenant que la visée est alignée.</td></tr>
      <tr><td><b>T</b></td><td><b>Tir</b></td><td>Presser la détente de façon continue jusqu'au départ du coup.</td></tr>
      <tr><td><b>A</b></td><td><b>Analyse</b></td><td>Sortir l'index de la détente, baisser l'arme à 45° et regarder si la menace est arrêtée. Décider de reprendre le tir ou non.</td></tr>
      <tr><td><b>L</b></td><td><b>Latéral</b></td><td>Balayer l'environnement à gauche et à droite : y a-t-il une autre menace, un blessé, un témoin ? Selon les serveurs, le L veut aussi dire « Liaison » : prévenir par radio et rendre compte.</td></tr>
    </tbody></table></section>

  <section class="panel"><h3>Lieux où l'arme est interdite</h3>
    <p>Même avec un permis, on n'entre pas armé dans les bâtiments publics (commissariat, mairie, tribunal, hôpital), dans les banques, ni dans tout lieu signalé comme interdit aux armes. Ces règles peuvent varier selon la loi de la ville : l'examinateur les adapte si besoin.</p></section>

  <section class="panel"><h3>Les bons réflexes du porteur d'arme</h3>
    <ul><li><b>Alcool et drogue</b> : jamais d'arme sur soi après avoir bu ou consommé. Si on sait qu'on va boire, on laisse l'arme chez soi.</li>
    <li><b>Contrôle de police</b> : annoncer tout de suite qu'on est armé et où se trouve l'arme, garder les mains visibles, ne pas toucher l'arme, suivre les instructions et présenter son permis.</li>
    <li><b>L'arme est personnelle</b> : on ne la prête jamais, même « quelques jours ». Une perte ou un vol se déclare tout de suite à la police.</li>
    <li><b>Menaces ou insultes</b> : on ne sort pas l'arme. On s'éloigne, on évite le conflit et on appelle la police si ça continue.</li>
    <li><b>Braquage ou fusillade</b> : sa sécurité d'abord. On se met à l'abri, on ne joue pas au héros, on ne poursuit personne. L'arme ne sert qu'en cas de danger de mort immédiat.</li></ul></section>

  <section class="panel"><h3>Pour un agent du LSPD</h3>
    <p>Après un tir, l'agent prévient immédiatement à la radio et son superviseur. Il fait ensuite un rapport. La légitime défense s'applique à lui comme à tout le monde : la riposte reste nécessaire et proportionnée.</p></section>

  <section class="panel"><h3>L'épreuve pratique au stand de tir</h3>
    <p>Elle se passe sous les ordres du moniteur. Les exercices marqués <span class="elim">Éliminatoire</span> doivent être réussis.</p>
    <ol><li><b>Contrôle et mise en sécurité de l'arme</b> <span class="elim">Éliminatoire</span> : canon vers la zone sûre, index hors de la détente, retirer le chargeur, ouvrir la culasse, vérifier la chambre, annoncer « arme vide, en sécurité ».</li>
    <li><b>Dégainer et rengainer</b> calmement, l'index le long de l'arme, sans que le canon balaie son corps ou ses voisins.</li>
    <li><b>Tir de précision</b> : 10 cartouches à 10 m, au moins 7 dans la zone (5 ou 6 = Partiel).</li>
    <li><b>Consignes du moniteur</b> <span class="elim">Éliminatoire</span> : on tire seulement sur ordre, on arrête tout de suite au « Cessez le feu », on ne se retourne jamais arme en main.</li>
    <li><b>Incident de tir</b> (enrayage) : arme vers les cibles, index hors de la détente, taper le chargeur, réarmer, reprendre la visée ; si ça persiste, prévenir le moniteur.</li></ol></section>
</div>`;

/* ---------- cours du PPA armes lourdes ---------- */
const PPAL_COURS=`
<div class="cours">
  <section class="panel"><h3>Le permis armes lourdes</h3>
    <p>Ce permis complète le PPA. Il autorise à détenir et utiliser une <b>arme lourde</b> dans un cadre précis, le plus souvent professionnel. Il est beaucoup plus exigeant que le PPA, parce qu'une erreur avec ce type d'arme peut toucher plusieurs personnes, y compris très loin de la cible.</p>
    <p><b>Condition obligatoire :</b> avoir déjà un <b>PPA valide</b>. Sans PPA, le permis armes lourdes ne peut pas être délivré, quelle que soit la note.</p>
    <p>L'examen compte 30 points : 23 questions et 7 exercices pratiques, notés Correct (1), Partiel (0,5) ou Faux (0). Il y a <b>15 questions éliminatoires</b>, et sur une éliminatoire, un <b>Partiel suffit à refuser</b> le candidat. Le permis est délivré à partir de <b>27/30</b>.</p></section>

  <section class="panel"><h3>Qu'est-ce qu'une arme lourde ?</h3>
    <p>Toute arme d'épaule ou à forte puissance qui dépasse ce que couvre le PPA classique (arme de poing). Par exemple :</p>
    <ul><li><b>Fusils d'assaut</b> : M4, G36C.</li>
    <li><b>Pistolets-mitrailleurs</b> : MP5.</li>
    <li><b>Fusils à pompe</b>.</li>
    <li><b>Fusils de précision</b> et armes longue portée.</li></ul>
    <p>La liste exacte dépend de la loi de la ville : l'examinateur l'adapte si besoin.</p></section>

  <section class="panel"><h3>Qui peut l'obtenir ?</h3>
    <p>Il faut un <b>besoin professionnel précis</b> : convoyeur de fonds, agent de sécurité privée agréé, membre d'une unité spécialisée (SWAT par exemple). Une arme lourde ne sert pas à se protéger au quotidien : pour ça, il y a le PPA.</p>
    <p>Le candidat doit avoir un casier sans violence, sans trafic et sans usage d'arme, et répondre honnêtement : tout est vérifiable.</p>
    <p class="cours-warn">Motifs refusés : « pour la collection », « pour être plus fort », « pour impressionner », se défendre contre un gang ou « nettoyer » un quartier.</p></section>

  <section class="panel"><h3>Détenir, transporter, porter</h3>
    <table class="bulk-table"><tbody>
      <tr><td><b>Détenir</b></td><td>Avoir l'arme chez soi, rangée au coffre.</td><td>Autorisé avec le permis.</td></tr>
      <tr><td><b>Transporter</b></td><td>Déplacer l'arme <b>déchargée</b>, dans un étui ou une mallette fermée, munitions à part, par le trajet le plus direct (domicile, stand, lieu de mission).</td><td>Autorisé avec le permis.</td></tr>
      <tr><td><b>Porter</b></td><td>Avoir l'arme sur soi, prête à servir.</td><td><b>Interdit en ville</b>, sauf pendant une mission professionnelle autorisée.</td></tr>
    </tbody></table></section>

  <section class="panel"><h3>Le stockage</h3>
    <ul><li>Dans un <b>coffre-fort fermé à clé</b>, que personne d'autre ne peut ouvrir, même un proche.</li>
    <li><b>Munitions rangées séparément</b> de l'arme.</li>
    <li>L'arme ne reste <b>jamais dans un véhicule</b>, même fermé à clé.</li></ul></section>

  <section class="panel"><h3>Quand peut-on s'en servir ?</h3>
    <ul><li>Au <b>stand de tir</b>.</li>
    <li>Pendant la <b>mission professionnelle</b> pour laquelle le permis a été donné.</li>
    <li>En <b>légitime défense</b>, seulement s'il n'existe aucune autre solution.</li></ul>
    <p>La légitime défense a les mêmes quatre conditions que pour le PPA (attaque injuste, actuelle, riposte nécessaire et proportionnée), mais la <b>proportionnalité est bien plus stricte</b> : la puissance de l'arme rend souvent la riposte disproportionnée. Le porteur est responsable de <b>chaque balle tirée</b>, y compris celle qui touche un passant.</p>
    <p class="cours-warn">Un civil n'aide pas la police de sa propre initiative avec une arme lourde, et ne tire jamais sur quelqu'un qui s'enfuit.</p></section>

  <section class="panel"><h3>Pourquoi c'est si dangereux en ville</h3>
    <ul><li><b>La portée</b> : une balle de fusil reste dangereuse bien au-delà de la cible, parfois à plus d'un kilomètre.</li>
    <li><b>La pénétration</b> : elle traverse les murs, les portes et les carrosseries. On ne tire jamais à travers un obstacle sans savoir ce qu'il y a derrière.</li>
    <li><b>L'arrière-plan</b> : avant chaque tir, on regarde ce qu'il y a derrière la cible. S'il y a le moindre doute, on ne tire pas.</li></ul></section>

  <section class="panel"><h3>Semi-automatique ou rafale</h3>
    <p>En <b>semi-automatique</b>, chaque pression sur la détente tire une seule balle. En <b>rafale</b>, l'arme tire tant qu'on appuie : le recul fait monter le canon et les balles partent hors de la cible.</p>
    <p class="cours-warn">Un civil n'utilise jamais la rafale, et ne modifie jamais son arme pour la rendre possible.</p></section>

  <section class="panel"><h3>Les règles de sécurité appliquées à l'arme longue</h3>
    <ol><li><b>Toujours considérée comme chargée.</b></li>
    <li><b>Ne jamais pointer le canon</b> sur ce qu'on ne veut pas détruire. Avec un canon long, on balaie plus facilement quelqu'un en se tournant ou en passant une porte : on garde le canon vers le haut ou vers le sol, selon la situation.</li>
    <li><b>Index hors de la détente</b> tant qu'on n'est pas en visée.</li>
    <li><b>Sûr de sa cible et de ce qu'il y a derrière</b>, encore plus important vu la portée.</li></ol>
    <p>Le <b>CEVITAL</b> s'applique comme pour le PPA. Le temps le plus important est la <b>Certitude</b> : cible identifiée, distance, et arrière-plan vérifié. Le doute interdit le tir.</p></section>

  <section class="panel"><h3>Incident de tir et entretien</h3>
    <p><b>Si l'arme s'enraye :</b> le canon reste vers la zone sûre et l'index hors de la détente. On tape le chargeur, on réarme, on reprend la visée. Si l'incident continue, on met l'arme en sécurité et on prévient le moniteur ou un armurier. On ne regarde jamais dans le canon.</p>
    <p><b>Entretien :</b> nettoyer l'arme, vide, après chaque séance de tir, et faire réparer les pièces usées chez un armurier agréé. On ne la démonte pas au-delà de ce qu'on sait faire.</p></section>

  <section class="panel"><h3>Ce qui est interdit, et ce qu'on risque</h3>
    <ul><li><b>Prêter, vendre ou céder</b> l'arme en dehors du cadre légal : toute cession passe par les autorités.</li>
    <li><b>Modifier</b> l'arme : rafale, silencieux, canon scié…</li>
    <li><b>Manipuler l'arme</b> après avoir bu, consommé de la drogue ou certains médicaments, ou en étant très fatigué, même pour la nettoyer ou la transporter.</li></ul>
    <p><b>Perte ou vol :</b> déclaration immédiate au LSPD, avec le numéro de série et les circonstances.</p>
    <p class="cours-warn">En cas d'usage illégal : retrait immédiat et définitif du permis armes lourdes <b>et</b> du PPA, saisie de l'arme et poursuites.</p></section>

  <section class="panel"><h3>Contrôle de police</h3>
    <p>Si l'arme est dans le véhicule : annoncer tout de suite sa présence et où elle se trouve, garder les mains visibles, ne toucher ni l'arme ni l'étui, ne pas sortir du véhicule sans y être invité, et présenter le PPA et le permis armes lourdes.</p></section>

  <section class="panel"><h3>Les bons réflexes en situation</h3>
    <ul><li><b>Fusillade dans une rue pleine de monde</b> : on ne tire pas, on se met à l'abri, on aide les civils à s'éloigner si possible et on appelle le LSPD.</li>
    <li><b>Quelqu'un vous tire dessus puis s'enfuit en voiture</b> : on ne tire pas sur le véhicule et on ne le poursuit pas. On se met à l'abri et on donne au LSPD le signalement et la plaque.</li>
    <li><b>Un ami veut « juste essayer »</b> le fusil hors du stand : on refuse, l'arme ne sort du coffre que pour le stand ou la mission.</li>
    <li><b>Une personne manipule une arme lourde dans la rue</b> : on garde ses distances, on se met à l'abri et on appelle le LSPD. On ne va pas au contact et on ne sort pas sa propre arme.</li></ul></section>

  <section class="panel"><h3>L'épreuve pratique au stand de tir</h3>
    <p>Sept exercices, sous les ordres du moniteur :</p>
    <ol><li><b>Contrôle et mise en sécurité d'une arme longue</b> <span class="elim">Éliminatoire</span> : chargeur retiré, culasse ouverte, chambre vérifiée à l'œil et au toucher, sûreté mise, « arme vide, en sécurité ».</li>
    <li><b>Transport réglementaire</b> <span class="elim">Éliminatoire</span> : arme vide avant la mise en étui, munitions à part, sortie de l'étui seulement au poste de tir, canon vers les cibles.</li>
    <li><b>Tir de précision au fusil</b> : 10 cartouches à 25 m, au moins 9 dans la zone (7 ou 8 = Partiel).</li>
    <li><b>Maîtrise du recul</b> : 5 tirs en 5 secondes en semi-automatique, groupement serré, jamais en rafale.</li>
    <li><b>Changement de chargeur et incident de tir</b>, chronométré, index toujours hors de la détente pendant les manipulations.</li>
    <li><b>Tir depuis un abri</b>, en s'exposant le moins possible et en annonçant ses actions : « rechargement », « incident », « terminé ».</li>
    <li><b>Identification de cible</b> <span class="elim">Éliminatoire</span> : cibles « menace » et « civil » mélangées. Toucher une seule cible « civil » entraîne le refus.</li></ol></section>
</div>`;

/* ---------- onglet Civils : réussites PPA et numéros de série ---------- */
let civils={},civQ="",civType="all";const civUI={};
// nom affiché d'un PPA : le nom actuel de la fiche pour un agent du LSPD
const ppaName=p=>p.agentId?(agentName(p.agentId)||p.name):p.name;
const civKey=n=>"c-"+normName(n).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,80);
const canCivil=()=>perm("ppa");
// rôle « Armes des civils » : ajoute et retire les armes des civils (pas celles des agents, ni les PPA)
const canCivArmes=()=>perm("ppa")||perm("armes");
const canCivW=r=>perm("ppa")||(perm("armes")&&r.kind==="civil");
// armes autorisées à l'enregistrement (choix obligatoire)
const CIV_WEAPONS=["Glock 17","Tazer","MP5","M4","G36C","Fusil à sac de billes","Fusil à pompe"];
// catégorie réservée aux armes du LSPD : on écrit le nom de l'arme en plus du numéro de série
const DOA_W="DOA";
const wLabel=w=>w.model===DOA_W?"DOA"+(w.wname?" · "+w.wname:""):(w.model||"Arme");
function weaponSelect(id,value,onChange,label,lspd){
  const s=el("select",{id,"aria-label":label||"Type d'arme",required:true,class:"weapon-sel"},el("option",{value:""},"— Choisir l'arme —"),CIV_WEAPONS.map(w=>el("option",{value:w},w)),
    lspd?el("optgroup",{label:"LSPD"},el("option",{value:DOA_W},"DOA (nom de l'arme à écrire)")):null);
  s.value=CIV_WEAPONS.includes(value)||(lspd&&value===DOA_W)?value:"";s.addEventListener("change",()=>onChange(s.value));return s;
}
// case « Nom de l'arme », affichée seulement quand la catégorie DOA est choisie
function weaponNameInput(id,state){
  if(state.model!==DOA_W)return null;
  const i=el("input",{id,placeholder:"Nom de l'arme",maxlength:"40",autocomplete:"off","aria-label":"Nom de l'arme DOA"});i.value=state.wname||"";i.addEventListener("input",()=>{state.wname=i.value});return i;
}
// garde le téléphone et l'ADN quand on réécrit la fiche d'armes
const civKeep=k=>{const c=civils[k]||{},o={};if(c.phone)o.phone=c.phone;if(c.dna)o.dna=c.dna;return o};
async function addCivilWeapon(name,serial,model,docId,wname){
  if(!CIV_WEAPONS.includes(model)&&model!==DOA_W){toast("Choisis le type d'arme dans la liste.");return false}
  wname=String(wname||"").trim().slice(0,40);
  if(model===DOA_W&&!wname){toast("Écris le nom de l'arme DOA.");return false}
  const k=docId||civKey(name),cur=civils[k]&&Array.isArray(civils[k].weapons)?civils[k].weapons:[];
  if(cur.some(x=>String(x.serial).toLowerCase()===serial.toLowerCase())){toast("Ce numéro de série est déjà enregistré pour "+name+".");return false}
  const w={id:"w"+Date.now().toString(36),serial,model:model||"",date:today(),by:me.name||me.id};if(model===DOA_W)w.wname=wname;
  await db.doc("civils/"+k).set({...civKeep(k),name,weapons:[...cur,w]});
  toast("Arme enregistrée pour "+name);audit("Arme enregistrée",name+" · n° "+serial+" ("+wLabel(w)+")");return true;
}
async function delCivilWeapon(name,wid,docId){
  const k=docId||civKey(name),cur=(civils[k]&&civils[k].weapons)||[];
  try{const w=cur.find(x=>x.id===wid);await db.doc("civils/"+k).set({...civKeep(k),name,weapons:cur.filter(x=>x.id!==wid)});toast("Numéro de série retiré");audit("Numéro de série retiré",name+(w?" · "+w.serial:""))}catch(e){fail(e)}
}
// une ligne = une personne dans une catégorie : « civil » (rangée par nom) ou « agent » du LSPD (rangée par fiche)
const ppaCivil=p=>!p.agentId||p.alsoCivil===true;
const ppaAgentOf=p=>p.agentId||p.alsoAgent||null;
const civDocOf=r=>r.kind==="agent"?"agent-"+r.agentId:civKey(r.name);
function civRows(){
  const by=new Map();
  const put=(kind,agentId,name,p)=>{const k=kind==="agent"?"a:"+agentId:"c:"+civKey(name);if(!by.has(k))by.set(k,{k,kind,agentId,name,l:[]});by.get(k).l.push(p)};
  ppas.forEach(p=>{
    if(ppaCivil(p))put("civil",null,ppaName(p),p);
    const ag=ppaAgentOf(p);if(ag)put("agent",ag,agentName(ag)||p.name,p);
  });
  const rows=[...by.values()].map(g=>{g.l.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));const last=g.l[0];
    const r={k:g.k,kind:g.kind,agentId:g.agentId,name:g.name,last:{...last,name:g.name,job:g.kind==="civil"&&!last.agentId?last.job:""},count:g.l.length,ppaOk:last.result==="ok"};r.doc=civDocOf(r);return r})
    .filter(r=>r.ppaOk||(((civils[r.doc]||{}).weapons)||[]).length);
  // armes enregistrées sans PPA enregistré
  Object.entries(civils).forEach(([id,c])=>{
    if(!(c.weapons||[]).length||rows.some(r=>r.doc===id))return;
    const ag=id.startsWith("agent-")?id.slice(6):null,name=ag?(agentName(ag)||c.name):c.name;
    rows.push({k:ag?"a:"+ag:"c:"+id,kind:ag?"agent":"civil",agentId:ag,name,doc:id,last:{name,date:null,job:"",examiner:"",score:null,max:null},count:0,ppaOk:false,noPpa:true});
  });
  return rows.sort((a,b)=>String(a.name).localeCompare(String(b.name),"fr",{sensitivity:"base"})||(a.kind<b.kind?-1:1));
}
// supprime une personne d'une catégorie : ses PPA de cette catégorie et ses armes de cette catégorie
async function delCivRow(r){
  if(!canDelPpa())return;
  const armKey="row:"+r.k;
  if(ppaArmed!==armKey){armPpa(armKey);return}
  ppaArmed=null;
  try{
    for(const p of ppas){
      if(r.kind==="civil"&&ppaCivil(p)&&civKey(ppaName(p))===r.doc){if(p.agentId)await db.doc("ppa/"+p.id).update({alsoCivil:false});else await db.doc("ppa/"+p.id).delete()}
      if(r.kind==="agent"&&ppaAgentOf(p)===r.agentId){if(p.agentId)await db.doc("ppa/"+p.id).delete();else await db.doc("ppa/"+p.id).update({alsoAgent:null})}
    }
    if(civils[r.doc])await db.doc("civils/"+r.doc).delete();
    toast(r.name+" retiré des "+(r.kind==="agent"?"PPA LSPD":"civils"));audit(r.kind==="agent"?"PPA LSPD supprimés (PPA et armes)":"Civil supprimé (PPA et armes)",r.name);
  }catch(e){fail(e)}
}
// un PPA peut compter dans les deux catégories (case à cocher à l'enregistrement, ou plus tard dans l'historique)
async function setPpaFlag(p,patch,msg){
  if(!perm("ppa"))return;
  try{await db.doc("ppa/"+p.id).update(patch);toast("PPA de "+ppaName(p)+" : "+msg);audit("PPA modifié",ppaName(p)+" : "+msg)}catch(e){fail(e)}
}
function ppaFlags(p){
  const out=[],can=perm("ppa");
  if(p.agentId){
    if(p.alsoCivil)out.push(el("span",{class:"fchip valide"},"Compte aussi en civil"));
    if(can)out.push(el("button",{type:"button",class:"x",onclick:ev=>{ev.stopPropagation();setPpaFlag(p,{alsoCivil:!p.alsoCivil},p.alsoCivil?"ne compte plus en civil":"compte aussi en civil")}},p.alsoCivil?"Retirer du civil":"+ Compter aussi en civil"));
  }else{
    if(p.alsoAgent)out.push(el("span",{class:"fchip valide"},"Compte aussi pour le LSPD : "+(agentName(p.alsoAgent)||"agent retiré")));
    if(can){
      if(p.alsoAgent)out.push(el("button",{type:"button",class:"x",onclick:ev=>{ev.stopPropagation();setPpaFlag(p,{alsoAgent:null},"ne compte plus pour le LSPD")}},"Retirer du LSPD"));
      else{const sel=el("select",{class:"ppa-link","aria-label":"Compter aussi ce PPA pour un agent du LSPD",onclick:ev=>ev.stopPropagation(),
        onchange:ev=>{const v=ev.target.value;if(v)setPpaFlag(p,{alsoAgent:v},"compte aussi pour l'agent "+agentName(v))}},el("option",{value:""},"+ Compter aussi pour un agent LSPD…"),...agentOpts(agents,null));out.push(sel)}
    }
  }
  return out.length?el("div",{class:"ppa-flags"},out):null;
}
function renderCivils(){
  const root=$("#v-civils");const can=canCivil();
  const rows=civRows();
  const q=normName(civQ);
  const nCiv=rows.filter(r=>r.kind==="civil").length,nAg=rows.length-nCiv;
  const shown=rows.filter(r=>civType==="all"||r.kind===civType).filter(r=>{if(!q)return true;const ws=(civils[r.doc]&&civils[r.doc].weapons)||[];return normName(r.name).includes(q)||ws.some(w=>normName(w.serial).includes(q))});
  const nW=rows.reduce((t,r)=>t+(((civils[r.doc]||{}).weapons)||[]).length,0);
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Bureau des licences d'armes"),el("h2",{},"Civils"),
      el("p",{class:"lede"},"Les civils et les agents du LSPD qui ont réussi le permis de port d'arme, chacun dans sa catégorie, avec les armes enregistrées à leur nom. Un même PPA peut compter dans les deux catégories (case « compter aussi en civil » ou « pour un agent LSPD »)."+(can?" Enregistre un numéro de série avec le formulaire ou sur la carte de la personne.":"")),
        can?null:el("span",{class:"fchip"},"Lecture seule")),
      el("div",{class:"stats"},el("div",{class:"stat good"},el("b",{},String(rows.filter(r=>r.ppaOk&&r.kind==="civil").length)),el("span",{},"Permis civils")),
        el("div",{class:"stat good"},el("b",{},String(rows.filter(r=>r.ppaOk&&r.kind==="agent").length)),el("span",{},"Permis LSPD")),
        el("div",{class:"stat"},el("b",{},String(nW)),el("span",{},"Armes enregistrées")))));
    if(!can)root.append(el("div",{class:"notice"},canCivArmes()?"Tu peux enregistrer et retirer les armes des civils, et déclarer tes propres armes ci-dessous. Les armes des autres agents et les PPA restent réservés à la permission « Test PPA ».":"Tu peux consulter cette liste et déclarer tes propres armes ci-dessous. Seuls ceux qui ont la permission « Test PPA » ou « Armes des civils » peuvent ajouter ou retirer les armes des autres."));
    // chaque agent peut déclarer lui-même ses armes de service
    const myAg=me&&me.agentId?agents.find(a=>a.id===me.agentId):null;
    if(myAg){
      const mdoc="agent-"+myAg.id,mine=((civils[mdoc]||{}).weapons)||[],mu=civUI.__mine||(civUI.__mine={serial:"",model:"",wname:""});
      const armes=eqItems().filter(x=>x.cat==="arme").map(x=>x.name);
      const mm=weaponSelect("civ-my-model",mu.model,v=>{mu.model=v;renderCivils()},"Type d'arme",true),mn=weaponNameInput("civ-my-wname",mu);
      const ms=el("input",{id:"civ-my-sn",placeholder:"N° de série",maxlength:"40",autocomplete:"off","aria-label":"Numéro de série",style:"font-family:var(--f-mono)"});ms.value=mu.serial;ms.addEventListener("input",()=>{mu.serial=ms.value});
      const addMine=async()=>{const sn=mu.serial.trim(),md=mu.model.trim();
        if(!md){toast("Choisis le type d'arme.");return}
        if(!sn){toast("Indique le numéro de série de ton arme.");return}
        try{if(await addCivilWeapon(myAg.name,sn,md,mdoc,mu.wname)){civUI.__mine={serial:"",model:mu.model,wname:""};renderCivils()}}catch(e){fail(e)}};
      ms.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();addMine()}});
      root.append(el("section",{class:"panel civ-mine"},
        el("div",{class:"civ-mine-head"},el("h3",{},"Mes armes"),el("span",{class:"sup-line"},"Déclare toi-même tes armes de service : elles apparaissent ici, sur ta fiche et dans l'onglet Équipement.")),
        mine.length?el("div",{class:"civ-mine-list"},mine.map(w=>el("span",{class:"civ-mine-w"},el("b",{},wLabel(w)),el("code",{},"n° "+w.serial),
          el("button",{type:"button",class:"x",title:"Retirer cette arme","aria-label":"Retirer l'arme n° "+w.serial,onclick:()=>delCivilWeapon(myAg.name,w.id,mdoc)},"✕")))):el("p",{class:"sup-line",style:"margin:0"},"Aucune arme déclarée pour l'instant."),
        el("div",{class:"acc-row"},mm,mn,ms,el("button",{type:"button",class:"primary",onclick:addMine},"Ajouter mon arme"))));
    }
    const qi=el("input",{type:"search",id:"civ-q",placeholder:"Rechercher une personne ou un numéro de série…","aria-label":"Rechercher une personne ou un numéro de série",value:civQ});
    qi.addEventListener("input",()=>{civQ=qi.value;renderCivils()});
    if(canCivArmes()){
      const nu=civUI.__new||(civUI.__new={type:"civil",agent:"",name:"",serial:"",model:""});
      const known=[...new Set([...rows.filter(r=>r.kind==="civil").map(r=>r.name),...ppas.filter(ppaCivil).map(ppaName)])].sort((a,b)=>a.localeCompare(b,"fr"));
      const dl=el("datalist",{id:"civ-names"},known.map(n=>el("option",{value:n})));
      if(!can)nu.type="civil";
      const ft=el("select",{id:"civ-new-type","aria-label":"Catégorie",disabled:!can},el("option",{value:"civil"},"Civil"),can?el("option",{value:"agent"},"Agent LSPD"):null);ft.value=nu.type;
      const fa=el("select",{id:"civ-new-agent","aria-label":"Agent du LSPD"},el("option",{value:""},"— Choisir l'agent —"),...agentOpts(agents,nu.agent));fa.hidden=nu.type!=="agent";
      const fn=el("input",{id:"civ-new-name",list:"civ-names",placeholder:"Nom et prénom du civil",maxlength:"60","aria-label":"Nom du civil"});fn.value=nu.name;fn.hidden=nu.type==="agent";
      const fs=el("input",{id:"civ-new-sn",placeholder:"N° de série",maxlength:"40",autocomplete:"off","aria-label":"Numéro de série",style:"font-family:var(--f-mono)"});fs.value=nu.serial;
      if(nu.type!=="agent"&&nu.model===DOA_W)nu.model="";
      const fm=weaponSelect("civ-new-md",nu.model,v=>{nu.model=v;renderCivils()},"Type d'arme",nu.type==="agent"),fwn=weaponNameInput("civ-new-wname",nu);
      ft.addEventListener("change",()=>{nu.type=ft.value;renderCivils()});fa.addEventListener("change",()=>{nu.agent=fa.value});
      fn.addEventListener("input",()=>{nu.name=fn.value});fs.addEventListener("input",()=>{nu.serial=fs.value});
      const go=async ev=>{ev.preventDefault();
        const isAg=nu.type==="agent",n=isAg?agentName(nu.agent):nu.name.trim(),sn=nu.serial.trim();
        if(!n||!sn){toast(isAg?"Choisis l'agent et écris le numéro de série.":"Écris le nom du civil et le numéro de série.");return}
        if(!nu.model){toast("Choisis le type d'arme.");return}
        const doc=isAg?"agent-"+nu.agent:civKey(n);
        const owner=Object.entries(civils).find(([id,c])=>id!==doc&&(c.weapons||[]).some(w=>String(w.serial).toLowerCase()===sn.toLowerCase()));
        if(owner){toast("Ce numéro de série est déjà enregistré au nom de "+owner[1].name+".");return}
        const hasPpa=ppas.some(p=>p.result==="ok"&&(isAg?ppaAgentOf(p)===nu.agent:ppaCivil(p)&&civKey(ppaName(p))===doc));
        try{if(await addCivilWeapon(n,sn,nu.model,doc,nu.wname)){civUI.__new={type:nu.type,agent:"",name:"",serial:"",model:"",wname:""};if(!hasPpa)toast("Arme enregistrée. Attention : aucun PPA "+(isAg?"LSPD":"civil")+" réussi n'est enregistré pour "+n+".");renderCivils()}}catch(e){fail(e)}};
      root.append(el("form",{class:"panel newagent civ-form",onsubmit:go},el("h3",{},"Enregistrer une arme"),dl,ft,fa,fn,fs,fm,fwn,el("button",{class:"primary",type:"submit"},"Enregistrer")));
    }
    root.append(el("div",{class:"toolbar"},qi,el("div",{class:"filters",role:"group","aria-label":"Afficher",style:"margin:0"},
      [["all","Tous",rows.length],["civil","Civils",nCiv],["agent","LSPD",nAg]].map(([t,l,n])=>el("button",{class:"chip",type:"button","aria-pressed":String(civType===t),onclick:()=>{civType=t;renderCivils()}},l+" · "+n)))));
    if(!rows.length){root.append(el("div",{class:"state"},"Personne pour l'instant. Les civils et les agents apparaissent ici quand ils réussissent le PPA"+(can?", ou quand on enregistre une arme à leur nom avec le formulaire ci-dessus.":".")));return}
    if(!shown.length){root.append(el("div",{class:"state"},q?"Aucune personne ou numéro de série ne correspond à cette recherche.":"Personne dans cette catégorie pour l'instant."));return}
    const grid=el("div",{class:"grid"});
    shown.forEach(r=>{
      const ws=((civils[r.doc]||{}).weapons)||[],u=civUI[r.k]||(civUI[r.k]={serial:"",model:"",confirm:null});
      const isAg=r.kind==="agent",ag=isAg?agents.find(a=>a.id===r.agentId):null,who=isAg?"cet agent":"ce civil";
      const card=el("article",{class:"agent civ-card"+(isAg?" civ-lspd":"")},
        el("div",{class:"agent-top"},el("div",{class:"mono-ini","aria-hidden":"true"},initials(r.name)),
          el("div",{class:"agent-id"},el("div",{class:"rank"},isAg?"Agent LSPD"+(ag?" · "+gradeLabel(ag.grade):""):"Civil"+(r.last.job?" · "+r.last.job:"")),el("h3",{},r.name),
            r.ppaOk?el("div",{class:"sup-line"},"Permis délivré le "+fmtDate(r.last.date)+" ("+fmtScore(r.last)+")"+(r.last.examiner?" par ":""),r.last.examiner?el("b",{},r.last.examiner):null)
              :el("div",{class:"sup-line",style:"color:var(--bad)"},r.noPpa?"Aucun PPA enregistré pour "+who:"Dernier PPA refusé le "+fmtDate(r.last.date)),
            r.count>1?el("div",{class:"sup-line"},plural(r.count,"passage")+" au PPA"):null),
          el("div",{class:"pills"},el("span",{class:"fchip "+(r.ppaOk?"valide":"echec")},r.ppaOk?"PPA ✓":"Sans PPA valide"))),
        !r.ppaOk&&perm("ppa")?el("div",{class:"civ-ppa-add"},
          u.ppaArm?el("span",{class:"sup-line"},"Enregistrer un PPA réussi pour "+r.name+" sans repasser le test ?"):null,
          el("button",{type:"button",class:"small"+(u.ppaArm?" primary":""),onclick:()=>addManualPpa(r,u)},u.ppaArm?"Oui, valider le PPA":"✓ Ajouter un PPA valide"),
          u.ppaArm?el("button",{type:"button",class:"small",onclick:()=>{u.ppaArm=false;renderCivils()}},"Annuler"):null):null,
        isAg&&ag?idBox(ag,canEditIdentity(ag),(p,d)=>setAgentIdentity(ag,p,d),"cv"+ag.id,u.idn||(u.idn={phone:null,dna:null}))
          :idBox(civils[r.doc]||{},perm("ppa"),(p,d)=>setCivilIdentity(r,p,d),"cc"+r.k.replace(/[^a-z0-9-]/gi,"_"),u.idn||(u.idn={phone:null,dna:null})),
        el("div",{class:"checks-head",style:"padding:4px 14px 0;margin:0"},"Armes ("+ws.length+")"));
      if(!ws.length)card.append(el("p",{class:"empty-entries"},"Aucun numéro de série enregistré."));
      else card.append(el("ul",{class:"entries"},ws.map(w=>el("li",{class:"entry serial"},el("span",{class:"tag"},"N° série"),
        el("div",{class:"txt"},el("code",{class:"serial-no"},w.serial),w.model?" · "+wLabel(w):"",el("span",{class:"meta"},"ajouté le "+fmtDate(w.date)+(w.by?" · "+w.by:""))),
        canCivW(r)?el("button",{class:"x"+(u.confirm===w.id?" confirm":""),type:"button","aria-label":"Retirer ce numéro de série",onclick:()=>{
          if(u.confirm!==w.id){u.confirm=w.id;renderCivils();setTimeout(()=>{u.confirm=null;renderCivils()},4000);return}
          u.confirm=null;delCivilWeapon(r.name,w.id,r.doc)}},u.confirm===w.id?"Confirmer":"✕"):el("span")))));
      if(canCivW(r)){
        const sn=el("input",{id:"civ-sn-"+r.k.replace(/[^a-z0-9-]/gi,"_"),placeholder:"N° de série",maxlength:"40",autocomplete:"off","aria-label":"Numéro de série pour "+r.name,style:"font-family:var(--f-mono)"});sn.value=u.serial;sn.addEventListener("input",()=>{u.serial=sn.value});
        const md=weaponSelect("civ-md-"+r.k.replace(/[^a-z0-9-]/gi,"_"),u.model,v=>{u.model=v;renderCivils()},"Type d'arme pour "+r.name,r.kind==="agent"),mwn=weaponNameInput("civ-wn-"+r.k.replace(/[^a-z0-9-]/gi,"_"),u);
        const add=async()=>{const v=u.serial.trim();if(!u.model){toast("Choisis le type d'arme.");return}if(!v){toast("Écris le numéro de série.");return}
          const owner=Object.entries(civils).find(([id,c])=>id!==r.doc&&(c.weapons||[]).some(w=>String(w.serial).toLowerCase()===v.toLowerCase()));
          if(owner){toast("Ce numéro de série est déjà enregistré au nom de "+owner[1].name+".");return}
          try{if(await addCivilWeapon(r.name,v,u.model,r.doc,u.wname)){u.serial="";u.model="";u.wname="";renderCivils()}}catch(e){fail(e)}};
        sn.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();add()}});
        card.append(el("div",{class:"add civ-add"},el("div",{class:"add-row"},sn,md,mwn,el("button",{type:"button",class:"primary",onclick:add},"Ajouter"))));
      }
      if(canDelPpa()){
        const armKey="row:"+r.k;
        card.append(el("div",{class:"agent-foot"},el("span"),el("button",{type:"button",class:"x"+(ppaArmed===armKey?" confirm":""),onclick:()=>delCivRow(r)},
          ppaArmed===armKey?"Confirmer : retirer "+r.name+" des "+(isAg?"PPA LSPD":"civils")+" (PPA et armes)":(isAg?"Retirer des PPA LSPD":"Supprimer ce civil"))));
      }
      grid.append(card);
    });
    root.append(grid);
  });
}

/* ---------- DEFCON : niveaux d'alerte de la ville ---------- */
const DEFCON_BASE=[
  {lvl:5,title:"Situation normale",desc:"La ville est calme : activité criminelle habituelle, aucune menace particulière.",
   actions:["Patrouilles normales, seul ou en binôme","Contrôles routiers et contrôles d'identité autorisés","Tenue réglementaire et armement de service standard","Interventions selon les procédures habituelles","Points radio aux changements de secteur"]},
  {lvl:4,title:"Vigilance renforcée",desc:"Hausse de l'activité criminelle : braquages plus fréquents, tensions entre groupes, rumeurs d'attaques.",
   actions:["Patrouilles en binôme obligatoires","Gilet pare-balles fortement conseillé","Point radio régulier avec le central","Contrôles renforcés dans les quartiers sensibles","Prévenir son superviseur avant toute intervention à risque"]},
  {lvl:3,title:"Alerte",desc:"Menace sérieuse et identifiée : fusillades répétées, guerre de gangs, agents pris pour cible.",
   actions:["Jamais seul : binôme obligatoire en toutes circonstances","Gilet pare-balles obligatoire","Armes longues autorisées sur décision d'un Sergent ou plus","Renforts systématiques sur les appels à risque","Éviter les zones sensibles hors intervention","Rapport écrit après chaque intervention armée"]},
  {lvl:2,title:"Alerte grave",desc:"Attaques coordonnées, prise d'otages majeure ou menace directe contre le LSPD.",
   actions:["Déplacements en convoi de 3 à 4 agents minimum","Gilet et arme longue obligatoires","Commandement des opérations par un Lieutenant ou plus","Points de contrôle aux entrées des zones concernées","Rappel en service de tous les agents disponibles","Population invitée à rester chez elle"]},
  {lvl:1,title:"Urgence maximale",desc:"Situation hors de contrôle : attaque terroriste, émeutes, état d'urgence déclaré.",
   actions:["Mobilisation de tous les agents","Couvre-feu possible sur ordre du commandement","Engagement des unités spéciales","Ordres donnés directement par le Capitaine ou le Commandant","Radio réservée aux communications prioritaires","Usage de la force selon les règles d'engagement renforcées"]},
];
const DEFCON_COL={5:"#6fd394",4:"#5b9cf0",3:"#f0bb4a",2:"#ff8a3d",1:"#ff5c5c"};
// état enregistré : niveau annoncé + date de fin (null = sans limite) ; un niveau expiré n'est plus en vigueur
let defconState={current:null,until:null},defconCur=null;const defUI={};let defEd=null,defDur="7";
const DEF_DUR=[["0","Sans limite"],["1","24 heures"],["3","3 jours"],["7","7 jours"],["14","14 jours"],["30","30 jours"],["x","Autre durée…"]];
function defconActive(){const s=defconState;return s.current&&(!s.until||Date.now()<s.until)?s.current:null}
function fmtLeft(ms){
  const m=Math.max(0,Math.round(ms/60000)),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mi=m%60;
  return d?d+" j "+h+" h":h?h+" h "+String(mi).padStart(2,"0")+" min":mi+" min";
}
function fmtUntil(t){const d=new Date(t);return fmtDate(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"))+" à "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")}
const defconLevels=()=>DEFCON_BASE.map(b=>{const o=(cfg.defcon||[]).find(x=>x&&x.lvl===b.lvl);return o?{...b,...o,actions:Array.isArray(o.actions)?o.actions:b.actions}:b});
const defconDoc=patch=>({items:cfg.defcon||[],current:defconState.current||null,until:defconState.until||null,...patch});
function renderDefconChip(){
  const c=$("#defcon-chip");if(!c)return;
  defconCur=defconActive();
  c.hidden=!me||!defconCur;if(c.hidden)return;
  const u=defconState.until;
  c.textContent="DEFCON "+defconCur+(u?" · "+fmtLeft(u-Date.now()):"");c.style.setProperty("--dc",DEFCON_COL[defconCur]);
  c.title="Niveau d'alerte en vigueur : "+((defconLevels().find(l=>l.lvl===defconCur)||{}).title||"")+(u?" · jusqu'au "+fmtUntil(u):" · sans limite de durée");
}
// le compte à rebours avance tout seul ; à l'expiration, tout le site se met à jour
setInterval(()=>{if(!me)return;const was=defconCur;renderDefconChip();const l=$("#dc-left");if(l&&defconState.until)l.textContent=fmtLeft(defconState.until-Date.now());if(was!==defconCur)renderShell()},30000);
async function setDefcon(n){
  if(!perm("admin"))return;
  const off=defconCur===n;
  let until=null;
  if(!off){
    let days=defDur==="x"?parseFloat(String(($("#dc-days")||{}).value||"").replace(",",".")):+defDur;
    if(defDur==="x"&&!(days>0&&days<=365)){toast("Indique une durée en jours (entre 0,5 et 365).");return}
    if(days>0)until=Date.now()+Math.round(days*86400000);
  }
  try{await db.doc("config/defcon").set(defconDoc({current:off?null:n,until}));
    const msg=off?"Niveau DEFCON retiré":"DEFCON "+n+" en vigueur"+(until?" jusqu'au "+fmtUntil(until):" sans limite de durée");
    toast(msg);audit("Niveau DEFCON changé",off?"aucun":"DEFCON "+n+" · "+(defconLevels().find(l=>l.lvl===n)||{}).title+(until?" · jusqu'au "+fmtUntil(until):" · sans limite"))}catch(e){fail(e)}
}
function defEditor(l){
  const u=defEd;
  const t=el("input",{id:"dce-t",maxlength:"60","aria-label":"Titre"});t.value=u.title;t.addEventListener("input",()=>{u.title=t.value});
  const d=el("textarea",{id:"dce-d",maxlength:"400","aria-label":"Explication"});d.value=u.desc;d.addEventListener("input",()=>{u.desc=d.value});
  const a=el("textarea",{id:"dce-a",maxlength:"2000","aria-label":"Consignes",style:"min-height:150px"});a.value=u.actions;a.addEventListener("input",()=>{u.actions=a.value});
  const custom=(cfg.defcon||[]).some(x=>x&&x.lvl===l.lvl);
  return el("div",{class:"dc-edit"},
    el("div",{class:"field"},el("label",{for:t.id},"Titre"),t),el("div",{class:"field"},el("label",{for:d.id},"Explication"),d),
    el("div",{class:"field"},el("label",{for:a.id},"À appliquer (une consigne par ligne)"),a),
    el("div",{class:"acc-row"},custom?el("button",{type:"button",class:"x",onclick:()=>{defEd=null;saveDefLevel(l.lvl,true)}},"Remettre le texte d'origine"):null,el("span",{class:"grow"}),
      el("button",{type:"button",onclick:()=>{defEd=null;renderDefcon()}},"Annuler"),
      el("button",{type:"button",class:"primary",onclick:()=>{const src=defEd;defEd=null;saveDefLevel(l.lvl,false,src)}},"Enregistrer")));
}
function renderDefcon(){
  const root=$("#v-defcon"),can=perm("admin"),levels=defconLevels();defconCur=defconActive();
  const cur=levels.find(l=>l.lvl===defconCur),u=defconState.until;
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Niveaux d'alerte"),el("h2",{},"DEFCON"),
      el("p",{class:"lede"},"Du DEFCON 5 (situation normale) au DEFCON 1 (urgence maximale). Chaque niveau indique la situation dans la ville et ce que chaque agent doit appliquer. Le niveau en vigueur est annoncé par le commandement, pour une durée donnée."))));
    const first=el("div",{class:"defcon-first"});first.append(cur?el("div",{class:"defcon-now",style:"--dc:"+DEFCON_COL[cur.lvl]},el("span",{class:"dn-lvl"},String(cur.lvl)),
        el("div",{},el("b",{},"DEFCON "+cur.lvl+" en vigueur · "+cur.title),
          el("span",{},u?["Jusqu'au "+fmtUntil(u)+" · encore ",el("strong",{id:"dc-left"},fmtLeft(u-Date.now()))]:"Sans limite de durée, jusqu'à nouvel ordre.")))
      :el("div",{class:"notice"},defconState.current&&defconState.until?"Le DEFCON "+defconState.current+" a pris fin le "+fmtUntil(defconState.until)+". Aucun niveau n'est annoncé pour le moment.":"Aucun niveau DEFCON n'est annoncé pour le moment."));
    if(can){
      const dur=el("select",{id:"dc-dur","aria-label":"Durée"},DEF_DUR.map(([v,l])=>{const o=el("option",{value:v},l);if(v===defDur)o.selected=true;return o}));
      dur.addEventListener("change",()=>{defDur=dur.value;renderDefcon()});
      const days=defDur==="x"?el("input",{id:"dc-days",type:"number",min:"0.5",max:"365",step:"0.5",placeholder:"jours","aria-label":"Nombre de jours",style:"width:110px"}):null;
      first.append(el("div",{class:"panel defcon-set"},el("h3",{},"Annoncer le niveau"),
        el("div",{class:"acc-row",style:"margin-bottom:10px"},el("span",{class:"lbl"},"Durée"),dur,days),
        el("div",{class:"filters",role:"group","aria-label":"Niveau DEFCON en vigueur"},levels.map(l=>el("button",{class:"chip dc-chip",type:"button",style:"--dc:"+DEFCON_COL[l.lvl],"aria-pressed":String(defconCur===l.lvl),onclick:()=>setDefcon(l.lvl)},"DEFCON "+l.lvl))),
        el("p",{class:"sup-line",style:"margin-top:8px"},"Réservé aux administrateurs. Choisis la durée puis le niveau : il prend fin tout seul à l'heure prévue. Cliquer à nouveau sur le niveau en vigueur le retire tout de suite.")));
    }
    const list=el("div",{class:"defcon-list"});list.append(first);
    levels.forEach(l=>{
      const editing=can&&defEd&&defEd.lvl===l.lvl;
      list.append(el("section",{class:"panel defcon-card"+(l.lvl===defconCur?" on":""),style:"--dc:"+DEFCON_COL[l.lvl]},
        el("div",{class:"dc-head"},el("span",{class:"dc-num"},String(l.lvl)),el("div",{class:"grow"},el("h3",{},"DEFCON "+l.lvl+" · "+l.title),l.lvl===defconCur?el("span",{class:"fchip valide"},"En vigueur"):null),
          can&&!editing?el("button",{type:"button",class:"dc-editbtn",onclick:()=>{defEd={lvl:l.lvl,title:l.title,desc:l.desc,actions:l.actions.join("\n")};renderDefcon()}},"Modifier"):null),
        editing?defEditor(l):[el("p",{class:"dc-desc"},l.desc),el("h4",{class:"dc-sub"},"À appliquer"),el("ul",{class:"dc-actions"},l.actions.map(a=>el("li",{},a)))]));
    });
    root.append(list);
  });
}
// éditeur des textes (Administration › Questions et formations)
function renderDefAdmin(){
  const box=$("#def-admin");if(!box)return;
  const sig=JSON.stringify(cfg.defcon||[]);if(box.dataset.sig===sig)return;box.dataset.sig=sig;
  box.replaceChildren();
  defconLevels().forEach(l=>{
    const u=defUI[l.lvl]={title:l.title,desc:l.desc,actions:l.actions.join("\n")};
    const t=el("input",{id:"dc-t-"+l.lvl,maxlength:"60","aria-label":"Titre du DEFCON "+l.lvl});t.value=u.title;t.addEventListener("input",()=>{u.title=t.value});
    const d=el("textarea",{id:"dc-d-"+l.lvl,maxlength:"400","aria-label":"Explication du DEFCON "+l.lvl});d.value=u.desc;d.addEventListener("input",()=>{u.desc=d.value});
    const a=el("textarea",{id:"dc-a-"+l.lvl,maxlength:"2000","aria-label":"Consignes du DEFCON "+l.lvl,style:"min-height:110px"});a.value=u.actions;a.addEventListener("input",()=>{u.actions=a.value});
    const custom=(cfg.defcon||[]).some(x=>x&&x.lvl===l.lvl);
    box.append(el("div",{class:"panel defcon-edit",style:"--dc:"+DEFCON_COL[l.lvl]},el("h3",{},"DEFCON "+l.lvl),
      el("div",{class:"field"},el("label",{for:t.id},"Titre"),t),el("div",{class:"field"},el("label",{for:d.id},"Explication"),d),
      el("div",{class:"field"},el("label",{for:a.id},"À appliquer (une consigne par ligne)"),a),
      el("div",{class:"acc-row"},custom?el("button",{type:"button",class:"x",onclick:()=>saveDefLevel(l.lvl,true)},"Remettre le texte d'origine"):null,el("span",{class:"grow"}),
        el("button",{type:"button",class:"primary",onclick:()=>saveDefLevel(l.lvl,false)},"Enregistrer le DEFCON "+l.lvl))));
  });
}
async function saveDefLevel(lvl,reset,src){
  if(!perm("admin"))return;
  const u=src||defUI[lvl],rest=(cfg.defcon||[]).filter(x=>x&&x.lvl!==lvl);
  const item={lvl,title:String(u.title||"").trim().slice(0,60)||"DEFCON "+lvl,desc:String(u.desc||"").trim().slice(0,400),
    actions:String(u.actions||"").split("\n").map(x=>x.trim()).filter(Boolean).slice(0,15).map(x=>x.slice(0,200))};
  try{await db.doc("config/defcon").set(defconDoc({items:reset?rest:[...rest,item].sort((a,b)=>b.lvl-a.lvl)}));const da=$("#def-admin");if(da)da.dataset.sig="";
    toast(reset?"Texte d'origine remis pour le DEFCON "+lvl:"DEFCON "+lvl+" enregistré");audit(reset?"DEFCON remis par défaut":"Texte DEFCON modifié","DEFCON "+lvl)}catch(e){fail(e)}
  renderShell();
}

/* ---------- équipement : tenues et armes autorisées selon le grade et le DEFCON ---------- */
// config/equipment : items [{id, cat:"tenue"|"arme", name, note, min:{"5":gradeId|"none",…,"1":…}}]
const EQ_CATS=[["tenue","Tenues"],["arme","Armes"]];
const EQ_LVLS=[5,4,3,2,1];
const EQ_NONE="none";
let eqGrade=null,eqDef=null,eqNew={cat:"arme",name:"",note:""},eqDelArmed=null,eqQ="",eqEdit=null;
const eqItems=()=>(cfg.equipment||[]).filter(x=>x&&x.id&&x.name);
const eqLevel=()=>defconActive()||5; // sans DEFCON annoncé : règles de la situation normale (DEFCON 5)
const eqMin=(it,l)=>{const m=(it.min||{})[l];return m==null?"rookie":m};
const eqAllowed=(it,g,l)=>{const m=eqMin(it,l);return m!==EQ_NONE&&gIdx(g)>=Math.max(gIdx(m),0)};
const eqFor=(g,l)=>eqItems().filter(it=>eqAllowed(it,g,l));
const eqWhy=(it,l)=>{const m=eqMin(it,l);return m===EQ_NONE?"interdit en DEFCON "+l:"à partir de "+gradeLabel(m)};
const agentWeapons=id=>((civils["agent-"+id]||{}).weapons)||[];
// une arme enregistrée est « dans la liste » si son type ressemble au nom d'une arme autorisée
const eqMatch=(model,list)=>{const z=v=>normName(v).replace(/[\s-]+/g,"").replace(/tazer/g,"taser");const m=z(model||"");if(!m)return null;return list.some(it=>{const n=z(it.name);return n&&(m.includes(n)||n.includes(m))})};
const eqDefTitle=l=>((defconLevels().find(x=>x.lvl===l)||{}).title||"");
async function saveEq(items,msg,target){
  if(!perm("admin"))return false;
  try{await db.doc("config/equipment").set({items});if(msg){toast(msg);audit(msg,target||"")}return true}catch(e){fail(e);return false}
}
async function addEq(){
  const name=eqNew.name.trim().slice(0,60);if(!name){toast("Écris le nom de la tenue ou de l'arme.");return}
  if(eqItems().some(x=>normName(x.name)===normName(name))){toast(name+" est déjà dans la liste.");return}
  if(eqItems().length>=60){toast("60 éléments au maximum.");return}
  const min={};EQ_LVLS.forEach(l=>min[l]="rookie");
  if(await saveEq([...eqItems(),{id:"e"+Date.now().toString(36),cat:eqNew.cat,name,note:eqNew.note.trim().slice(0,200),min}],"Équipement ajouté",name)){eqNew={cat:eqNew.cat,name:"",note:""};renderEquip()}
}
async function delEq(id){
  const it=eqItems().find(x=>x.id===id);if(!it)return;
  if(eqDelArmed!==id){eqDelArmed=id;renderEquip();setTimeout(()=>{if(eqDelArmed===id){eqDelArmed=null;renderEquip()}},4000);return}
  eqDelArmed=null;saveEq(eqItems().filter(x=>x.id!==id),"Équipement retiré",it.name);
}
function setEqMin(id,l,v){
  const items=eqItems().map(x=>x.id===id?{...x,min:{...(x.min||{}),[l]:v}}:x);const it=items.find(x=>x.id===id);
  saveEq(items,"Règle d'équipement modifiée",it.name+" · DEFCON "+l+" : "+(v===EQ_NONE?"interdit":"dès "+gradeLabel(v)));
}
// monter / descendre une ligne dans sa catégorie
function moveEq(id,dir){
  const items=eqItems(),i=items.findIndex(x=>x.id===id);if(i<0)return;
  let j=i+dir;while(j>=0&&j<items.length&&items[j].cat!==items[i].cat)j+=dir;
  if(j<0||j>=items.length)return;
  const nx=[...items];[nx[i],nx[j]]=[nx[j],nx[i]];
  saveEq(nx,null);audit("Ordre de l'équipement modifié",items[i].name+(dir<0?" monté":" descendu"));
}
async function saveEqEdit(){
  const u=eqEdit;if(!u)return;const name=u.name.trim().slice(0,60);
  if(!name){toast("Le nom ne peut pas être vide.");return}
  if(eqItems().some(x=>x.id!==u.id&&normName(x.name)===normName(name))){toast(name+" est déjà dans la liste.");return}
  const old=eqItems().find(x=>x.id===u.id);if(!old){eqEdit=null;return}
  const items=eqItems().map(x=>x.id===u.id?{...x,cat:u.cat,name,note:u.note.trim().slice(0,200)}:x);
  if(await saveEq(items,"Équipement modifié",old.name+(old.name!==name?" → "+name:""))){eqEdit=null;renderEquip()}
}
function setEqAll(id,v){
  const items=eqItems().map(x=>x.id===id?{...x,min:Object.fromEntries(EQ_LVLS.map(l=>[l,v]))}:x);const it=items.find(x=>x.id===id);
  saveEq(items,"Règle d'équipement modifiée",it.name+" · tous les DEFCON : "+(v===EQ_NONE?"interdit":"dès "+gradeLabel(v)));
}
function eqSeed(){
  const m=(a,b,c,d,e)=>({5:a,4:b,3:c,2:d,1:e});const N=EQ_NONE,R="rookie";
  const base=[
    ["tenue","Tenue de patrouille","Uniforme standard",m(R,R,R,R,R)],
    ["tenue","Gilet pare-balles","Obligatoire en intervention armée",m(R,R,R,R,R)],
    ["tenue","Tenue de cérémonie","Événements officiels",m(R,R,N,N,N)],
    ["tenue","Tenue tactique","Opérations à risque",m("sergent","sergent","officier3","officier1",R)],
    ["arme","Matraque","",m(R,R,R,R,R)],
    ["arme","Taser","",m(R,R,R,R,R)],
    ["arme","Glock17","Arme de service",m(R,R,R,R,R)],
    ["arme","Fusil à pompe","",m("officier3","officier2","officier1",R,R)],
    ["arme","Fusil d'assaut","",m(N,"sergent","officier3","officier2","officier1")],
    ["arme","Fusil de précision","",m(N,N,"sergent","sergent","officier3")]];
  saveEq(base.map(([cat,name,note,min],i)=>({id:"e"+Date.now().toString(36)+i,cat,name,note,min})),"Liste d'équipement de départ chargée","");
}
// bloc « dotation » d'un agent (fiche, page Équipement)
function eqAgentBlock(a,compact){
  const l=eqLevel(),ok=eqFor(a.grade,l),ws=agentWeapons(a.id),armes=ok.filter(x=>x.cat==="arme");
  const chips=(list,cls)=>list.length?el("div",{class:"eq-chips"},list.map(x=>el("span",{class:"eq-chip "+cls,title:x.note||""},x.name))):el("span",{class:"sup-line"},"Aucune");
  return el("div",{class:"eq-agent"+(compact?" compact":"")},
    EQ_CATS.map(([c,lab])=>el("div",{class:"eq-line"},el("span",{class:"lbl"},lab),chips(ok.filter(x=>x.cat===c),c))),
    el("div",{class:"eq-line"},el("span",{class:"lbl"},"Armes enregistrées"),
      ws.length?el("div",{class:"eq-chips"},ws.map(w=>{const mt=w.model===DOA_W?null:eqMatch(w.model,armes);
        return el("span",{class:"eq-chip reg"+(mt===false?" warn":""),title:mt===false?"Ce type d'arme n'est pas autorisé pour son grade en DEFCON "+l:""},wLabel(w)+" · n° "+w.serial+(mt===false?" ⚠":""))})):el("span",{class:"sup-line"},"Aucune (onglet Civils)")));
}
function renderEquip(){
  const root=$("#v-equipement"),can=perm("admin"),items=eqItems(),l=eqLevel(),act=defconActive();
  const myA=me.agentId?agents.find(x=>x.id===me.agentId):null;
  if(!eqGrade)eqGrade=myA?myA.grade:"rookie";
  const sl=eqDef||l;
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Dotation"),el("h2",{},"Équipement"),
      el("p",{class:"lede"},"Les tenues et les armes autorisées selon le grade et le niveau DEFCON. Tout se met à jour en direct pour tout le monde dès que la liste ou le DEFCON change."))));
    root.append(el("a",{class:"eq-now",href:"#defcon",style:"--dc:"+DEFCON_COL[l]},el("span",{class:"dn-lvl"},String(l)),
      el("div",{},el("b",{},act?"DEFCON "+l+" en vigueur · "+eqDefTitle(l):"Aucun DEFCON annoncé"),el("span",{},act?"Les règles ci-dessous sont celles du DEFCON "+l+".":"On applique les règles de la situation normale (DEFCON 5)."))));
    if(!items.length){
      root.append(el("div",{class:"state"},"Aucun équipement n'est encore défini."+(can?"":" Un administrateur doit remplir la liste.")));
      if(can)root.append(el("div",{class:"acc-row",style:"justify-content:center;margin-bottom:18px"},el("button",{type:"button",class:"primary",onclick:eqSeed},"Charger une liste de départ (modifiable)")));
    }
    // ma dotation + simulateur
    const top=el("div",{class:"eq-top"});
    if(myA)top.append(el("section",{class:"panel"},el("h3",{},"Ma dotation"),el("p",{class:"sup-line",style:"margin:-4px 0 10px"},gradeLabel(myA.grade)+" · DEFCON "+l),eqAgentBlock(myA)));
    if(items.length){
      const gs=el("select",{id:"eq-g","aria-label":"Grade",onchange:ev=>{eqGrade=ev.target.value;renderEquip()}},GRADES.map(g=>el("option",{value:g.id},g.label)));gs.value=eqGrade;
      const ok=eqFor(eqGrade,sl),no=items.filter(x=>!ok.includes(x));
      top.append(el("section",{class:"panel"},el("h3",{},"Qui a droit à quoi ?"),
        el("div",{class:"acc-row",style:"margin-bottom:10px"},el("span",{class:"lbl"},"Grade"),gs),
        el("div",{class:"filters",role:"group","aria-label":"Niveau DEFCON",style:"margin:0 0 12px"},EQ_LVLS.map(x=>el("button",{type:"button",class:"chip dc-chip",style:"--dc:"+DEFCON_COL[x],"aria-pressed":String(x===sl),onclick:()=>{eqDef=x===l?null:x;renderEquip()}},"DEFCON "+x+(x===l?" (actuel)":"")))),
        EQ_CATS.map(([c,lab])=>{const yes=ok.filter(x=>x.cat===c),nop=no.filter(x=>x.cat===c);
          return el("div",{class:"eq-sim"},el("h4",{},lab),
            yes.length?el("ul",{class:"eq-list ok"},yes.map(x=>el("li",{},el("b",{},x.name),x.note?el("small",{}," · "+x.note):null))):el("p",{class:"sup-line"},"Rien d'autorisé."),
            nop.length?el("ul",{class:"eq-list no"},nop.map(x=>el("li",{},x.name,el("small",{}," · "+eqWhy(x,sl))))):null)})));
    }
    if(top.children.length)root.append(top);
    // tableau des règles
    if(items.length){
      const gradeSel=(it,lv)=>{
        const s=el("select",{"aria-label":it.name+" en DEFCON "+lv,class:"eq-sel"+(eqMin(it,lv)===EQ_NONE?" none":""),onchange:ev=>setEqMin(it.id,lv,ev.target.value)},
          GRADES.map(g=>el("option",{value:g.id},g.id==="rookie"?"Tous":"Dès "+g.label)),el("option",{value:EQ_NONE},"Interdit"));
        s.value=eqMin(it,lv);return s};
      const txt=(it,lv)=>{const m=eqMin(it,lv);return el("span",{class:"eq-cell"+(m===EQ_NONE?" none":m==="rookie"?" all":"")},m===EQ_NONE?"Interdit":m==="rookie"?"Tous":"Dès "+gradeLabel(m))};
      const table=el("table",{class:"eq-table"},
        el("thead",{},el("tr",{},el("th",{},"Équipement"),EQ_LVLS.map(x=>el("th",{class:x===l?"cur":"",style:"--dc:"+DEFCON_COL[x]},"DEFCON "+x+(x===l?" ●":""))),can?el("th",{},""):null)),
        el("tbody",{},EQ_CATS.flatMap(([c,lab])=>{const rows=items.filter(x=>x.cat===c);if(!rows.length)return[];
          return[el("tr",{class:"eq-cat"},el("td",{colspan:String(EQ_LVLS.length+(can?2:1))},lab)),
            ...rows.map((it,ri)=>{
              if(can&&eqEdit&&eqEdit.id===it.id){const u=eqEdit;
                const cs=el("select",{"aria-label":"Type",class:"eq-sel",onchange:ev=>{u.cat=ev.target.value}},EQ_CATS.map(([c2,l2])=>el("option",{value:c2},l2.slice(0,-1))));cs.value=u.cat;
                const ni=el("input",{id:"eq-ed-name",maxlength:"60","aria-label":"Nom",value:u.name});ni.addEventListener("input",()=>{u.name=ni.value});
                ni.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();saveEqEdit()}else if(ev.key==="Escape"){eqEdit=null;renderEquip()}});
                const no=el("input",{id:"eq-ed-note",maxlength:"200","aria-label":"Précision",placeholder:"Précision (optionnel)",value:u.note});no.addEventListener("input",()=>{u.note=no.value});
                no.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();saveEqEdit()}});
                return el("tr",{class:"eq-editing"},el("td",{colspan:String(EQ_LVLS.length+2)},el("div",{class:"acc-row"},cs,ni,no,
                  el("button",{type:"button",class:"primary small",onclick:saveEqEdit},"Enregistrer"),el("button",{type:"button",class:"x",onclick:()=>{eqEdit=null;renderEquip()}},"Annuler"))))}
              return el("tr",{},el("td",{},el("div",{class:"eq-name"},
                can?el("span",{class:"eq-ord"},el("button",{type:"button",class:"eq-mv",title:"Monter",disabled:ri===0,onclick:()=>moveEq(it.id,-1)},"▲"),el("button",{type:"button",class:"eq-mv",title:"Descendre",disabled:ri===rows.length-1,onclick:()=>moveEq(it.id,1)},"▼")):null,
                el("span",{},el("b",{},it.name),it.note?el("small",{},it.note):null))),
              EQ_LVLS.map(x=>el("td",{class:x===l?"cur":""},can?gradeSel(it,x):txt(it,x))),
              can?el("td",{class:"eq-act"},
                el("select",{"aria-label":"Même règle pour tous les DEFCON : "+it.name,class:"eq-sel",onchange:ev=>{if(ev.target.value)setEqAll(it.id,ev.target.value)}},
                  el("option",{value:""},"Tous les DEFCON…"),GRADES.map(g=>el("option",{value:g.id},g.id==="rookie"?"Tous":"Dès "+g.label)),el("option",{value:EQ_NONE},"Interdit")),
                el("button",{type:"button",class:"small",onclick:()=>{eqEdit={id:it.id,cat:it.cat,name:it.name,note:it.note||""};renderEquip();setTimeout(()=>{const n=$("#eq-ed-name");if(n)n.focus()},0)}},"Modifier"),
                el("button",{type:"button",class:"x"+(eqDelArmed===it.id?" confirm":""),onclick:()=>delEq(it.id)},eqDelArmed===it.id?"Confirmer":"Retirer")):null)})]})));
      root.append(el("h3",{class:"section-title"},el("span",{class:"stag"},"Règles"),"Grade minimum par niveau DEFCON",el("span",{class:"count"},String(items.length))));
      root.append(el("div",{class:"eq-table-wrap"},table));
      root.append(el("p",{class:"sup-line",style:"margin:6px 0 18px"},can?"Chaque case : le grade à partir duquel c'est autorisé dans ce DEFCON. ▲ ▼ changent l'ordre, « Modifier » change le nom, la précision ou le type. Tout s'applique tout de suite pour tout le monde.":"Seuls les administrateurs peuvent modifier ces règles."));
    }
    if(can){
      const cs=el("select",{id:"eq-new-cat","aria-label":"Type",onchange:ev=>{eqNew.cat=ev.target.value}},EQ_CATS.map(([c,lab])=>el("option",{value:c},lab.slice(0,-1))));cs.value=eqNew.cat;
      const ni=el("input",{id:"eq-new-name",placeholder:"Nom, ex. Taser",maxlength:"60","aria-label":"Nom"});ni.value=eqNew.name;ni.addEventListener("input",()=>{eqNew.name=ni.value});
      ni.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();addEq()}});
      const no=el("input",{id:"eq-new-note",placeholder:"Précision (optionnel)",maxlength:"200","aria-label":"Précision"});no.value=eqNew.note;no.addEventListener("input",()=>{eqNew.note=no.value});
      root.append(el("div",{class:"panel newagent"},el("h3",{},"Ajouter"),cs,ni,no,el("button",{type:"button",class:"primary",onclick:addEq},"Ajouter à la liste")));
    }
    // armes par agent
    if(items.some(x=>x.cat==="arme")&&agents.length){
      const qi=el("input",{type:"search",id:"eq-q",placeholder:"Rechercher un agent…","aria-label":"Rechercher un agent",value:eqQ});
      qi.addEventListener("input",()=>{eqQ=qi.value;renderEquip()});
      const q=normName(eqQ);
      const list=agents.filter(a=>!q||normName(a.name).includes(q)||normName(a.matricule||"").includes(q)).sort((x,y)=>gIdx(y.grade)-gIdx(x.grade)||String(x.name).localeCompare(y.name));
      root.append(el("h3",{class:"section-title"},el("span",{class:"stag"},"Par agent"),"Armes autorisées et enregistrées · DEFCON "+l,el("span",{class:"count"},String(list.length))));
      root.append(el("div",{class:"toolbar"},qi));
      const canOpen=perm("viewAll")||perm("edit");
      root.append(el("div",{class:"eq-agents"},list.map(a=>el("article",{class:"panel eq-ag"},
        el("div",{class:"eq-ag-head"},el("span",{class:"mono-ini","aria-hidden":"true"},initials(a.name)),
          el("div",{},canOpen?el("button",{type:"button",class:"linkish",onclick:()=>openAgent(a.id,null)},a.name):el("b",{},a.name),el("span",{class:"sup-line"},gradeLabel(a.grade)+(a.matricule?" · "+a.matricule:"")))),
        eqAgentBlock(a,true)))));
    }
  });
}


/* ---------- Application sur le téléphone : raccourci sur l'écran d'accueil et vraies notifications (secondaire) ---------- */
const isFramed=document.documentElement.classList.contains("in-frame");
const isStandalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const isIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const isPhone=()=>matchMedia("(pointer:coarse)").matches&&Math.min(screen.width||innerWidth,innerWidth)<=900;
const pushSupported=()=>"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
let swReg=null,installEvt=null,pushBusy=false;
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}},lsSet=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
if("serviceWorker" in navigator&&!isFramed&&location.protocol==="https:")
  navigator.serviceWorker.register("sw.js").then(r=>{swReg=r}).catch(e=>console.warn("service worker",e));
addEventListener("beforeinstallprompt",ev=>{ev.preventDefault();installEvt=ev;renderInstallBanner();renderInstallCta();if(view==="profil")renderPushPanel()});
addEventListener("appinstalled",()=>{installEvt=null;lsSet("lspd-install","done");renderInstallBanner();renderInstallCta();toast("Application installée sur l'écran d'accueil")});
setTimeout(renderInstallCta,0);
// guide d'installation pour chaque téléphone (quand le navigateur ne propose pas de bouton direct)
function installHelp(){
  const ios=isIOS(),android=/android/i.test(navigator.userAgent),samsung=/samsungbrowser/i.test(navigator.userAgent),inApp=/(FBAN|FBAV|Instagram|Discord|Snapchat|Line\/|wv\))/i.test(navigator.userAgent);
  const steps=inApp?["Ce lien est ouvert dans une application (Discord, Instagram…), qui ne permet pas d'installer.","Touche ⋯ ou ⋮ puis « Ouvrir dans le navigateur » (Safari sur iPhone, Chrome sur Android).","Recommence depuis le navigateur."]
    :ios?["Ouvre le site dans Safari (obligatoire sur iPhone).","Touche le bouton Partager ⬆️ en bas de l'écran.","Fais défiler et choisis « Sur l'écran d'accueil ».","Touche « Ajouter » : l'icône LSPD apparaît avec tes applis."]
    :samsung?["Touche le menu ☰ en bas à droite.","Choisis « Ajouter la page à » puis « Écran d'accueil »."]
    :android?["Ouvre le site dans Chrome.","Touche le menu ⋮ en haut à droite.","Choisis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).","Confirme : l'icône LSPD apparaît avec tes applis."]
    :["Dans Chrome ou Edge, clique sur l'icône d'installation à droite de la barre d'adresse (un écran avec une flèche).","Ou ouvre le menu ⋮ puis « Installer LSPD »."];
  const box=el("div",{class:"lightbox install-help",role:"dialog","aria-modal":"true","aria-label":"Installer l'application",tabindex:"-1",onclick:ev=>{if(ev.target===box)box.remove()}},
    el("div",{class:"ih-card"},el("img",{src:"assets/icons/icon-192.png",alt:""}),el("h3",{},"Installer LSPD"),
      el("ol",{},steps.map(t=>el("li",{},t))),
      el("p",{class:"sup-line"},"Une fois installée, ouvre LSPD depuis son icône : le site s'ouvre en plein écran et peut t'envoyer des notifications."),
      el("button",{type:"button",class:"primary",onclick:()=>box.remove()},"Compris")));
  box.addEventListener("keydown",ev=>{if(ev.key==="Escape")box.remove()});
  document.body.append(box);box.focus();
}
function renderInstallCta(){
  const b=$("#install-cta");if(!b)return;
  b.hidden=isFramed||isStandalone()||!(isPhone()||installEvt);
  b.textContent=isPhone()?"📲 Installer l'application sur ce téléphone":"💻 Installer l'application sur cet ordinateur";
}
$("#install-cta")&&$("#install-cta").addEventListener("click",()=>installApp());
async function installApp(){
  if(!installEvt){installHelp();return}
  installEvt.prompt();
  try{const c=await installEvt.userChoice;if(c&&c.outcome==="accepted")lsSet("lspd-install","done")}catch(e){}
  installEvt=null;renderInstallBanner();
}
// bandeau discret, une fois connecté, seulement sur téléphone
function renderInstallBanner(){
  let b=$("#install-banner");
  const snooze=Number(lsGet("lspd-install-later"))||0,state=lsGet("lspd-install");
  const offerInstall=!!me&&!isFramed&&isPhone()&&!isStandalone()&&state!=="never"&&state!=="done"&&Date.now()>snooze;
  const offerPush=!!me&&!isFramed&&isStandalone()&&pushSupported()&&Notification.permission==="default"&&lsGet("lspd-push-ask")!=="never"&&Date.now()>snooze;
  if(!offerInstall&&!offerPush){if(b)b.remove();return}
  if(!b){b=el("div",{class:"install-banner",id:"install-banner",role:"region","aria-label":"Application LSPD"});document.body.append(b)}
  const later=el("button",{type:"button",class:"small",onclick:()=>{lsSet("lspd-install-later",String(Date.now()+7*864e5));renderInstallBanner()}},"Plus tard");
  if(offerPush){
    b.replaceChildren(el("img",{src:"assets/icons/icon-192.png",alt:""}),el("div",{class:"ib-txt"},el("b",{},"Recevoir les notifications ?"),el("span",{},"Messages, mentions et demandes arrivent sur ton téléphone, même appli fermée.")),
      el("div",{class:"ib-act"},el("button",{type:"button",class:"primary small",onclick:pushEnable},"Activer"),
        el("button",{type:"button",class:"small",onclick:()=>{lsSet("lspd-push-ask","never");renderInstallBanner()}},"Non merci")));
    return;
  }
  const how=isIOS()?"Touche ⬆️ Partager puis « Sur l'écran d'accueil »."
    :installEvt?"Ouvre le site comme une application, avec des notifications.":"Menu ⋮ du navigateur puis « Ajouter à l'écran d'accueil ».";
  b.replaceChildren(el("img",{src:"assets/icons/icon-192.png",alt:""}),el("div",{class:"ib-txt"},el("b",{},"Ajouter LSPD à l'écran d'accueil"),el("span",{},how)),
    el("div",{class:"ib-act"},el("button",{type:"button",class:"primary small",onclick:installApp},installEvt?"Installer":"Comment faire ?"),later,
      el("button",{type:"button",class:"x",title:"Ne plus proposer","aria-label":"Ne plus proposer",onclick:()=>{lsSet("lspd-install","never");renderInstallBanner()}},"✕")));
}
// notification dans le centre de notifications du téléphone/ordinateur quand le site est ouvert en arrière-plan
// (l'appli fermée, c'est GitHub Actions qui envoie, avec un peu de retard)
async function phoneAlert(body,link,tag){
  try{
    if(!("Notification" in window)||Notification.permission!=="granted")return;
    // sur téléphone (ou appli installée) : toujours dans le centre de notifications ; sur ordinateur : seulement si le site est en arrière-plan
    if(!document.hidden&&!isPhone()&&!isStandalone())return;
    const reg=swReg||(navigator.serviceWorker&&await navigator.serviceWorker.getRegistration());
    const opt={body:String(body).slice(0,240),icon:"assets/icons/icon-192.png",badge:"assets/icons/badge-96.png",tag:tag||undefined,data:{link:link||"./"}};
    if(reg&&reg.showNotification)await reg.showNotification("LSPD — Centre de commandement",opt);
    else new Notification("LSPD — Centre de commandement",opt);
  }catch(e){console.warn(e)}
}
async function fcmModule(){return import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js")}
async function pushEnable(){
  if(pushBusy||!me)return;
  if(!me.agentId){toast("Ton compte n'est relié à aucune fiche agent : impossible de recevoir les notifications.");return}
  if(!pushSupported()){toast(isIOS()?"Sur iPhone, ajoute d'abord le site à l'écran d'accueil, puis active les notifications depuis l'icône LSPD.":"Ce navigateur ne gère pas les notifications.");return}
  if(isIOS()&&!isStandalone()){toast("Sur iPhone, ajoute d'abord le site à l'écran d'accueil, puis active les notifications depuis l'icône LSPD.");return}
  pushBusy=true;renderPushPanel();
  try{
    const perm=await Notification.requestPermission();
    if(perm!=="granted"){toast(perm==="denied"?"Notifications bloquées : autorise-les dans les réglages du navigateur pour ce site.":"Notifications non activées.");return}
    const reg=swReg||await navigator.serviceWorker.register("sw.js");await navigator.serviceWorker.ready;
    const m=await fcmModule();
    if(!(await m.isSupported())){toast("Ce navigateur ne gère pas les notifications.");return}
    const token=await m.getToken(m.getMessaging(fbApp),{serviceWorkerRegistration:reg});
    if(!token)throw new Error("Aucun jeton de notification reçu.");
    await db.doc("pushTokens/"+token).set({agentId:me.agentId,uid:authUser.uid,createdAt:Date.now(),device:(isIOS()?"iPhone/iPad":/android/i.test(navigator.userAgent)?"Android":"Ordinateur")+(isStandalone()?" (appli)":"")});
    lsSet("lspd-push-token",token);toast("Notifications activées sur cet appareil");
  }catch(e){console.error(e);toast("Impossible d'activer les notifications : "+(e&&e.message||e))}
  finally{pushBusy=false;renderPushPanel();renderInstallBanner()}
}
// à la déconnexion ou sur demande : cet appareil ne reçoit plus rien
async function pushForget(){
  const token=lsGet("lspd-push-token");if(!token)return;
  lsSet("lspd-push-token",null);
  try{await Promise.race([db.doc("pushTokens/"+token).delete(),new Promise(r=>setTimeout(r,2500))])}catch(e){}
  try{const m=await fcmModule();await m.deleteToken(m.getMessaging(fbApp))}catch(e){}
}
async function pushDisable(){pushBusy=true;renderPushPanel();await pushForget();pushBusy=false;toast("Notifications désactivées sur cet appareil");renderPushPanel()}
function renderPushPanel(){
  const p=$("#push-panel");if(!p)return;
  const on=!!lsGet("lspd-push-token")&&pushSupported()&&Notification.permission==="granted";
  const blocked=pushSupported()&&Notification.permission==="denied";
  p.replaceChildren(...[el("h3",{},"Application et notifications sur cet appareil"),
    el("p",{class:"sup-line",style:"margin:-4px 0 10px"},"Facultatif. Installe le site sur l'écran d'accueil de ton téléphone et reçois les notifications du site (messages, mentions, demandes…) même quand il est fermé. Elles peuvent arriver avec quelques minutes de retard."),
    el("div",{class:"acc-row"},
      isStandalone()?el("span",{class:"fchip valide"},"Appli installée"):el("button",{type:"button",class:"small",onclick:installApp},"📲 Installer l'application"),
      on?el("button",{type:"button",class:"small",disabled:pushBusy,onclick:pushDisable},"🔕 Désactiver les notifications")
        :el("button",{type:"button",class:"primary small",disabled:pushBusy||blocked,onclick:pushEnable},pushBusy?"Activation…":"🔔 Activer les notifications")),
    blocked?el("p",{class:"sup-line",style:"margin-top:8px"},"Les notifications sont bloquées pour ce site : autorise-les dans les réglages du navigateur, puis reviens ici."):null,
    isIOS()&&!isStandalone()?el("p",{class:"sup-line",style:"margin-top:8px"},"Sur iPhone et iPad, les notifications ne fonctionnent qu'une fois le site ajouté à l'écran d'accueil (iOS 16.4 ou plus récent)."):null].filter(Boolean));
}




/* ---------- affichage réservé ---------- */
let flash=null,flashTimer=null,flashTick=null;
function setInert(on){[...document.body.children].forEach(n=>{if(n.id!=="flash"&&n.id!=="flash-edit")n.inert=on})}
async function sha256(t){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
const flashLive=()=>!!(flash&&(!flash.until||Date.now()<flash.until));
const flashLocked=()=>flashLive()&&flash.lock===true&&!isOwner&&lsGet("lspd-flash-unlock")!==String(flash.at);
const mmss=ms=>{const t=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(t/3600),m=Math.floor(t%3600/60),x=t%60;return(h?h+" h ":"")+String(m).padStart(h?2:1,"0")+" min "+String(x).padStart(2,"0")+" s"};
function renderFlash(){
  let o=$("#flash");
  const locked=!!me&&flashLocked();
  const show=!!(me&&flashLive()&&(locked||String(flash.at)!==lsGet("lspd-flash-seen")));
  if(!show){if(o){o.remove();setInert(false)}clearInterval(flashTimer);clearInterval(flashTick);return}
  const sig=String(flash.at)+(locked?"L":"");
  if(o&&o.dataset.sig===sig)return;
  if(o)o.remove();clearInterval(flashTimer);clearInterval(flashTick);
  const close=()=>{clearInterval(flashTimer);clearInterval(flashTick);$("#flash")?.remove();setInert(false)};
  const left0=flash.until?el("p",{class:"flash-left",id:"flash-left"},"Fin dans "+mmss(flash.until-Date.now())):null;
  let foot;
  if(locked){
    const inp=el("input",{type:"password",id:"flash-code",autocomplete:"off",placeholder:"Code d'accès","aria-label":"Code d'accès"});
    const err=el("p",{class:"flash-err",id:"flash-err"});
    const go=async()=>{const v=inp.value.trim();if(!v)return;
      if(await sha256(v)===flash.codeHash){lsSet("lspd-flash-unlock",String(flash.at));lsSet("lspd-flash-seen",String(flash.at));close();toast("Accès autorisé")}
      else{err.textContent="Code incorrect.";inp.value="";inp.focus()}};
    inp.addEventListener("keydown",ev=>{if(ev.key==="Enter")go()});
    foot=el("div",{class:"flash-lock"},el("p",{class:"flash-lock-t"},"🔒 Le site est bloqué. Entre le code pour continuer."),el("div",{class:"acc-row",style:"justify-content:center"},inp,el("button",{type:"button",class:"primary",onclick:go},"Déverrouiller")),err);
  }else{
    let left=10;
    foot=el("button",{type:"button",class:"flash-skip",disabled:true,onclick:()=>{lsSet("lspd-flash-seen",String(flash.at));close()}},"Passer ("+left+")");
    flashTimer=setInterval(()=>{left--;if(left>0){foot.textContent="Passer ("+left+")"}else{clearInterval(flashTimer);foot.disabled=false;foot.textContent="Passer";foot.focus()}},1000);
  }
  o=el("div",{class:"flash"+(locked?" locked":""),id:"flash",role:"alertdialog","aria-modal":"true","aria-label":"Message important",tabindex:"-1","data-sig":sig},
    el("div",{class:"flash-in"},el("img",{src:"assets/img/logo.png",alt:"",class:"flash-logo"}),el("p",{class:"flash-txt"},flash.text),flash.by?el("p",{class:"flash-by"},"— "+flash.by):null,left0),foot);
  document.body.append(o);setInert(true);o.focus();
  if(locked)setTimeout(()=>$("#flash-code")?.focus(),50);
  if(flash.until)flashTick=setInterval(()=>{const l=flash&&flash.until?flash.until-Date.now():0;const n=$("#flash-left");if(n)n.textContent="Fin dans "+mmss(l);if(l<=0){close();renderShell()}},1000);
}
let logoTaps=[];
document.querySelector("header img.badge")?.addEventListener("click",()=>{
  const now=Date.now();logoTaps=logoTaps.filter(t=>now-t<3000);logoTaps.push(now);
  if(logoTaps.length>=5&&me&&isOwner){logoTaps=[];openFlashEditor()}
});
function openFlashEditor(){
  if($("#flash-edit"))return;
  const ta=el("textarea",{id:"flash-text",maxlength:"1000",rows:"5",placeholder:"Message affiché en grand sur l'écran de tout le monde…","aria-label":"Message"});
  const dur=el("select",{id:"flash-dur","aria-label":"Durée d'affichage"},[["0","Sans limite de temps"],["5","5 minutes"],["15","15 minutes"],["30","30 minutes"],["60","1 heure"],["120","2 heures"],["360","6 heures"],["1440","24 heures"]].map(([v,l])=>el("option",{value:v},l)));
  const lock=el("input",{type:"checkbox",id:"flash-lock"});
  const code=el("input",{type:"text",id:"flash-codeset",maxlength:"40",autocomplete:"off",placeholder:"Code d'accès (4 caractères min.)","aria-label":"Code d'accès",disabled:true});
  lock.addEventListener("change",()=>{code.disabled=!lock.checked;if(lock.checked)code.focus()});
  const close=()=>{box.remove();setInert(!!$("#flash"))};
  const send=async on=>{
    const text=ta.value.trim().slice(0,1000);
    if(on&&!text){ta.focus();return}
    const locked=on&&lock.checked,c=code.value.trim();
    if(locked&&c.length<4){toast("Choisis un code d'au moins 4 caractères pour bloquer le site.");code.focus();return}
    const now=Date.now(),mins=+dur.value||0;
    const d={text:on?text:"",at:now,by:on?(agentName(me.agentId)||me.name||me.id).slice(0,60):"",active:on};
    if(on&&mins)d.until=now+mins*60000;
    if(locked){d.lock=true;d.codeHash=await sha256(c)}
    try{await db.doc("config/flash").set(d);
      toast(!on?"Message retiré":locked?"Site bloqué : seuls ceux qui ont le code peuvent entrer"+(mins?" (pendant "+dur.selectedOptions[0].textContent+")":""):"Message affiché à tout le monde"+(mins?" pendant "+dur.selectedOptions[0].textContent:""));close()}catch(e){fail(e)}
  };
  const box=el("div",{class:"lightbox flash-edit",id:"flash-edit",role:"dialog","aria-modal":"true","aria-label":"Message plein écran",tabindex:"-1",onclick:ev=>{if(ev.target===box)close()}},
    el("div",{class:"ih-card"},el("h3",{},"Message plein écran"),ta,
      el("div",{class:"flash-opts"},
        el("label",{},"Durée ",dur),
        el("label",{class:"flash-lockopt"},lock," Bloquer tout le site (sauf propriétaires et personnes qui ont le code)"),
        code),
      el("div",{class:"acc-row",style:"justify-content:center"},
        el("button",{type:"button",class:"primary",onclick:()=>send(true)},"Afficher à tout le monde"),
        flashLive()?el("button",{type:"button",class:"small danger",onclick:()=>send(false)},flash.lock?"Débloquer le site et retirer le message":"Retirer le message en cours"):null,
        el("button",{type:"button",class:"small",onclick:close},"Annuler"))));
  box.addEventListener("keydown",ev=>{if(ev.key==="Escape")close()});
  document.body.append(box);setInert(true);box.inert=false;ta.focus();
}

/* ---------- notification de test ---------- */
async function testNotif(){
  if(!("Notification" in window)){toast("Ce navigateur ne gère pas les notifications.");return}
  if(isIOS()&&!isStandalone()){toast("Sur iPhone, installe d'abord l'application (Partager › Sur l'écran d'accueil), puis teste depuis l'icône LSPD.");return}
  let p=Notification.permission;
  if(p==="default")p=await Notification.requestPermission();
  if(p!=="granted"){toast("Les notifications sont bloquées pour ce site : autorise-les dans les réglages du navigateur ou du téléphone.");return}
  try{
    const reg=swReg||(navigator.serviceWorker&&await navigator.serviceWorker.getRegistration());
    const opt={body:"Notification de test ✅ Si tu la vois dans le centre de notifications, tout fonctionne.",icon:"assets/icons/icon-192.png",badge:"assets/icons/badge-96.png",tag:"lspd-test",data:{link:"#accueil"}};
    if(reg&&reg.showNotification)await reg.showNotification("LSPD — Centre de commandement",opt);else new Notification("LSPD — Centre de commandement",opt);
    toast("Notification de test envoyée : regarde le centre de notifications de l'appareil.");
  }catch(e){toast("Impossible d'afficher la notification de test : "+(e&&e.message||e))}
}
$("#notif-test")?.addEventListener("click",ev=>{ev.stopPropagation();testNotif()});

/* ---------- raccourcis clavier : / chercher, Échap fermer, Ctrl+Entrée enregistrer ---------- */
const typing=n=>n&&(/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)||n.isContentEditable);
document.addEventListener("keydown",ev=>{
  if(!me||ev.defaultPrevented)return;
  const t=ev.target;
  if(ev.key==="/"&&!typing(t)&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey){
    const v=$("#v-"+view),box=detail?null:v&&[...v.querySelectorAll('input[type="search"],input[id="q"],input[id="fq"]')].find(n=>n.offsetParent);
    if(box){ev.preventDefault();box.focus();box.select()}
    return;
  }
  if((ev.ctrlKey||ev.metaKey)&&ev.key==="Enter"&&typing(t)){
    const form=t.closest("form");
    if(form){ev.preventDefault();form.requestSubmit?form.requestSubmit():form.querySelector('[type="submit"]')?.click();return}
    const zone=t.closest(".bul-edit,.ct-compose,.panel,.sheet,.fblock,.dt-sec");
    const btn=zone&&[...zone.querySelectorAll("button.primary")].find(b=>!b.disabled&&b.offsetParent);
    if(btn){ev.preventDefault();btn.click()}
    return;
  }
  if(ev.key==="Escape"){
    if(document.querySelector(".lightbox"))return;
    const np=$("#notif-panel");if(np&&!np.hidden){np.hidden=true;return}
    if(detail){closeAgent();return}
    if(typing(t))t.blur();
  }
});
/* ---------- textes d'explication repliés derrière ⓘ ---------- */
const ledesOpen=()=>lsGet("lspd-ledes")==="open";
function decorateLedes(root){
  (root||document).querySelectorAll(".view-head:not(.home-head)").forEach(h=>{
    const lede=h.querySelector(".lede");if(!lede||h.querySelector(".info-btn"))return;
    const t=h.querySelector("h2");if(!t)return;
    const b=el("button",{type:"button",class:"info-btn","aria-label":"Afficher l'explication de la page",title:"Explication de la page","aria-expanded":String(ledesOpen()),
      onclick:()=>{lsSet("lspd-ledes",ledesOpen()?"closed":"open");document.documentElement.classList.toggle("ledes-open",ledesOpen());document.querySelectorAll(".info-btn").forEach(x=>x.setAttribute("aria-expanded",String(ledesOpen())))}},"ⓘ");
    t.append(b);
  });
}
document.documentElement.classList.toggle("ledes-open",ledesOpen());
new MutationObserver(()=>decorateLedes($("#app"))).observe(document.getElementById("app"),{childList:true,subtree:true});


/* ---------- Bloc-notes des opérations : infos et photos partagées entre tous les agents ---------- */
let ops=[],opQ="",opOpen=null,opEdit=null,opSaving=false;const OP_IMG_MAX=12;
// deux bloc-notes : celui de tous les agents (ops) et les notes privées de chacun (pnotes),
// que seul leur auteur écrit et que l'administration peut consulter
let opMode="pub",opsAdm=[],opsAdmUnsub=null,opsAdmOn=false,pnAll=false;
const opColl=()=>opMode==="adm"?"pnotes":"ops";
const opItems=()=>opMode==="adm"?(pnAll&&perm("admin")?opsAdm:opsAdm.filter(n=>n.by===me.id)):ops;
function syncOpsAdm(){
  const want=!me?false:perm("admin")?"all":"me:"+me.id;if(want===opsAdmOn)return;
  if(opsAdmUnsub){try{opsAdmUnsub()}catch(e){}opsAdmUnsub=null}opsAdm=[];opsAdmOn=want;
  if(!want)return;
  const cb=s=>{opsAdm=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()};
  opsAdmUnsub=want==="all"?db.collection("pnotes").onSnapshot(cb,e=>console.error(e)):db.where("pnotes","by",me.id).onSnapshot(cb,e=>console.error(e));
}
const opCan=n=>!!me&&(opMode==="adm"?(!n||n.by===me.id):(perm("edit")||canFormation()||(n&&n.by===me.id)));
function opEditor(){
  const key="op-"+(opEdit.id||"new"),rer=()=>renderOps(),tools=imgTools(key,rer);
  const kept=opEdit.imgs||[];IMG_LIMIT[key]=OP_IMG_MAX-kept.length;
  const ti=el("input",{id:"op-title",maxlength:"100",placeholder:"Nom de l'opération (ex. Braquage Fleeca — 08/12)","aria-label":"Titre"});ti.value=opEdit.title;ti.addEventListener("input",()=>{opEdit.title=ti.value});
  const pl=el("input",{id:"op-place",maxlength:"80",placeholder:"Lieu (facultatif)","aria-label":"Lieu"});pl.value=opEdit.place;pl.addEventListener("input",()=>{opEdit.place=pl.value});
  const bo=el("textarea",{id:"op-body",maxlength:"8000",rows:"10",placeholder:"Toutes les informations utiles : briefing, unités, plaques, suspects, déroulé, consignes…","aria-label":"Contenu"});
  bo.value=opEdit.body;bo.addEventListener("input",()=>{opEdit.body=bo.value});bo.addEventListener("paste",pasteImg(key,rer));
  const keptRow=kept.length?el("div",{class:"img-pend-row bul-kept"},kept.map((id,i)=>el("div",{class:"img-pend"},imgEl(id),
    el("button",{type:"button",class:"x","aria-label":"Retirer cette photo",onclick:()=>{opEdit.removed=[...(opEdit.removed||[]),id];opEdit.imgs=kept.filter((_,j)=>j!==i);rer()}},"✕")))):null;
  const n=kept.length+(pendImg[key]||[]).length;
  return el("section",{class:"panel op-edit"},el("h3",{},opEdit.id?"Modifier la note":"Nouvelle note d'opération"),ti,pl,bo,keptRow,tools.prev,
    el("div",{class:"acc-row"},tools.inp,el("button",{type:"button",class:"small",disabled:n>=OP_IMG_MAX||imgBusy===key,onclick:()=>tools.inp.click()},imgBusy===key?"Préparation…":"📷 Ajouter des photos"),
      el("span",{class:"sup-line"},n+" / "+OP_IMG_MAX+" photos · Ctrl+V pour coller une capture"),el("span",{class:"grow"}),
      el("button",{type:"button",class:"small",onclick:()=>{delete pendImg[key];opEdit=null;renderOps()}},"Annuler"),
      el("button",{type:"button",class:"primary",disabled:opSaving,onclick:opSave},opSaving?"Enregistrement…":opEdit.id||opMode==="adm"?"Enregistrer":"Publier")));
}
async function opSave(){
  if(!opEdit||opSaving)return;
  const ed=opEdit,title=ed.title.trim().replace(/\s+/g," ").slice(0,100),body=ed.body.trim().slice(0,8000),place=ed.place.trim().slice(0,80);
  if(!title){toast("Donne un titre à la note.");$("#op-title")?.focus();return}
  const key="op-"+(ed.id||"new");
  opSaving=true;renderOps();
  const by=(agentName(me.agentId)||me.name||me.id).slice(0,60);
  try{
    ed.imgs=ed.imgs||[];
    while((pendImg[key]||[]).length&&ed.imgs.length<OP_IMG_MAX){ed.imgs.push(await uploadImage(pendImg[key][0]));pendImg[key].shift()}
    if(pendImg[key]&&!pendImg[key].length)delete pendImg[key];
    if(ed.id){await db.doc(opColl()+"/"+ed.id).update({title,body,place,imgs:[...ed.imgs],updatedAt:Date.now(),updatedBy:by});
      (ed.removed||[]).forEach(id=>db.doc("images/"+id).delete().catch(()=>{}));toast("Note enregistrée");if(opMode!=="adm")audit("Bloc-notes modifié",title)}
    else{const r=await db.collection(opColl()).add({title,body,place,imgs:[...ed.imgs],by:me.id,byName:by,createdAt:Date.now()});opOpen=r.id;toast(opMode==="adm"?"Note enregistrée":"Note publiée");if(opMode!=="adm")audit("Bloc-notes : note ajoutée",title)}
    opEdit=null;delete pendImg[key];
  }catch(e){fail(e)}
  opSaving=false;renderOps();
}
function opDelete(n){
  if(!opCan(n))return;
  undoable("Note « "+n.title+" » supprimée",n.id,async()=>{await db.doc(opColl()+"/"+n.id).delete();(n.imgs||[]).forEach(id=>db.doc("images/"+id).delete().catch(()=>{}));if(opMode!=="adm")audit("Bloc-notes : note supprimée",n.title)});
}
/* ---------- dispatch : agents en service et unités ----------
   Un document par agent en service (duty/{agentId}) : { on, unit, off, at, by }.
   Une unité n'existe que par ses membres (même identifiant « unit »).
   Patrouille : son nom suit le nombre d'agents (1 Lincoln, 2 Adam, 3 Tango, 4 X-Ray).
   Unité spécialisée (Mary, Henry, SWAT, DOA) : nom fixe, jusqu'à 4 agents.
   Indicatif = nom + matricule du plus haut gradé. « off » = en service mais hors patrouille (bureau…). */
let duty=[],dspPick=new Set(),dspQ="",dutyPrevUnit;
const PATROL=[{id:"lincoln",label:"Lincoln",size:1},{id:"adam",label:"Adam",size:2},{id:"tango",label:"Tango",size:3},{id:"xray",label:"X-Ray",size:4}];
const SPEC=[{id:"mary",label:"Mary",size:4,spec:true},{id:"henry",label:"Henry",size:4,spec:true},{id:"swat",label:"SWAT",size:4,spec:true},{id:"doa",label:"DOA",size:4,spec:true}];
const UNIT_MAX=4;
// Tango (3) et X-Ray (4) peuvent être désactivés par le dispatcheur : les patrouilles s'arrêtent alors à 2 ou 3 agents
const dspCfg=()=>Array.isArray(cfg.dispatch)?cfg.dispatch:[];
const noTango=()=>dspCfg().includes("notango");
const noXray=()=>noTango()||dspCfg().includes("noxray");
const patrolMax=()=>noTango()?2:noXray()?3:4;
const unitMax=u=>u&&u.spec?UNIT_MAX:patrolMax();
// couverture : de 2 à 6 agents en patrouille, que des Adam ; de 7 à 11, une Tango permise ; à partir de 12, deux Tango
const patrolCount=()=>duty.filter(d=>onPatrol(d)&&agents.some(a=>a.id===d.id)).length;
const tangoQuota=(n=patrolCount())=>noTango()?0:n>=12?2:n>=7?1:0;
async function setDspType(key,off){
  if(!canDispatch())return;
  let items=dspCfg().filter(x=>x!==key);if(off)items.push(key);
  if(key==="notango"&&!off)items=items.filter(x=>x!=="noxray"||dspCfg().includes("noxray"));
  try{await db.doc("config/dispatch").set({items});toast((key==="notango"?"Tango":"X-Ray")+(off?" désactivé":" réactivé"));audit("Dispatch : "+(key==="notango"?"Tango":"X-Ray")+(off?" désactivé":" réactivé"),"")}catch(e){fail(e)}
}
const unitPrefix=u=>String(u||"").split("_")[0];
const isUnitId=u=>/^(lincoln|adam|tango|xray|mary|henry|swat|doa)_[a-z0-9]+$/.test(String(u||""));
const specOf=u=>SPEC.find(t=>t.id===unitPrefix(u));
const patrolFor=n=>PATROL[Math.max(0,Math.min(PATROL.length,n)-1)];
const canDispatch=()=>perm("dispatch")||perm("admin");
const dutyOf=id=>duty.find(d=>d.id===id);
const gradeRank=a=>a?GRADES.findIndex(g=>g.id===a.grade):-1;
const isRookie=a=>!!a&&a.grade==="rookie";
const onPatrol=d=>d&&!d.off;
function unitsNow(){
  const m=new Map();
  duty.filter(d=>onPatrol(d)&&isUnitId(d.unit)&&agents.some(a=>a.id===d.id)).forEach(d=>{if(!m.has(d.unit))m.set(d.unit,[]);m.get(d.unit).push(agents.find(a=>a.id===d.id))});
  const bigNow=[...m.entries()].filter(([id,mem])=>!specOf(id)&&mem.length>=3).length,quota=tangoQuota();
  return[...m.entries()].map(([id,mem])=>{
    mem.sort((a,b)=>gradeRank(b)-gradeRank(a)||String(a.matricule||"zz").localeCompare(String(b.matricule||"zz"),"fr",{numeric:true})||String(a.name).localeCompare(b.name));
    const sp=specOf(id),t=sp||patrolFor(mem.length),lead=mem[0];
    return{id,t,spec:!!sp,mem,lead,call:t.label.toUpperCase()+"-"+(lead&&lead.matricule?lead.matricule:"??"),full:sp?mem.length>=UNIT_MAX:(mem.length>=patrolMax()||(mem.length===2&&bigNow>=quota)),rookies:mem.filter(isRookie).length};
  }).sort((a,b)=>(a.spec-b.spec)||gradeRank(b.lead)-gradeRank(a.lead)||a.call.localeCompare(b.call,"fr",{numeric:true}));
}
const newUnitId=(t="adam")=>t+"_"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const canMove=id=>canDispatch()||(me&&me.agentId===id);
const byGradeDesc=(a,b)=>gradeRank(b)-gradeRank(a)||String(a.matricule||"zz").localeCompare(String(b.matricule||"zz"),"fr",{numeric:true})||String(a.name).localeCompare(b.name);
const freeAgents=()=>duty.filter(d=>onPatrol(d)&&!isUnitId(d.unit)).map(d=>agents.find(a=>a.id===d.id)).filter(Boolean).sort(byGradeDesc);
// indicatif qu'aura l'unité si on y ajoute l'agent (pour la notification)
function callAfter(unitId,addId){
  const u=unitsNow().find(x=>x.id===unitId),mem=[...(u?u.mem.filter(a=>a.id!==addId):[]),agents.find(a=>a.id===addId)].filter(Boolean);
  mem.sort((a,b)=>gradeRank(b)-gradeRank(a)||String(a.matricule||"zz").localeCompare(String(b.matricule||"zz"),"fr",{numeric:true}));
  const t=specOf(unitId)||patrolFor(mem.length);
  return{call:t.label.toUpperCase()+"-"+(mem[0]&&mem[0].matricule?mem[0].matricule:"??"),others:mem.filter(a=>a.id!==addId).map(a=>a.name)};
}
// enregistre la place d'un agent ; prévient l'agent quand c'est quelqu'un d'autre qui le déplace
async function place(id,unit,extra,silent){
  const cur=dutyOf(id)||{};
  await db.doc("duty/"+id).set({on:true,unit:unit||null,off:extra&&"off" in extra?extra.off:!!cur.off,at:cur.at||Date.now(),by:me.name||me.id});
  if(!silent&&me&&id!==me.agentId&&(unit||null)!==(cur.unit||null)){
    if(unit){const c=callAfter(unit,id);notify(id,"Dispatch : tu passes en "+c.call+(c.others.length?" avec "+c.others.join(", "):" (seul)")+".","dispatch")}
    else notify(id,"Dispatch : tu as été retiré de ton unité (toujours en service).","dispatch");
  }
}
async function dutySet(id,patch,msg){
  if(!canMove(id))return;
  try{await place(id,"unit" in patch?patch.unit:(dutyOf(id)||{}).unit,patch);if(msg)toast(msg)}catch(e){fail(e)}
}
async function dutyClear(id){
  if(!canMove(id))return;
  try{await db.doc("duty/"+id).delete();if(me&&id!==me.agentId)notify(id,"Dispatch : fin de service (clear).","dispatch");toast((me&&me.agentId===id?"Tu es":agentName(id)+" est")+" clear : fin de service.")}catch(e){fail(e)}
}
async function joinUnit(id,unitId){
  const u=unitsNow().find(x=>x.id===unitId);
  if(u&&u.full&&!u.mem.some(a=>a.id===id)){toast(u.spec||u.mem.length>=patrolMax()?"L'unité "+u.call+" est déjà complète ("+unitMax(u)+" agents"+(u.spec?"":noTango()?" : Tango et X-Ray désactivés":noXray()?" : X-Ray désactivé":"")+").":"Pas de Tango de plus : "+(tangoQuota()?tangoQuota()+" Tango maximum avec "+patrolCount()+" agents en patrouille.":"de 2 à 6 agents en patrouille, on garde des Adam pour la couverture."));return}
  if(!canMove(id))return;
  try{await place(id,unitId);toast(agentName(id)+" passe en "+callAfter(unitId,id).call)}catch(e){fail(e)}
}
async function newUnit(id,type){if(!canMove(id))return;try{await place(id,newUnitId(type||"adam"))}catch(e){fail(e)}}
// hors patrouille : reste en service mais n'est compté dans aucune unité ni dans la répartition
async function setOff(id,off){
  if(!canMove(id))return;
  try{await place(id,off?null:(dutyOf(id)||{}).unit,{off});toast(agentName(id)+(off?" : hors patrouille":" : de retour en patrouille, en attente d'une unité"))}catch(e){fail(e)}
}
/* placement automatique d'un nouvel arrivant (le choix le plus judicieux) :
   rookie : avec son tuteur s'il a de la place, sinon avec un agent seul (Lincoln) sans rookie, sinon dans le plus petit groupe sans rookie ;
   confirmé : avec son rookie en attente, sinon un rookie en attente, sinon il complète un agent seul (le grade le plus éloigné du sien),
   sinon il rejoint un binôme qui encadre un rookie, sinon il part seul (Lincoln). */
async function placeNewcomer(id){
  const a=agents.find(x=>x.id===id),d=dutyOf(id);if(!a||(d&&(d.off||isUnitId(d.unit))))return;
  const units=unitsNow().filter(u=>!u.spec&&!u.full),free=freeAgents().filter(x=>x.id!==id);
  const gap=u=>Math.abs(gradeRank(u.lead)-gradeRank(a));
  let target=null,partner=null,why="";
  if(isRookie(a)){
    target=units.find(u=>a.supervisor&&u.mem.some(m=>m.id===a.supervisor))||null;if(target)why="avec son tuteur";
    if(!target){target=units.filter(u=>u.mem.length===1&&!u.rookies).sort((x,y)=>gradeRank(y.lead)-gradeRank(x.lead))[0]||null;if(target)why="encadré"}
    if(!target){target=units.filter(u=>!u.rookies).sort((x,y)=>x.mem.length-y.mem.length||gradeRank(y.lead)-gradeRank(x.lead))[0]||null;if(target)why="encadré"}
    if(!target){partner=free.filter(x=>!isRookie(x)).sort((x,y)=>(y.id===a.supervisor)-(x.id===a.supervisor)||gradeRank(y)-gradeRank(x))[0]||null;if(partner)why="encadré"}
  }else{
    partner=free.find(x=>isRookie(x)&&x.supervisor===id)||free.find(isRookie)||null;if(partner)why=partner.supervisor===id?"avec son rookie":"encadre un rookie";
    if(!partner){const ownRk=units.find(u=>u.rookies&&u.mem.some(m=>m.supervisor===id)&&u.mem.length<3);if(ownRk){target=ownRk;why="avec son rookie"}}
    if(!partner&&!target){target=units.filter(u=>u.mem.length===1&&!u.rookies).sort((x,y)=>gap(y)-gap(x))[0]||null;if(target)why="binôme"}
    if(!partner&&!target){partner=free.filter(x=>!isRookie(x)).sort((x,y)=>Math.abs(gradeRank(y)-gradeRank(a))-Math.abs(gradeRank(x)-gradeRank(a)))[0]||null;if(partner)why="binôme"}
  }
  try{
    if(target){await place(id,target.id);toast(a.name+" placé en "+callAfter(target.id,id).call+" ("+why+")")}
    else if(partner){const u=newUnitId("adam");await place(partner.id,u,null,true);await place(id,u,null,true);
      const lead=gradeRank(partner)>gradeRank(a)?partner:a,call="ADAM-"+(lead.matricule||"??");
      [[partner,a],[a,partner]].forEach(([x,y])=>{if(me&&x.id!==me.agentId)notify(x.id,"Dispatch : tu passes en "+call+" avec "+y.name+".","dispatch")});
      toast(a.name+" et "+partner.name+" forment "+call+" ("+why+")")}
    else{await place(id,newUnitId("lincoln"));toast(a.name+" part seul pour l'instant (Lincoln)")}
  }catch(e){fail(e)}
}
// répartition automatique de tous les agents en patrouille sans unité :
// 1. chaque tuteur avec son rookie ; 2. les autres rookies avec un agent confirmé (jamais deux rookies ensemble) ;
// 3. binômes équilibrés (le plus gradé avec le moins gradé) ; 4. un confirmé seul part en Lincoln, un rookie seul complète un binôme sans rookie.
function planDispatch(){
  const free=freeAgents();
  const byGrade=(x,y)=>gradeRank(y)-gradeRank(x)||String(x.name).localeCompare(y.name);
  let rookies=free.filter(isRookie),pros=free.filter(a=>!isRookie(a)).sort(byGrade);
  const groups=[];
  const take=(list,a)=>{const i=list.indexOf(a);if(i>=0)list.splice(i,1)};
  for(const sup of [...pros]){const r=rookies.find(x=>x.supervisor===sup.id);if(!r)continue;take(rookies,r);take(pros,sup);groups.push({mem:[sup,r],why:"tuteur"})}
  rookies.sort(byGrade);
  for(const r of [...rookies]){if(!pros.length)break;const p=pros.shift();take(rookies,r);groups.push({mem:[p,r],why:"encadrement"})}
  while(pros.length>=2){const hi=pros.shift(),lo=pros.pop();groups.push({mem:[hi,lo],why:"équilibre"})}
  // Tango encore permises (couverture) : celles déjà formées comptent
  let tangoLeft=Math.max(0,tangoQuota()-unitsNow().filter(u=>!u.spec&&u.mem.length>=3).length);
  const load=g=>g.mem.filter(isRookie).length;
  if(pros.length){const p=pros.shift();
    const g=tangoLeft>0&&patrolMax()>=3?groups.filter(g=>g.mem.length===2).sort((x,y)=>load(x)-load(y)||gradeRank(x.mem[0])-gradeRank(y.mem[0]))[0]:null;
    if(g){g.mem.push(p);tangoLeft--}else groups.push({mem:[p],why:"seul"})}
  for(const r of rookies){
    // un rookie n'est jamais seul : il complète une unité même au-delà du quota de Tango
    const target=groups.filter(g=>g.mem.length<Math.min(3,patrolMax())&&!g.mem.every(isRookie)).sort((x,y)=>load(x)-load(y)||gradeRank(y.mem[0])-gradeRank(x.mem[0]))[0];
    if(target){if(target.mem.length===2){if(tangoLeft>0)tangoLeft--;else target.extra=true}target.mem.push(r)}else groups.push({mem:[r],why:"aucun encadrant libre"});
  }
  return groups;
}
async function autoDispatch(){
  if(!canDispatch())return;
  const groups=planDispatch();
  if(!groups.length){toast("Personne n'attend d'unité : tous les agents en patrouille sont déjà placés.");return}
  try{
    for(const g of groups){const u=newUnitId("adam");for(const a of g.mem)await place(a.id,u,null,true);
      const lead=[...g.mem].sort((x,y)=>gradeRank(y)-gradeRank(x))[0],call=patrolFor(g.mem.length).label.toUpperCase()+"-"+(lead.matricule||"??");
      g.mem.forEach(a=>{const o=g.mem.filter(x=>x!==a).map(x=>x.name);if(me&&a.id!==me.agentId)notify(a.id,"Dispatch : tu passes en "+call+(o.length?" avec "+o.join(", "):" (seul)")+".","dispatch")})}
    const tut=groups.filter(g=>g.why==="tuteur").length,alone=groups.filter(g=>g.why==="aucun encadrant libre").length,ext=groups.filter(g=>g.extra).length;
    toast("Répartition faite : "+plural(groups.length,"unité")+(tut?" · "+tut+" tuteur"+(tut>1?"s":"")+" avec leur rookie":"")+(ext?" · Tango en plus pour encadrer un rookie":"")+(alone?" · ⚠ "+alone+" rookie sans encadrant":""));
    audit("Dispatch : répartition automatique",plural(groups.length,"unité"))
  }catch(e){fail(e)}
}
async function clearAll(){
  if(!canDispatch())return;
  if(!dspPick.has("__all")){dspPick.add("__all");renderDispatch();setTimeout(()=>{dspPick.delete("__all");renderDispatch()},4000);return}
  dspPick.delete("__all");
  try{for(const d of duty){await db.doc("duty/"+d.id).delete();if(me&&d.id!==me.agentId)notify(d.id,"Dispatch : fin de service (clear).","dispatch")}toast("Tout le monde est clear");audit("Dispatch : fin de service pour tous",plural(duty.length,"agent"))}catch(e){fail(e)}
}
async function takeDuty(id){
  if(!canMove(id))return;
  try{await db.doc("duty/"+id).set({on:true,unit:null,off:false,at:Date.now(),by:me.name||me.id});toast((me&&me.agentId===id?"Tu es":agentName(id)+" est")+" en service, en attente du dispatch.")}catch(e){fail(e)}
}
async function addOnDuty(){
  if(!canDispatch())return;
  const ids=[...dspPick].filter(x=>x!=="__all"&&!dutyOf(x));
  if(!ids.length){toast("Coche les agents présents.");return}
  try{
    for(const id of ids)await db.doc("duty/"+id).set({on:true,unit:null,off:false,at:Date.now(),by:me.name||me.id});
    dspPick.clear();
    toast(plural(ids.length,"agent")+" en service, en attente du dispatch automatique.");
  }catch(e){fail(e)}
}
// passer une unité entière en unité spécialisée (ou la remettre en patrouille)
const canRetype=u=>canDispatch()||(u.mem.length===1&&me&&u.mem[0].id===me.agentId);
async function retypeUnit(u,type){
  const nt=type==="patrol"?"adam":type;if(!canRetype(u)||(type==="patrol"&&!u.spec)||type===unitPrefix(u.id))return;
  const nu=newUnitId(nt);
  const nc=(specOf(nu)||patrolFor(u.mem.length)).label.toUpperCase()+"-"+(u.lead&&u.lead.matricule?u.lead.matricule:"??");
  try{for(const a of u.mem){await place(a.id,nu,null,true);if(me&&a.id!==me.agentId)notify(a.id,"Dispatch : ton unité "+u.call+" devient "+nc+".","dispatch")}toast(u.call+" devient "+nc);audit("Dispatch : unité changée",u.call+" → "+(type==="patrol"?"patrouille":type))}catch(e){fail(e)}
}
// glisser-déposer : un agent vers une unité, vers « sans unité » ou vers une nouvelle unité
let dspDrag=null;
function dragSrc(node,id){
  if(!canMove(id))return node;
  node.setAttribute("draggable","true");node.classList.add("dsp-drag");
  node.addEventListener("dragstart",ev=>{dspDrag=id;ev.dataTransfer.effectAllowed="move";try{ev.dataTransfer.setData("text/plain",id)}catch(e){}node.classList.add("dragging")});
  node.addEventListener("dragend",()=>{dspDrag=null;node.classList.remove("dragging");document.querySelectorAll(".dsp-over").forEach(n=>n.classList.remove("dsp-over"))});
  return node;
}
function dropZone(node,onDrop){
  node.addEventListener("dragover",ev=>{if(!dspDrag)return;ev.preventDefault();ev.dataTransfer.dropEffect="move";node.classList.add("dsp-over")});
  node.addEventListener("dragleave",ev=>{if(!node.contains(ev.relatedTarget))node.classList.remove("dsp-over")});
  node.addEventListener("drop",ev=>{ev.preventDefault();node.classList.remove("dsp-over");const id=dspDrag;dspDrag=null;if(id)onDrop(id)});
  return node;
}
function unitPicker(id,cur){
  const sel=el("select",{"aria-label":"Unité de "+agentName(id),onchange:ev=>{const v=ev.target.value;ev.target.value="";if(!v)return;if(v==="new")newUnit(id,"adam");else if(v==="none")dutySet(id,{unit:null});else joinUnit(id,v)}},
    el("option",{value:""},cur?"Changer d'unité…":"Choisir une unité…"),
    el("option",{value:"new"},"Nouvelle unité (seul pour commencer)"),
    unitsNow().filter(u=>!u.full&&u.id!==cur).map(u=>el("option",{value:u.id},"Rejoindre "+u.call+" ("+u.mem.length+"/"+unitMax(u)+")")),
    cur?el("option",{value:"none"},"Quitter l'unité (rester en service)"):null);
  return sel;
}
function agentLine(a,extra){
  const g=GRADES.find(x=>x.id===a.grade);
  return el("div",{class:"dsp-ag"},el("span",{class:"dsp-name"},el("b",{},a.name,isRookie(a)?el("span",{class:"dsp-rk"},"Rookie"):null),el("small",{},(g?g.label:"")+(a.matricule?" · "+a.matricule:""))),extra||null);
}
const offBox=(id,d)=>canMove(id)?el("label",{class:"dsp-off",title:"Coché : en service mais pas en patrouille (bureau, accueil…), il n'est compté dans aucune unité"},
  el("input",{type:"checkbox",checked:!!(d&&d.off),onchange:ev=>setOff(id,ev.target.checked)})," Hors patrouille"):null;
// suivi de ma place (la notification envoyée par celui qui me déplace s'affiche à l'écran et sur le téléphone)
function dutyWatch(){if(!me||!me.agentId)return;const d=dutyOf(me.agentId);dutyPrevUnit=d&&onPatrol(d)&&isUnitId(d.unit)?d.unit:null}
function renderDispatch(){
  const root=$("#v-dispatch");if(!root)return;
  const units=unitsNow(),mine=me&&me.agentId,myDuty=mine&&dutyOf(mine),cd=canDispatch();
  const free=freeAgents(),offs=duty.filter(d=>d.off).map(d=>agents.find(a=>a.id===d.id)).filter(Boolean).sort(byGradeDesc);
  keepFocus(()=>{
    const head=el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Opérations"),el("h2",{},"Dispatch"),
      el("p",{class:"lede"},"Les unités prennent leur nom selon le nombre d'agents : Lincoln (seul), Adam (2)"+(noTango()?"":", Tango (3)")+(noXray()?"":", X-Ray (4)")+". On privilégie les Adam pour la couverture : une Tango à partir de 7 agents en patrouille, deux à partir de 12. Une unité peut passer en Mary, Henry, SWAT ou DOA. L'indicatif prend le matricule du plus haut gradé. En prenant son service, un agent attend le dispatch automatique, sauf s'il part seul ou rejoint une unité lui-même ; « Hors patrouille » le retire des unités sans finir son service.")),
      el("div",{class:"stats"},el("div",{class:"stat"},el("b",{},String(duty.length-offs.length)),el("span",{},"En patrouille")),el("div",{class:"stat good"},el("b",{},String(units.length)),el("span",{},"Unités")),
        el("div",{class:"stat warn"},el("b",{},String(free.length)),el("span",{},"Sans unité")),el("div",{class:"stat"},el("b",{},String(offs.length)),el("span",{},"Hors patrouille"))));
    let meBox=null;
    if(mine){
      const myUnit=myDuty&&units.find(u=>u.id===myDuty.unit);
      meBox=el("section",{class:"panel dsp-me"},el("h3",{},"Mon service"),
        !myDuty?el("div",{class:"acc-row"},el("span",{class:"sup-line"},"Tu n'es pas en service. En le prenant, tu attends le dispatch automatique, ou tu pars seul et tu rejoins une unité toi-même."),el("button",{type:"button",class:"primary",onclick:()=>takeDuty(mine)},"Prendre mon service"))
        :el("div",{},
          el("p",{class:"dsp-state"},myDuty.off?"En service, hors patrouille.":myUnit?["Tu es dans ",el("b",{class:"dsp-call"},myUnit.call),myUnit.mem.length>1?" avec "+myUnit.mem.filter(a=>a.id!==mine).map(a=>a.name).join(", "):" (seul)"]:"En service, sans unité."),
          myDuty.off?null:el("div",{class:"dsp-btns"},
            el("button",{type:"button",class:"chip",onclick:()=>newUnit(mine,"adam")},"Partir seul (nouvelle unité)"),
            units.filter(u=>!u.full&&u.id!==myDuty.unit).map(u=>el("button",{type:"button",class:"chip dsp-join",onclick:()=>joinUnit(mine,u.id)},"Rejoindre "+u.call+" ("+u.mem.length+"/"+unitMax(u)+")"))),
          el("div",{class:"acc-row",style:"margin-top:10px"},offBox(mine,myDuty),
            myUnit?el("button",{type:"button",class:"small",onclick:()=>dutySet(mine,{unit:null},"Tu as quitté "+myUnit.call)},"Quitter l'unité"):null,
            el("button",{type:"button",class:"small danger",onclick:()=>dutyClear(mine)},"Clear (fin de service)"))));
    }
    const typeSel=u=>el("select",{class:"dsp-type","aria-label":"Type de l'unité "+u.call,disabled:!canRetype(u),onchange:ev=>retypeUnit(u,ev.target.value)},
      el("option",{value:"patrol",selected:!u.spec},"Patrouille ("+patrolFor(u.mem.length).label+")"),
      el("optgroup",{label:"Unité spécialisée"},SPEC.map(t=>el("option",{value:t.id,selected:u.spec&&t.id===u.t.id},t.label))));
    const board=el("section",{class:"dsp-board"},units.length?units.map(u=>dropZone(el("article",{class:"panel dsp-unit t-"+u.t.id+(u.spec?" spec":"")+(u.full?" full":""),"data-unit":u.id},
      el("div",{class:"dsp-uhead"},el("b",{class:"dsp-call"},u.call),el("span",{class:"dsp-uright"},typeSel(u),el("span",{class:"count"},u.mem.length+"/"+unitMax(u)))),
      u.mem.map(a=>dragSrc(agentLine(a,canMove(a.id)?el("span",{class:"dsp-act"},cd?unitPicker(a.id,u.id):null,el("button",{type:"button",class:"x",title:"Clear : fin de service de "+a.name,onclick:()=>dutyClear(a.id)},"Clear")):null),a.id))),
      id=>{if(!u.mem.some(a=>a.id===id))joinUnit(id,u.id)}))
      :el("p",{class:"state"},"Aucune unité pour l'instant."));
    const newZones=duty.length?el("div",{class:"dsp-newzones"},el("span",{class:"sup-line"},"Glisse un agent ici :"),
      dropZone(el("span",{class:"dsp-nz"},"+ Nouvelle unité"),id=>newUnit(id,"adam")),
      dropZone(el("span",{class:"dsp-nz none"},"Sans unité"),id=>dutySet(id,{unit:null})),
      dropZone(el("span",{class:"dsp-nz none"},"Hors patrouille"),id=>setOff(id,true))):null;
    const freeBox=free.length?el("section",{class:"panel"},el("h3",{},"En service, en attente d'une unité"),
      free.map(a=>dragSrc(agentLine(a,canMove(a.id)?el("span",{class:"dsp-act"},unitPicker(a.id,null),el("button",{type:"button",class:"x",onclick:()=>dutyClear(a.id)},"Clear")):null),a.id))):null;
    const offSec=offs.length?el("section",{class:"panel dsp-offs"},el("h3",{},"En service, hors patrouille"),
      offs.map(a=>agentLine(a,el("span",{class:"dsp-act"},offBox(a.id,dutyOf(a.id)),canMove(a.id)?el("button",{type:"button",class:"x",onclick:()=>dutyClear(a.id)},"Clear"):null)))):null;
    let disp=null;
    if(cd){
      const q=normName(dspQ),off=agents.filter(a=>!dutyOf(a.id)&&(!q||normName(a.name+" "+(a.matricule||"")).includes(q))).sort((a,b)=>gradeRank(b)-gradeRank(a)||String(a.name).localeCompare(b.name));
      const qi=el("input",{type:"search",id:"dsp-q",placeholder:"Rechercher un agent…","aria-label":"Rechercher un agent",value:dspQ});qi.addEventListener("input",()=>{dspQ=qi.value;renderDispatch()});
      disp=el("section",{class:"panel dsp-admin"},el("h3",{},"Dispatcheur"),
        el("p",{class:"sup-line"},"Coche les agents présents et mets-les en service : ils attendent sans unité. « Dispatch automatique » forme ensuite les patrouilles (tuteur avec son rookie, rookie toujours encadré, binômes équilibrés) ; les agents placés reçoivent une notification."),
        el("div",{class:"acc-row dsp-types"},el("span",{class:"lbl"},"Patrouilles autorisées"),
          el("label",{class:"dsp-off"},el("input",{type:"checkbox",checked:!noTango(),onchange:ev=>setDspType("notango",!ev.target.checked)})," Tango (3 agents)"),
          el("label",{class:"dsp-off"+(noTango()?" off":"")},el("input",{type:"checkbox",checked:!noXray(),disabled:noTango(),onchange:ev=>setDspType("noxray",!ev.target.checked)})," X-Ray (4 agents)"),
          el("span",{class:"sup-line"},noTango()?"Patrouilles de 2 agents maximum.":"Tango : aucune de 2 à 6 agents en patrouille, 1 de 7 à 11, 2 à partir de 12 (maintenant : "+patrolCount()+" agents, "+tangoQuota()+" Tango permise"+(tangoQuota()>1?"s":"")+")."+(noXray()?" X-Ray désactivé.":""))),
        el("div",{class:"acc-row"},qi,el("button",{type:"button",class:"primary small",onclick:addOnDuty},"Mettre en service ("+[...dspPick].filter(x=>x!=="__all").length+")")),
        el("div",{class:"dsp-pick"},off.map(a=>{const c=el("input",{type:"checkbox",checked:dspPick.has(a.id),onchange:ev=>{ev.target.checked?dspPick.add(a.id):dspPick.delete(a.id);renderDispatch()}});
          return el("label",{class:"dsp-pk"},c,el("span",{},a.name),el("small",{},(a.matricule?a.matricule+" · ":"")+((GRADES.find(g=>g.id===a.grade)||{}).label||"")))})),
        el("div",{class:"acc-row",style:"margin-top:10px"},
          el("button",{type:"button",class:"primary small",onclick:autoDispatch,disabled:!free.length},"Dispatch automatique ("+free.length+" en attente)"),
          el("button",{type:"button",class:"small danger",onclick:clearAll,disabled:!duty.length},dspPick.has("__all")?"Confirmer : tout le monde clear":"Tout clear (fin de service)")));
    }
    root.replaceChildren(...[head,meBox,newZones,board,freeBox,offSec,disp].filter(Boolean));
  });
}
function renderOps(){
  const adm=opMode==="adm",root=$(adm?"#v-blocprive":"#v-blocnotes");if(!root)return;
  const q=normName(opQ),all=opItems();
  const list=all.filter(notDel).filter(n=>!q||normName(n.title+" "+(n.place||"")+" "+(n.body||"")+" "+(n.byName||"")).includes(q))
    .sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0));
  keepFocus(()=>{
    root.replaceChildren(...[
      el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Opérations"),el("h2",{},adm?(pnAll?"Notes privées des agents":"Mes notes"):"Bloc-notes"),
        el("p",{class:"lede"},adm?"Ton bloc-notes personnel : notes et photos que toi seul écris. Les autres agents ne les voient pas ; seule l'administration (permission « Panel administration ») peut les consulter.":"Les informations et photos des grosses opérations, partagées avec tous les agents. Chacun peut ajouter une note ; son auteur et les responsables peuvent la modifier.")),
        el("div",{class:"stats"},el("div",{class:"stat"},el("b",{},String(all.length)),el("span",{},"Notes")))),
      adm?el("div",{class:"notice op-private"},pnAll?"🔒 Notes privées de tous les agents, en lecture seule (réservé à l'administration).":"🔒 Privé : visible par toi et par l'administration seulement."):null,
      adm&&perm("admin")?el("div",{class:"filters",role:"group","aria-label":"Notes affichées"},
        el("button",{type:"button",class:"chip","aria-pressed":String(!pnAll),onclick:()=>{pnAll=false;opEdit=null;renderOps()}},"Mes notes"),
        el("button",{type:"button",class:"chip","aria-pressed":String(pnAll),onclick:()=>{pnAll=true;opEdit=null;renderOps()}},"Toutes les notes des agents")):null,
      (()=>{const qi=el("input",{type:"search",id:"op-q",placeholder:"Rechercher une opération, un lieu, un mot…","aria-label":adm?"Rechercher dans le bloc-notes privé":"Rechercher dans le bloc-notes"});qi.value=opQ;
        qi.addEventListener("input",()=>{opQ=qi.value;renderOps()});
        return el("div",{class:"toolbar"},qi,opEdit||(adm&&pnAll)?null:el("button",{type:"button",class:"primary",onclick:()=>{delete pendImg["op-new"];opEdit={id:null,title:"",place:"",body:"",imgs:[]};renderOps();setTimeout(()=>$("#op-title")?.focus(),0)}},"+ Nouvelle note"))})(),
      opEdit&&!opEdit.id?opEditor():null,
      list.length?el("div",{class:"op-list"},list.map(n=>{
        if(opEdit&&opEdit.id===n.id)return opEditor();
        const open=opOpen===n.id;
        return el("article",{class:"panel op-card"+(open?" open":""),"data-id":n.id},
          el("button",{type:"button",class:"op-head","aria-expanded":String(open),onclick:()=>{opOpen=open?null:n.id;renderOps()}},
            el("span",{class:"op-title"},"📝 "+n.title),
            el("span",{class:"op-meta"},(n.place?"📍 "+n.place+" · ":"")+(n.byName||"")+" · "+fmtDateTime(n.updatedAt||n.createdAt)+((n.imgs||[]).length?" · 🖼 "+n.imgs.length:"")+(n.updatedBy&&n.updatedBy!==n.byName?" · modifié par "+n.updatedBy:""))),
          open?el("div",{class:"op-body"},n.body||""):null,
          open&&(n.imgs||[]).length?el("div",{class:"bul-imgs op-imgs"},n.imgs.map(id=>imgEl(id))):null,
          open&&opCan(n)?el("div",{class:"acc-row op-act"},
            el("button",{type:"button",class:"small",onclick:()=>{delete pendImg["op-"+n.id];opEdit={id:n.id,title:n.title||"",place:n.place||"",body:n.body||"",imgs:[...(n.imgs||[])]};renderOps()}},"Modifier"),
            el("button",{type:"button",class:"small danger",onclick:()=>opDelete(n)},"Supprimer")):null);
      })):el("div",{class:"state"},q?"Aucune note ne correspond à cette recherche.":"Aucune note pour l'instant. Ajoute la première avec « + Nouvelle note ».")].filter(Boolean));
  });
}

/* ---------- Accueil : tout ce qui compte dès l'arrivée ---------- */
function renderAccueil(){
  const root=$("#v-accueil");if(!root)return;
  const a=me&&me.agentId?agents.find(x=>x.id===me.agentId):null;
  const h=new Date().getHours(),hello=h<6?"Bonne nuit":h<18?"Bonjour":"Bonsoir";
  const card=(icon,title,body,link,cls)=>el("section",{class:"panel home-card"+(cls?" "+cls:"")},
    el("div",{class:"hc-head"},el("span",{class:"hc-ico","aria-hidden":"true"},icon),el("h3",{},title),link?el("a",{class:"hc-link",href:link[0]},link[1]):null),body);
  const rows=(list,empty)=>list.length?el("div",{class:"hc-list"},list):el("p",{class:"hc-empty"},empty);
  const cards=[];
  // mon service : en service ou non, en patrouille ou non
  if(a){
    const d=dutyOf(a.id),u=d&&onPatrol(d)&&isUnitId(d.unit)?unitsNow().find(x=>x.id===d.unit):null;
    const sw=(on,label,fn,dis)=>el("button",{type:"button",class:"freq-sw",role:"switch","aria-checked":String(on),"aria-label":label,disabled:!!dis,onclick:fn},el("span",{class:"knob"}),el("span",{},label));
    cards.push(card("🚓","Mon service",el("div",{class:"hc-duty"},
      el("p",{class:"hc-duty-state"},!d?"Tu n'es pas en service.":d.off?"En service, hors patrouille.":u?["En patrouille dans ",el("b",{class:"dsp-call"},u.call),u.mem.length>1?" avec "+u.mem.filter(x=>x.id!==a.id).map(x=>x.name).join(", "):" (seul)"]:"En patrouille, en attente du dispatch."),
      el("div",{class:"hc-duty-sw"},
        sw(!!d,"En service",()=>d?dutyClear(a.id):takeDuty(a.id)),
        sw(!!d&&!d.off,"En patrouille",()=>setOff(a.id,!d.off),!d)),
      d&&!d.off&&!u?el("div",{class:"acc-row"},el("button",{type:"button",class:"small",onclick:()=>newUnit(a.id,"adam")},"Partir seul en patrouille"),el("a",{class:"small hc-link",href:"#dispatch"},"Voir le dispatch")):null),["#dispatch","Dispatch"],d?(d.off?"duty-off":"duty-on"):""));
  }
  // DEFCON
  const dcNow=defconActive(),lv=dcNow?defconLevels().find(l=>l.lvl===dcNow):null;
  cards.push(card("🚨","Niveau d'alerte",lv?el("div",{class:"hc-defcon"},el("b",{class:"dc-big"},"DEFCON "+lv.lvl),el("span",{},lv.title),
    defconState.until?el("small",{},"jusqu'au "+fmtUntil(defconState.until)):null):el("p",{class:"hc-empty"},"Aucun niveau DEFCON en vigueur."),["#defcon","Détails"],lv?"dc-"+lv.lvl:""));
  // notifications
  const nn=notifs.filter(n=>!n.read).slice(0,5);
  cards.push(card("🔔","Notifications"+(nn.length?" ("+notifs.filter(n=>!n.read).length+")":""),rows(nn.map(n=>el("button",{type:"button",class:"hc-row",onclick:()=>openNotif(n)},el("span",{},n.text),el("small",{},relTime(n.createdAt)))),"Rien de nouveau."),null));
  // messages
  const unread=msgsIn.filter(m=>!m.read),from=[...new Set(unread.map(m=>m.from))];
  cards.push(card("💬","Messages",rows(from.slice(0,5).map(id=>el("button",{type:"button",class:"hc-row",onclick:()=>{ctSel=id;ctScrollBottom=true;location.hash="contact"}},
    el("span",{},agentName(id)||"Agent"),el("small",{},plural(unread.filter(m=>m.from===id).length,"non lu")))),"Aucun message non lu."),["#contact","Contact"]));
  // salons et bulletins de formation
  const mine=fcMine();
  if(mine.length){
    const sal=mine.filter(f=>fcUnread(f.id)).map(f=>el("button",{type:"button",class:"hc-row",onclick:()=>{fView=f.id;fViewPicked=true;location.hash="formations"}},el("span",{},"💬 Salon "+f.label),el("small",{},plural(fcUnread(f.id),"message")+" non lu")));
    const bul=mine.flatMap(f=>(bulEnabled(f.id)?bulItems[f.id]||[]:[]).map(b=>({f,b}))).sort((x,y)=>(y.b.updatedAt||y.b.createdAt||0)-(x.b.updatedAt||x.b.createdAt||0)).slice(0,4)
      .map(({f,b})=>el("button",{type:"button",class:"hc-row",onclick:()=>openBulletin(f.id,b.id)},el("span",{},"📌 "+b.title),el("small",{},f.label+" · "+relTime(b.updatedAt||b.createdAt))));
    cards.push(card("🎓","Mes formations",rows([...sal,...bul],"Aucun message ni bulletin récent."),["#formations","Ouvrir"]));
  }
  // application : proposée à tout le monde sur téléphone tant qu'elle n'est pas installée
  if(isPhone()&&!isStandalone()&&!isFramed)cards.push(card("📲","Application LSPD",el("div",{class:"hc-list"},
    el("p",{class:"hc-empty"},"Installe LSPD sur ton téléphone : icône sur l'écran d'accueil, plein écran et notifications."),
    el("button",{type:"button",class:"primary",onclick:installApp},installEvt?"Installer maintenant":"Comment installer ?")),null));
  // mes demandes
  const myReq=a?requests.filter(x=>x.agentId===a.id&&x.status==="pending"):[];
  if(myReq.length)cards.push(card("📝","Mes demandes en attente",rows(myReq.map(x=>el("div",{class:"hc-row"},el("span",{},"Formation "+fLabel(x.formation)),el("small",{},relTime(x.createdAt)))),""),["#fiche","Ma fiche"]));
  // à traiter (responsables)
  if(canTrain()||fbAdmin()||perm("edit")){
    const todo=[];
    const nReq=canTrain()?requests.filter(x=>x.status==="pending").length:0;
    if(nReq)todo.push(el("a",{class:"hc-row",href:"#formations"},el("span",{},"Demandes de formation à traiter"),el("b",{class:"hc-n"},String(nReq))));
    const nFb=fbAdmin()?feedback.filter(x=>(x.status||"new")==="new").length:0;
    if(nFb)todo.push(el("a",{class:"hc-row",href:"#suggestions"},el("span",{},"Suggestions et bugs nouveaux"),el("b",{class:"hc-n"},String(nFb))));
    const noSup=agents.filter(needsSup);
    if(noSup.length&&(perm("edit")||perm("org")))todo.push(el("a",{class:"hc-row",href:"#registre"},el("span",{},"Rookies / Officiers I sans superviseur"),el("b",{class:"hc-n"},String(noSup.length))));
    const news=agents.filter(isNewcomer);
    if(news.length)todo.push(el("a",{class:"hc-row",href:"#registre"},el("span",{},"Nouveaux arrivants (24 h)"),el("b",{class:"hc-n"},String(news.length))));
    cards.push(card("✅","À traiter",rows(todo,"Rien à traiter pour l'instant."),null));
  }
  keepFocus(()=>{
    root.replaceChildren(
      el("div",{class:"view-head home-head"},el("div",{},el("p",{class:"eyebrow"},"Accueil"),
        el("h2",{},hello+(a?", "+a.name:me?", "+(me.name||me.id):"")),
        el("p",{class:"lede"},a?gradeLabel(a.grade)+(a.matricule?" · matricule "+a.matricule:"")+" · voici ce qui t'attend aujourd'hui.":"Voici ce qui t'attend aujourd'hui."))),
      el("div",{class:"home-grid"},cards));
  });
}

/* ---------- Images (messages et salons) : compressées dans le navigateur puis stockées dans Firestore ---------- */
const imgCache={},imgLoading={};
function compressImage(file){
  return new Promise((ok,ko)=>{
    if(!file||!/^image\//.test(file.type)){ko(new Error("Ce fichier n'est pas une image."));return}
    if(file.size>25*1048576){ko(new Error("Image trop lourde (25 Mo maximum)."));return}
    const url=URL.createObjectURL(file),im=new Image();
    im.onload=()=>{URL.revokeObjectURL(url);
      let max=1600,q=.82,out="";
      for(let i=0;i<8;i++){
        const k=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement("canvas");
        c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));
        const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
        out=c.toDataURL("image/jpeg",q);if(out.length<=700000)break;
        max=Math.round(max*.8);q=Math.max(.5,q-.06);
      }
      out.length<=700000&&out.startsWith("data:image/jpeg;base64,")?ok(out):ko(new Error("Impossible de réduire cette image."))};
    im.onerror=()=>{URL.revokeObjectURL(url);ko(new Error("Image illisible."))};
    im.src=url;
  });
}
/* vidéos : découpées en morceaux dans Firestore (8 Mo maximum), chargées seulement quand on appuie sur lecture */
const VID_MAX=8*1048576,VID_PART=520000;
const isVid=x=>x&&typeof x==="object"&&x.file;
async function uploadVideo(file){
  const buf=new Uint8Array(await file.arrayBuffer()),n=Math.ceil(buf.length/VID_PART);
  const ref=await db.collection("videos").add({by:me.id,createdAt:Date.now(),type:String(file.type||"video/mp4").slice(0,40),size:buf.length,n});
  for(let i=0;i<n;i++){
    let bin="";const part=buf.subarray(i*VID_PART,(i+1)*VID_PART);
    for(let j=0;j<part.length;j+=32768)bin+=String.fromCharCode.apply(null,part.subarray(j,j+32768));
    await db.doc("videos/"+ref.id+"/parts/"+i).set({data:btoa(bin),by:me.id});
  }
  return ref.id;
}
const vidCache={},vidLoading={};
async function loadVideo(id){
  if(vidCache[id])return vidCache[id];
  if(vidLoading[id])return vidLoading[id];
  return vidLoading[id]=(async()=>{
    const meta=await db.doc("videos/"+id).get();if(!meta||!meta.n)throw new Error("Vidéo supprimée");
    const parts=[];
    for(let i=0;i<meta.n;i++){const d=await db.doc("videos/"+id+"/parts/"+i).get();const b=atob(d.data),u=new Uint8Array(b.length);for(let k=0;k<b.length;k++)u[k]=b.charCodeAt(k);parts.push(u)}
    return vidCache[id]=URL.createObjectURL(new Blob(parts,{type:meta.type||"video/mp4"}));
  })().finally(()=>{delete vidLoading[id]});
}
function vidEl(id){
  if(!/^[A-Za-z0-9_-]{1,40}$/.test(String(id||"")))return null;
  if(vidCache[id])return el("video",{class:"msg-vid",src:vidCache[id],controls:true,playsinline:true,preload:"metadata"});
  const box=el("button",{type:"button",class:"msg-vid-ph","aria-label":"Lire la vidéo",onclick:async ev=>{ev.stopPropagation();
    box.disabled=true;box.lastChild.textContent="Chargement…";
    try{const url=await loadVideo(id);const v=el("video",{class:"msg-vid",src:url,controls:true,playsinline:true,autoplay:true});box.replaceWith(v)}
    catch(e){box.lastChild.textContent=String(e&&e.message||"Vidéo introuvable");box.disabled=false}}},el("span",{class:"play","aria-hidden":"true"},"▶"),el("span",{},"Vidéo · appuie pour la lire"));
  return box;
}
async function uploadMedia(x){return isVid(x)?{vid:await uploadVideo(x.file)}:{img:await uploadImage(x)}}
async function uploadImage(data){const ref=await db.collection("images").add({data,by:me.id,createdAt:Date.now()});imgCache[ref.id]=data;return ref.id}
function loadImg(id){
  if(imgCache[id]||imgLoading[id])return;imgLoading[id]=true;
  db.doc("images/"+id).get().then(d=>{imgCache[id]=d&&d.data?d.data:"missing";
    document.querySelectorAll('img[data-img="'+id+'"]').forEach(n=>{if(imgCache[id]!=="missing")n.src=imgCache[id];else n.closest(".msg-img")?.classList.add("gone")})})
    .catch(()=>{imgCache[id]="missing"}).finally(()=>{imgLoading[id]=false});
}
function imgEl(id){
  if(!/^[A-Za-z0-9_-]{1,40}$/.test(String(id||"")))return null;
  loadImg(id);const src=imgCache[id]&&imgCache[id]!=="missing"?imgCache[id]:"";
  return el("button",{type:"button",class:"msg-img"+(imgCache[id]==="missing"?" gone":""),title:"Agrandir l'image","aria-label":"Agrandir l'image",onclick:ev=>{ev.stopPropagation();openLightbox(id)}},
    el("img",{"data-img":id,alt:"Image envoyée",src:src||undefined,loading:"lazy"}));
}
// image agrandie : ajustée à l'écran ; un clic (ou « Taille réelle ») l'affiche en grand et on la fait défiler
function openLightbox(id){
  const src=imgCache[id];if(!src||src==="missing")return;
  const img=el("img",{src,alt:"Image envoyée"});
  const zoomBtn=el("button",{type:"button",class:"lb-zoom"},"Taille réelle");
  const close=()=>{box.remove();document.body.classList.remove("lb-open")};
  const zoom=on=>{box.classList.toggle("zoom",on);zoomBtn.textContent=on?"Ajuster à l'écran":"Taille réelle"};
  const stage=el("div",{class:"lb-stage"},img);
  const box=el("div",{class:"lightbox img-lb",role:"dialog","aria-modal":"true","aria-label":"Image",tabindex:"-1"},stage,
    el("div",{class:"lb-bar"},zoomBtn,el("button",{type:"button",class:"lb-close","aria-label":"Fermer",onclick:close},"✕")));
  box.addEventListener("click",ev=>{if(ev.target===box||ev.target===stage)close()});
  img.addEventListener("click",ev=>{ev.stopPropagation();zoom(!box.classList.contains("zoom"))});
  zoomBtn.addEventListener("click",ev=>{ev.stopPropagation();zoom(!box.classList.contains("zoom"))});
  box.addEventListener("keydown",ev=>{if(ev.key==="Escape")close()});
  document.body.classList.add("lb-open");document.body.append(box);box.focus();
}
// image en attente d'envoi, par zone de saisie (contact : id de l'agent ; salon : "fc-"+formation)
const pendImg={};let imgBusy=null;
// plusieurs images à la fois (10 maximum par envoi) : chacune part dans son propre message, le texte avec la première
const IMG_MAX=10,IMG_LIMIT={};
async function pickImg(key,files,rerender){
  files=[...(files||[])].filter(Boolean);if(!files.length)return;
  const max=IMG_LIMIT[key]??IMG_MAX,cur=pendImg[key]||[],room=max-cur.length;
  if(room<=0){toast("Plus de place pour d'autres images.");return}
  if(files.length>room)toast("Seules les "+room+" premières images sont gardées.");
  imgBusy=key;rerender();
  for(const f of files.slice(0,room)){
    try{
      if(/^video\//.test(f.type)){
        if(key.startsWith("bul-")||key.startsWith("op-"))throw new Error("Les vidéos ne sont pas possibles ici : seulement des photos.");
        if(f.size>VID_MAX)throw new Error("Vidéo trop lourde : "+(f.size/1048576).toFixed(1)+" Mo (8 Mo maximum, environ 30 secondes).");
        (pendImg[key]=pendImg[key]||[]).push({file:f,name:f.name,size:f.size,url:URL.createObjectURL(f)});
      }else(pendImg[key]=pendImg[key]||[]).push(await compressImage(f));
    }catch(e){toast(e.message)}
  }
  imgBusy=null;rerender();
}
function imgTools(key,rerender){
  const inp=el("input",{type:"file",accept:key.startsWith("bul-")||key.startsWith("op-")?"image/*":"image/*,video/*",multiple:true,hidden:true,onchange:ev=>pickImg(key,ev.target.files,rerender)});
  const list=pendImg[key]||[];
  const btn=el("button",{type:"button",class:"ct-emo-btn",title:"Joindre des photos ou vidéos (plusieurs possibles)","aria-label":"Joindre des photos ou des vidéos",disabled:imgBusy===key,onclick:()=>inp.click()},imgBusy===key?"…":"📷");
  const prev=list.length?el("div",{class:"img-pend-row"},list.map((src,i)=>el("div",{class:"img-pend"},isVid(src)?el("div",{class:"vid-pend"},el("video",{src:src.url,muted:true,playsinline:true,preload:"metadata"}),el("span",{},"🎬 "+(src.size/1048576).toFixed(1)+" Mo")):el("img",{src,alt:"Image "+(i+1)+" à envoyer"}),
    el("button",{type:"button",class:"x","aria-label":"Retirer l'image "+(i+1),onclick:()=>{list.splice(i,1);if(!list.length)delete pendImg[key];rerender()}},"✕"))),
    key.startsWith("bul-")||key.startsWith("op-")?null:el("span",{class:"sup-line"},plural(list.length,"pièce jointe","pièces jointes")+" · "+IMG_MAX+" max")):null;
  return {inp,btn,prev};
}
function pasteImg(key,rerender){return ev=>{const fs=[...(ev.clipboardData?.items||[])].filter(x=>x.type.startsWith("image/")).map(x=>x.getAsFile());if(fs.length){ev.preventDefault();pickImg(key,fs,rerender)}}}

/* ---------- Salons de formation : discussion, réactions, mentions @ et bulletins # ---------- */
const fcMsgs={},fcSubs={};const fcDraft={};let fcSending=false,fcDelArm=null,fcReactOpen=null,fcEmojiOpen=false;
const fcEnabled=f=>!(cfg.fchat||[]).includes(f);
// bulletins : activés formation par formation dans l'administration
const bulEnabled=f=>(cfg.bulletins||[]).includes(f)||isGnd(f);
// gestion partagée : tous les inscrits de la formation gèrent les bulletins et la modération du salon
// la formation Gang and Narcotics Division est toujours en gestion partagée
// unités en gestion partagée permanente (salon, bulletins, tout le monde gère) : DOA (ex-GND) et SWAT
const DOA_RX=/gang.*narcotic|\bgnd\b|\bdoa\b/;
const SHARED_RX=/gang.*narcotic|\bgnd\b|\bdoa\b|\bswat\b/;
// la GND devient la DOA : renommée une seule fois, depuis le navigateur d'un administrateur
async function doaRename(){
  if(!canFormation()||!loaded.cfg||lsGet("lspd-doa-renamed")==="done")return;
  const g=FORMATIONS.find(f=>/gang.*narcotic|\bgnd\b/.test(normName(f.label)));
  lsSet("lspd-doa-renamed","done");
  if(!g||FORMATIONS.some(f=>normName(f.label)==="doa"))return;
  try{await db.doc("config/formations").set({items:cfg.formations.map(f=>f.id===g.id?{...f,label:"DOA"}:f)});audit("Formation renommée",g.label+" → DOA")}
  catch(e){console.error(e);lsSet("lspd-doa-renamed","")}
}
const isGnd=f=>{const x=FORMATIONS.find(y=>y.id===f);return!!x&&SHARED_RX.test(normName(x.label))};
const fcCollab=f=>(cfg.fcollab||[]).includes(f)||isGnd(f);
const bulCan=f=>canFormation()||(fcCollab(f)&&!!me&&!!me.agentId&&fcMember(f));
const fcMember=f=>{if(!me)return false;if(canFormation())return true;const a=me.agentId&&agents.find(x=>x.id===me.agentId);return!!(a&&(a.formations||{})[f])};
// formations dont l'utilisateur voit le salon ou les bulletins
const fcMine=()=>FORMATIONS.filter(f=>(fcEnabled(f.id)||bulEnabled(f.id))&&fcMember(f.id));
const fcSeenKey=f=>"lspd-fc-seen-"+(me?me.id:"")+"-"+f;
const fcSeen=f=>{try{return Number(localStorage.getItem(fcSeenKey(f)))||0}catch(e){return 0}};
function fcMarkSeen(f){const l=(fcMsgs[f]||[]).at(-1);if(!l)return;if(fcSeen(f)<l.createdAt){try{localStorage.setItem(fcSeenKey(f),String(l.createdAt))}catch(e){}}}
const fcUnread=f=>fcSubs[f]?(fcMsgs[f]||[]).filter(m=>m.from!==(me&&me.agentId)&&(m.createdAt||0)>fcSeen(f)).length:0;
const fcUnreadAll=()=>Object.keys(fcSubs).reduce((n,f)=>n+fcUnread(f),0);
const bulItems={},bulSubs={};let bulEdit=null,bulOpen=null,bulDelArm=null,bulSaving=false;const BUL_IMG_MAX=8,BUL_SEC_MAX=12,BUL_MEM_MAX=80;
// affichage des sous-parties et des personnes d'un bulletin (personnes rangées par groupe)
function bulExtras(b){
  const out=[];
  (b.sections||[]).forEach(x=>out.push(el("div",{class:"bul-sec"},x.t?el("h4",{},x.t):null,x.b?el("div",{class:"bul-body"},x.b):null)));
  const mem=(b.members||[]).filter(m=>m&&m.n);
  if(mem.length){
    const groups=[];mem.forEach(m=>{const k=m.grp||"";let g=groups.find(x=>x.k===k);if(!g){g={k,l:[]};groups.push(g)}g.l.push(m)});
    out.push(el("div",{class:"bul-sec"},el("h4",{},"Personnes ("+mem.length+")"),
      groups.map(g=>el("div",{class:"bul-grp"},el("b",{class:"bul-grp-t"},g.k||"Sans groupe",el("span",{class:"count"},String(g.l.length))),
        el("table",{class:"bul-mem"},el("thead",{},el("tr",{},el("th",{},"Nom"),el("th",{},"Matricule"),el("th",{},"Grade / rang"))),
          el("tbody",{},g.l.map(m=>el("tr",{},el("td",{},m.n),el("td",{class:"mono"},m.m||"—"),el("td",{},m.g||"—")))))))));
  }
  return out;
}
function syncFchat(){
  if(!loaded.ag||!loaded.cfg)return;
  if(!BCSO){doaRename();gndAutoCollab();gndAutoRoles()}
  const want=new Set(FORMATIONS.filter(f=>fcEnabled(f.id)&&fcMember(f.id)).map(f=>f.id));
  Object.keys(fcSubs).filter(f=>!want.has(f)).forEach(f=>{try{fcSubs[f]()}catch(e){}delete fcSubs[f];delete fcMsgs[f]});
  want.forEach(f=>{if(fcSubs[f])return;fcMsgs[f]=[];
    fcSubs[f]=db.collection("fchat/"+f+"/msgs").onSnapshot(s=>{
      const before=(fcMsgs[f]||[]).length,mine=me&&me.agentId;
      fcMsgs[f]=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
      const last=fcMsgs[f].at(-1);
      if(before&&fcMsgs[f].length>before&&last&&last.from!==mine&&!(view==="formations"&&fView===f&&!document.hidden)){notifSound();
        phoneAlert((agentName(last.from)||last.fromName||"Agent")+" · salon "+fLabel(f)+" : "+(last.text||(last.vid?"🎬 Vidéo":"📷 Image")),"#formations","fc-"+f)}
      renderShell()},e=>{console.error(e);fcSubs[f]=()=>{};setTimeout(()=>{if(fcSubs[f])delete fcSubs[f]},120000)})});
  // bulletins : les administrateurs suivent toutes les formations (pour la sauvegarde), les agents celles où c'est activé
  const wantB=new Set(FORMATIONS.filter(f=>fcMember(f.id)&&(canFormation()||bulEnabled(f.id))).map(f=>f.id));
  Object.keys(bulSubs).filter(f=>!wantB.has(f)).forEach(f=>{try{bulSubs[f]()}catch(e){}delete bulSubs[f];delete bulItems[f]});
  wantB.forEach(f=>{if(bulSubs[f])return;bulItems[f]=[];
    bulSubs[f]=db.collection("bulletins/"+f+"/items").onSnapshot(s=>{
      bulItems[f]=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));renderShell()},e=>{console.error(e);bulSubs[f]=()=>{};setTimeout(()=>{if(bulSubs[f])delete bulSubs[f]},120000)})});
}
// Formation « Gang and Narcotics Division » : bulletins partagés entre tous ses inscrits, sans rien cocher.
// Activé une seule fois, depuis le navigateur d'un administrateur (on peut toujours le désactiver ensuite dans l'administration).
let gndAutoBusy=false,gndAutoTry=0;
async function createSwat(){
  if(FORMATIONS.some(f=>/\bswat\b/.test(normName(f.label)))){toast("L'unité SWAT existe déjà.");return}
  const g={id:"x"+Date.now().toString(36),label:"SWAT"};
  try{
    await db.doc("config/formations").set({items:[...cfg.formations,g]});
    await db.doc("config/fcollab").set({items:[...(cfg.fcollab||[]).filter(x=>FORMATIONS.some(y=>y.id===x)),g.id]});
    await db.doc("config/bulletins").set({items:[...(cfg.bulletins||[]).filter(x=>FORMATIONS.some(y=>y.id===x)),g.id]});
    lsSet("lspd-swat-made","done");audit("Formation créée","SWAT");toast("Unité SWAT créée : inscris maintenant les agents dans la formation SWAT.");
  }catch(e){console.error(e);toast("Création de l'unité SWAT refusée par Firebase : vérifie que les dernières règles sont publiées.")}
}
async function gndAutoCollab(){
  if(gndAutoBusy||!canFormation()||!loaded.cfg||Date.now()-gndAutoTry<300000)return;
  // la formation SWAT est créée une seule fois si elle n'existe pas encore
  const needSwat=!FORMATIONS.some(f=>/\bswat\b/.test(normName(f.label)))&&lsGet("lspd-swat-made")!=="done";
  const newSwat=needSwat&&cfg.formations.length<30?{id:"x"+Date.now().toString(36),label:"SWAT"}:null;
  const shared=[...FORMATIONS,...(newSwat?[newSwat]:[])].filter(f=>SHARED_RX.test(normName(f.label)));
  const missC=shared.filter(g=>!(cfg.fcollab||[]).includes(g.id)),missB=shared.filter(g=>!(cfg.bulletins||[]).includes(g.id));
  if(!needSwat&&!missC.length&&!missB.length)return;
  gndAutoBusy=true;gndAutoTry=Date.now();
  try{
    if(needSwat){
      if(newSwat){await db.doc("config/formations").set({items:[...cfg.formations,newSwat]});audit("Formation créée","SWAT (automatique)")}
      lsSet("lspd-swat-made","done");
    }
    const keep=l=>(l||[]).filter(x=>shared.some(y=>y.id===x)||FORMATIONS.some(y=>y.id===x));
    if(missC.length)await db.doc("config/fcollab").set({items:[...keep(cfg.fcollab),...missC.map(g=>g.id)]});
    if(missB.length)await db.doc("config/bulletins").set({items:[...keep(cfg.bulletins),...missB.map(g=>g.id)]});
    [...new Set([...missC,...missB])].forEach(g=>audit("Gestion partagée activée",g.label+" (automatique)"));
  }catch(e){console.error(e);toast("Activation automatique de la gestion partagée (DOA / SWAT) refusée par Firebase : publie les dernières règles Firebase, puis recharge la page.")}
  gndAutoBusy=false;
}
let gndRolesTry=0;
async function gndAutoRoles(){
  if(!canFormation()||!loaded.ag||!loaded.cfg||lsGet("lspd-gnd-roles")==="done"||Date.now()-gndRolesTry<300000)return;
  const g=FORMATIONS.find(f=>DOA_RX.test(normName(f.label)));if(!g)return;
  gndRolesTry=Date.now();
  const find=n=>agents.find(a=>normName(a.name)===normName(n));
  const want=[["Luca Wiwou","lead"],["Alexandre Atar","colead"]];
  try{
    for(const [n,role] of want){const a=find(n);if(!a)continue;
      if(fRoleOf(a,g.id)===role)continue;
      const cur=(a.formations||{})[g.id];
      await db.doc("agents/"+a.id).update({formations:{[g.id]:cur?{role}:{status:"valide",since:today(),role}}});
      audit("Rôle de formation",a.name+" : "+g.label+" · "+F_ROLES[role]+" (automatique)");
    }
    lsSet("lspd-gnd-roles","done");
  }catch(e){console.error(e)}
}
function fcStop(){
  [fcSubs,bulSubs].forEach(S=>{Object.values(S).forEach(u=>{try{u()}catch(e){}});Object.keys(S).forEach(f=>delete S[f])});
  Object.keys(fcMsgs).forEach(f=>delete fcMsgs[f]);Object.keys(bulItems).forEach(f=>delete bulItems[f]);bulEdit=null;bulOpen=null;
}
async function setFcEnabled(f,on){
  if(!canFormation())return;
  const items=(cfg.fchat||[]).filter(x=>x!==f&&FORMATIONS.some(y=>y.id===x));
  try{await db.doc("config/fchat").set({items:on?items:[...items,f]});toast("Salon "+fLabel(f)+(on?" activé":" désactivé"));audit(on?"Salon de formation ouvert":"Salon de formation fermé",fLabel(f))}catch(e){fail(e)}
}
async function setFcCollab(f,on){
  if(!canFormation())return;
  const items=(cfg.fcollab||[]).filter(x=>x!==f&&FORMATIONS.some(y=>y.id===x));
  try{await db.doc("config/fcollab").set({items:on?[...items,f]:items});toast("Formation "+fLabel(f)+" : "+(on?"tous les inscrits peuvent tout gérer":"gestion réservée aux administrateurs"));audit(on?"Gestion partagée activée":"Gestion partagée désactivée",fLabel(f))}catch(e){fail(e)}
}
async function setBulEnabled(f,on){
  if(!canFormation())return;
  const items=(cfg.bulletins||[]).filter(x=>x!==f&&FORMATIONS.some(y=>y.id===x));
  try{await db.doc("config/bulletins").set({items:on?[...items,f]:items});toast("Bulletins "+fLabel(f)+(on?" activés":" désactivés"));audit(on?"Bulletins de formation activés":"Bulletins de formation désactivés",fLabel(f))}catch(e){fail(e)}
}
// personnes que l'on peut mentionner dans un salon : les inscrits et les administrateurs reliés à une fiche
function fcPeople(f){
  const ids=new Set(agents.filter(a=>(a.formations||{})[f]).map(a=>a.id));
  accounts.filter(c=>!c.disabled&&c.agentId&&(c.coowner||c.owner||c.uid===OWNER_UID||(c.perms||{}).admin)).forEach(c=>ids.add(c.agentId));
  return agents.filter(a=>ids.has(a.id)&&a.name);
}
// texte d'un message : @Nom et #Bulletin deviennent des étiquettes
function richText(text,f){
  const people=fcPeople(f).map(a=>({k:"@",name:a.name,a})).concat((bulItems[f]||[]).filter(b=>b.title).map(b=>({k:"#",name:b.title,b})))
    .sort((x,y)=>y.name.length-x.name.length);
  const out=[];let buf="",i=0;const low=text.toLowerCase();
  while(i<text.length){
    const c=text[i];
    if((c==="@"||c==="#")&&(i===0||/[\s(]/.test(text[i-1]))){
      const hit=people.find(p=>p.k===c&&low.startsWith(p.name.toLowerCase(),i+1));
      if(hit){
        if(buf){out.push(buf);buf=""}
        const shown=c+text.slice(i+1,i+1+hit.name.length);
        if(hit.a)out.push(el("span",{class:"mention"+(me&&hit.a.id===me.agentId?" me":"")},shown));
        else out.push(el("button",{type:"button",class:"bul-ref",title:"Ouvrir le bulletin",onclick:ev=>{ev.stopPropagation();openBulletin(f,hit.b.id)}},"📌 "+hit.b.title));
        i+=1+hit.name.length;continue;
      }
    }
    buf+=c;i++;
  }
  if(buf)out.push(buf);
  return out;
}
const mentionsOf=(text,f)=>{const low=" "+text.toLowerCase();return fcPeople(f).filter(a=>low.includes(" @"+a.name.toLowerCase())||low.includes("(@"+a.name.toLowerCase()))};
async function fcSend(f){
  if(fcSending||!me||!me.agentId||!fcEnabled(f)||!fcMember(f))return;
  const key="fc-"+f,text=String(fcDraft[f]||"").trim().slice(0,1000),imgs=[...(pendImg[key]||[])];
  if(!text&&!imgs.length)return;
  fcSending=true;fcAcClose();renderFormations();
  try{
    const base={from:me.agentId,fromName:(agentName(me.agentId)||me.name||me.id).slice(0,60)};
    if(!imgs.length)await db.collection("fchat/"+f+"/msgs").add({...base,text,createdAt:Date.now()});
    for(let i=0;i<imgs.length;i++){
      const m=await uploadMedia(imgs[i]);
      await db.collection("fchat/"+f+"/msgs").add({...base,text:i===0?text:"",...m,createdAt:Date.now()});
      pendImg[key].shift();
    }
    fcDraft[f]="";delete pendImg[key];
    if(text)mentionsOf(text,f).forEach(a=>notify(a.id,(agentName(me.agentId)||me.name||me.id)+" t'a mentionné dans le salon "+fLabel(f)+" : "+text.slice(0,90)+(text.length>90?"…":""),"formations"));
  }catch(e){fail(e)}
  fcSending=false;renderFormations();
  setTimeout(()=>{const t=$("#fc-text");if(t)t.focus();const th=document.querySelector(".fc-thread");if(th)th.scrollTop=th.scrollHeight},0);
}
async function fcDelete(f,m){
  undoable("Message supprimé",m.id,async()=>{await db.doc("fchat/"+f+"/msgs/"+m.id).delete();if(m.img)db.doc("images/"+m.img).delete().catch(()=>{});if(m.vid)db.doc("videos/"+m.vid).delete().catch(()=>{})});
}
async function fcReact(f,m,e){
  if(!me||!me.agentId)return;fcReactOpen=null;
  const cur=(m.reactions||{})[me.agentId];
  try{await db.doc("fchat/"+f+"/msgs/"+m.id).update({reactions:{[me.agentId]:cur===e?deleteField():e}})}catch(err){fail(err)}
  renderFormations();
}
// « Qui ? » : affiche le nom de ceux qui ont réagi (utile sur téléphone, où l'infobulle n'existe pas)
const whoOpen=new Set();
function whoLine(id,who,rerender){
  const open=whoOpen.has(id);
  return[el("button",{type:"button",class:"ct-who-btn","aria-expanded":String(open),onclick:ev=>{ev.stopPropagation();open?whoOpen.delete(id):whoOpen.add(id);rerender()}},open?"Masquer":"Qui ?"),
    open?el("div",{class:"ct-who"},Object.entries(who).map(([e,n])=>el("span",{},e+" "+n.join(", ")))):null];
}
function fcReactChips(f,m){
  const R=m.reactions||{},count={},who={};const myId=me&&me.agentId;
  Object.entries(R).forEach(([id,e])=>{if(e){count[e]=(count[e]||0)+1;(who[e]=who[e]||[]).push(id===myId?"toi":agentName(id)||"?")}});
  const list=Object.keys(count);if(!list.length)return null;
  return el("div",{class:"ct-reacts"},list.map(e=>el("button",{type:"button",class:"ct-rc"+(R[myId]===e?" mine":""),title:who[e].join(", "),onclick:()=>fcReact(f,m,e)},e+(count[e]>1?" "+count[e]:""))),
    ...whoLine("f"+m.id,who,()=>renderFormations()));
}
/* autocomplétion @ (personnes) et # (bulletins) dans la zone de saisie du salon */
let fcAc=null;
function fcAcClose(){fcAc=null;const p=$("#fc-ac");if(p){p.hidden=true;p.replaceChildren()}}
function fcAcUpdate(ta,f){
  const pos=ta.selectionStart,before=ta.value.slice(0,pos),m=before.match(/(^|[\s(])([@#])([^@#\n]{0,30})$/);
  const p=$("#fc-ac");if(!p)return;
  if(!m){fcAcClose();return}
  const k=m[2],q=normName(m[3]);
  let items=k==="@"?fcPeople(f).filter(a=>a.id!==(me&&me.agentId)).map(a=>({label:a.name,sub:gradeLabel(a.grade),ins:a.name}))
    :(bulItems[f]||[]).filter(b=>bulEnabled(f)&&b.title).map(b=>({label:"📌 "+b.title,sub:fmtDateTime(b.updatedAt||b.createdAt).split(" ")[0],ins:b.title}));
  items=items.filter(x=>!q||normName(x.ins).split(/\s+/).some(w=>w.startsWith(q))||normName(x.ins).startsWith(q)).slice(0,7);
  if(!items.length&&m[3].includes(" ")){fcAcClose();return}
  fcAc={f,k,start:pos-m[3].length-1,end:pos,items,sel:Math.min(fcAc&&fcAc.k===k?fcAc.sel:0,Math.max(0,items.length-1))};
  p.hidden=false;
  p.replaceChildren(...(items.length?items.map((x,i)=>el("button",{type:"button",class:"fc-ac-it"+(i===fcAc.sel?" on":""),onmousedown:ev=>ev.preventDefault(),onclick:()=>fcAcPick(i)},
    el("b",{},x.label),el("small",{},x.sub))):[el("p",{class:"sup-line",style:"padding:8px 10px"},k==="@"?"Personne ne correspond.":bulEnabled(f)?"Aucun bulletin ne correspond.":"Les bulletins ne sont pas activés pour cette formation.")]));
}
function fcAcPick(i){
  const ta=$("#fc-text");if(!fcAc||!ta)return;const it=fcAc.items[i];if(!it)return;
  const ins=fcAc.k+it.ins+" ";
  ta.value=ta.value.slice(0,fcAc.start)+ins+ta.value.slice(fcAc.end);
  const pos=fcAc.start+ins.length;fcDraft[fcAc.f]=ta.value;ta.focus();ta.setSelectionRange(pos,pos);fcAcClose();
}
function fcAcKey(ev){
  if(!fcAc||!fcAc.items.length)return false;
  if(ev.key==="ArrowDown"||ev.key==="ArrowUp"){ev.preventDefault();fcAc.sel=(fcAc.sel+(ev.key==="ArrowDown"?1:-1)+fcAc.items.length)%fcAc.items.length;
    document.querySelectorAll("#fc-ac .fc-ac-it").forEach((b,i)=>b.classList.toggle("on",i===fcAc.sel));return true}
  if(ev.key==="Enter"||ev.key==="Tab"){ev.preventDefault();fcAcPick(fcAc.sel);return true}
  if(ev.key==="Escape"){ev.preventDefault();fcAcClose();return true}
  return false;
}
function fchatPanel(fd){
  const f=fd.id;
  if(!fcEnabled(f)||!fcMember(f))return null;
  const list=(fcMsgs[f]||[]).filter(notDel).slice(-200),mine=me&&me.agentId,admin=canFormation();
  const members=agents.filter(a=>(a.formations||{})[f]).length;
  const old=document.querySelector(".fc-thread"),wasBottom=!old||old.dataset.f!==f||old.scrollHeight-old.scrollTop-old.clientHeight<40;
  const th=el("div",{class:"ct-thread fc-thread","data-f":f},list.length?list.flatMap((m,i)=>{
    const prev=list[i-1],newDay=!prev||new Date(prev.createdAt).toDateString()!==new Date(m.createdAt).toDateString();
    const d=new Date(m.createdAt),hm=String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
    const me2=m.from===mine,grouped=prev&&!newDay&&prev.from===m.from&&(m.createdAt-prev.createdAt)<5*60000;
    const pinged=!me2&&m.text&&mine&&mentionsOf(m.text,f).some(a=>a.id===mine);
    return[newDay?el("div",{class:"ct-day"},relDay(m.createdAt)):null,
      el("div",{class:"ct-msg "+(me2?"me":"them")+(pinged?" pinged":"")},
        !me2&&!grouped?el("span",{class:"fc-who"},agentName(m.from)||m.fromName||"Agent",fRoleChip(agents.find(x=>x.id===m.from),f)):null,
        m.img?imgEl(m.img):null,m.vid?vidEl(m.vid):null,
        el("div",{class:"ct-line"},m.text?el("div",{class:"ct-bubble"},richText(m.text,f)):el("span",{class:"ct-bubble-ph"}),
          mine?el("button",{type:"button",class:"ct-react-btn",title:"Réagir","aria-label":"Réagir à ce message","aria-expanded":String(fcReactOpen===m.id),onclick:ev=>{ev.stopPropagation();fcReactOpen=fcReactOpen===m.id?null:m.id;renderFormations()}},"☺+"):null,
          fcReactOpen===m.id?el("div",{class:"ct-react-pick",onclick:ev=>ev.stopPropagation()},REACTS.map(e=>el("button",{type:"button",class:(m.reactions||{})[mine]===e?"on":"",onclick:()=>fcReact(f,m,e)},e))):null),
        fcReactChips(f,m),
        el("span",{class:"ct-meta"},hm,(me2||admin||fcCollab(f))?el("button",{type:"button",class:"fc-del",onclick:()=>fcDelete(f,m)},"Supprimer"):null))]
  }):el("p",{class:"ct-empty"},"Aucun message dans ce salon. Lance la discussion !"));
  setTimeout(()=>{const t=document.querySelector(".fc-thread");if(t&&wasBottom)t.scrollTop=t.scrollHeight},0);
  if(view==="formations"&&!document.hidden)setTimeout(()=>{if(view==="formations"&&fView===f){const n=fcUnread(f);fcMarkSeen(f);if(n)renderShell()}},0);
  let compose;
  if(mine){
    const rer=()=>renderFormations(),key="fc-"+f,tools=imgTools(key,rer);
    const ta=el("textarea",{id:"fc-text",maxlength:"1000",placeholder:"Écris dans le salon "+fd.label+"… @ pour mentionner"+(bulEnabled(f)?", # pour citer un bulletin":""),"aria-label":"Message dans le salon "+fd.label,"aria-autocomplete":"list"});
    ta.value=fcDraft[f]||"";
    ta.addEventListener("input",()=>{fcDraft[f]=ta.value;fcAcUpdate(ta,f)});
    ta.addEventListener("click",()=>fcAcUpdate(ta,f));
    ta.addEventListener("blur",()=>setTimeout(fcAcClose,150));
    ta.addEventListener("keydown",ev=>{if(fcAcKey(ev))return;if(ev.key==="Enter"&&!ev.shiftKey){ev.preventDefault();fcSend(f)}});
    ta.addEventListener("paste",pasteImg(key,rer));
    const emo=el("button",{type:"button",class:"ct-emo-btn",title:"Ajouter un émoji","aria-label":"Ajouter un émoji","aria-expanded":String(fcEmojiOpen),onclick:ev=>{ev.stopPropagation();fcEmojiOpen=!fcEmojiOpen;renderFormations();setTimeout(()=>{const t=$("#fc-text");if(t)t.focus()},0)}},"😊");
    compose=el("div",{class:"fc-compose-wrap"},tools.prev,el("div",{class:"ct-compose"},el("div",{class:"fc-ac",id:"fc-ac",hidden:true,role:"listbox"}),
      fcEmojiOpen?el("div",{class:"ct-emo-panel",onclick:ev=>ev.stopPropagation()},EMOJIS.map(e=>el("button",{type:"button",onmousedown:ev=>ev.preventDefault(),onclick:()=>{
        const t=$("#fc-text");if(!t)return;const a=t.selectionStart??t.value.length,b=t.selectionEnd??t.value.length;
        t.value=t.value.slice(0,a)+e+t.value.slice(b);fcDraft[f]=t.value;const p=a+e.length;t.focus();t.setSelectionRange(p,p)}},e))):null,
      tools.inp,tools.btn,emo,ta,el("button",{type:"button",class:"primary",disabled:fcSending,onclick:()=>fcSend(f)},fcSending?"Envoi…":"Envoyer")));
  }else compose=el("p",{class:"sup-line",style:"padding:10px 14px"},"Ton compte n'est relié à aucune fiche agent : tu peux lire le salon mais pas y écrire.");
  return el("section",{class:"panel ct-main fc-panel"},
    el("div",{class:"ct-head"},el("span",{class:"mono-ini","aria-hidden":"true"},"💬"),
      el("div",{},el("b",{},"Salon de la formation "+fd.label),el("span",{class:"sup-line"},fRoleList(f).map(([r,l])=>{const n=agents.filter(a=>fRoleOf(a,f)===r).map(a=>a.name);return n.length?l+" : "+n.join(", ")+" · ":""}).join("")+plural(members,"agent inscrit")+(admin?" · tu y as accès en tant qu'administrateur":fcCollab(f)?" · gestion partagée : chaque inscrit peut tout modifier":" · réservé aux inscrits et aux administrateurs")))),
    th,compose);
}
/* bulletins : informations à garder, rédigées par les formateurs, citées dans le salon avec # */
function openBulletin(f,id){
  bulOpen=id;if(fView!==f)fView=f;
  if(view!=="formations")location.hash="#formations";
  renderFormations();
  setTimeout(()=>{const n=document.querySelector('.bul-item[data-id="'+id+'"]');if(n){n.scrollIntoView({behavior:"smooth",block:"nearest"});n.classList.remove("flash");void n.offsetWidth;n.classList.add("flash")}},30);
}
async function bulSave(f){
  if(!bulCan(f)||!bulEdit||bulSaving)return;
  const title=bulEdit.title.trim().replace(/\s+/g," ").slice(0,80),body=bulEdit.body.trim().slice(0,4000);
  if(!title){toast("Donne un titre au bulletin.");return}
  if((bulItems[f]||[]).some(b=>b.id!==bulEdit.id&&normName(b.title)===normName(title))){toast("Un bulletin porte déjà ce titre.");return}
  bulSaving=true;renderFormations();
  const by=agentName(me.agentId)||me.name||me.id,key="bul-"+f;
  try{
    // nouvelles images : envoyées une par une et gardées dans le bulletin en cours d'écriture,
    // pour qu'aucune ne soit perdue si l'enregistrement échoue (on peut simplement réessayer)
    const ed=bulEdit;ed.imgs=ed.imgs||[];
    while((pendImg[key]||[]).length&&ed.imgs.length<BUL_IMG_MAX){ed.imgs.push(await uploadImage(pendImg[key][0]));pendImg[key].shift()}
    if(pendImg[key]&&!pendImg[key].length)delete pendImg[key];
    const imgs=[...ed.imgs];
    // sous-parties et liste de personnes (nom, grade, groupe) : les lignes vides sont ignorées
    const sections=(ed.sections||[]).map(x=>({t:String(x.t||"").trim().slice(0,80),b:String(x.b||"").trim().slice(0,2000)})).filter(x=>x.t||x.b).slice(0,BUL_SEC_MAX);
    const members=(ed.members||[]).map(x=>({n:String(x.n||"").trim().slice(0,60),m:String(x.m||"").trim().slice(0,20),g:String(x.g||"").trim().slice(0,40),grp:String(x.grp||"").trim().slice(0,40)})).filter(x=>x.n).slice(0,BUL_MEM_MAX);
    if(bulEdit.id){await db.doc("bulletins/"+f+"/items/"+bulEdit.id).update({title,body,imgs,sections,members,updatedAt:Date.now(),updatedBy:by});
      (bulEdit.removed||[]).forEach(id=>db.doc("images/"+id).delete().catch(()=>{}));toast("Bulletin enregistré");audit("Bulletin modifié",fLabel(f)+" : "+title)}
    else{const r=await db.collection("bulletins/"+f+"/items").add({title,body,imgs,sections,members,createdAt:Date.now(),by});bulOpen=r.id;toast("Bulletin publié");audit("Bulletin publié",fLabel(f)+" : "+title);
      agents.filter(a=>(a.formations||{})[f]).forEach(a=>notify(a.id,"Nouveau bulletin dans la formation "+fLabel(f)+" : "+title,"formations"))}
    bulEdit=null;delete pendImg[key];
  }catch(e){
    console.error(e);
    const code=String(e&&(e.code||e.message)||e);
    toast(/permission/i.test(code)&&isGnd(f)&&!(cfg.fcollab||[]).includes(f)&&!canFormation()?"Firebase a refusé : la gestion partagée de la DOA n'est pas encore enregistrée. Un administrateur doit publier les dernières règles Firebase puis ouvrir le site (ou Administration › Questions et formations › GND › « Inscrits : tout gérer »). Ton texte et tes photos sont gardés."
      :/permission/i.test(code)?"Firebase a refusé l'enregistrement : les règles Firebase ne sont pas à jour, ou la gestion partagée n'est pas encore activée (un administrateur doit ouvrir le site une fois). Ton texte et tes photos sont gardés : réessaie ensuite."
      :/quota|resource-exhausted/i.test(code)?"Quota Firebase épuisé pour aujourd'hui : réessaie demain matin. Ton texte et tes photos sont gardés.":"Enregistrement impossible ("+code+"). Ton texte et tes photos sont gardés : réessaie.");
  }
  bulSaving=false;renderFormations();
}
async function bulDelete(f,b){
  if(!bulCan(f))return;
  undoable("Bulletin « "+b.title+" » supprimé",b.id,async()=>{await db.doc("bulletins/"+f+"/items/"+b.id).delete();(b.imgs||[]).forEach(id=>db.doc("images/"+id).delete().catch(()=>{}));audit("Bulletin supprimé",fLabel(f)+" : "+b.title)});
}
// « Vu par » : chaque inscrit qui ouvre un bulletin y laisse sa trace (une seule fois)
const bulSeenSent=new Set();
function bulMarkSeen(f,b){
  const id=me&&me.agentId;if(!id||(b.views||{})[id]||bulSeenSent.has(b.id))return;
  bulSeenSent.add(b.id);
  db.doc("bulletins/"+f+"/items/"+b.id).update({views:{[id]:Date.now()}}).catch(e=>{console.error(e);bulSeenSent.delete(b.id)});
}
const agentWithMat=id=>{const a=agents.find(x=>x.id===id);return a?a.name+(a.matricule?" ("+a.matricule+")":""):"Agent supprimé"};
function bulViews(b){
  const v=Object.entries(b.views||{}).filter(([,t])=>t).sort((x,y)=>y[1]-x[1]);
  if(!v.length)return null;
  const k="v"+b.id,open=whoOpen.has(k);
  return el("div",{class:"bul-views"},
    el("button",{type:"button",class:"ct-who-btn","aria-expanded":String(open),onclick:()=>{open?whoOpen.delete(k):whoOpen.add(k);renderFormations()}},"👁 Vu par "+v.length+(open?" · masquer":"")),
    open?el("ul",{},v.map(([id,t])=>el("li",{},el("span",{},agentWithMat(id)),el("small",{},fmtDateTime(t))))):null);
}
function bulletinPanel(fd){
  const f=fd.id,admin=bulCan(f);
  if(!bulEnabled(f)||!fcMember(f))return null;
  const list=(bulItems[f]||[]).filter(notDel);
  const head=el("div",{class:"ct-head"},el("span",{class:"mono-ini","aria-hidden":"true"},"📌"),
    el("div",{},el("b",{},"Bulletins",el("span",{class:"count"},String(list.length))),el("span",{class:"sup-line"},fcEnabled(f)?"Cite-les dans le salon avec #":"Informations de la formation")),
    admin&&!(bulEdit&&bulEdit.f===f&&!bulEdit.id)?el("button",{type:"button",class:"small primary",style:"margin-left:auto",onclick:()=>{delete pendImg["bul-"+f];bulEdit={f,id:null,title:"",body:"",imgs:[],sections:[],members:[]};renderFormations();setTimeout(()=>{const t=$("#bul-title");if(t)t.focus()},0)}},"+ Nouveau"):null);
  const editor=id=>{
    const ti=el("input",{id:"bul-title",maxlength:"80",placeholder:"Titre (ex. Procédure radio)","aria-label":"Titre du bulletin"});ti.value=bulEdit.title;ti.addEventListener("input",()=>{bulEdit.title=ti.value});
    const bo=el("textarea",{id:"bul-body",maxlength:"4000",placeholder:"Contenu du bulletin…","aria-label":"Contenu du bulletin",rows:"6"});bo.value=bulEdit.body;bo.addEventListener("input",()=>{bulEdit.body=bo.value});
    const key="bul-"+f,rer=()=>renderFormations(),tools=imgTools(key,rer);
    bo.addEventListener("paste",pasteImg(key,rer));
    const kept=bulEdit.imgs||[],room=BUL_IMG_MAX-kept.length-(pendImg[key]||[]).length;IMG_LIMIT[key]=BUL_IMG_MAX-kept.length;
    const keptRow=kept.length?el("div",{class:"img-pend-row bul-kept"},kept.map((id,i)=>el("div",{class:"img-pend"},imgEl(id),
      el("button",{type:"button",class:"x","aria-label":"Retirer cette image",onclick:()=>{bulEdit.removed=[...(bulEdit.removed||[]),id];bulEdit.imgs=kept.filter((_,j)=>j!==i);rer()}},"✕")))):null;
    bulEdit.sections=bulEdit.sections||[];bulEdit.members=bulEdit.members||[];
    const secs=bulEdit.sections.map((x,i)=>{
      const st=el("input",{id:"bul-st-"+i,maxlength:"80",placeholder:"Titre de la sous-partie (ex. Lieux connus)","aria-label":"Titre de la sous-partie "+(i+1)});st.value=x.t||"";st.addEventListener("input",()=>{x.t=st.value});
      const sb=el("textarea",{id:"bul-sb-"+i,maxlength:"2000",rows:"3",placeholder:"Contenu de la sous-partie…","aria-label":"Contenu de la sous-partie "+(i+1)});sb.value=x.b||"";sb.addEventListener("input",()=>{x.b=sb.value});
      return el("div",{class:"bul-sec-edit"},el("div",{class:"acc-row"},st,el("button",{type:"button",class:"x","aria-label":"Retirer cette sous-partie",onclick:()=>{bulEdit.sections.splice(i,1);rer()}},"✕")),sb);
    });
    const grpList=[...new Set(bulEdit.members.map(m=>(m.grp||"").trim()).filter(Boolean))];
    const dl=el("datalist",{id:"bul-grp-list"},grpList.map(g=>el("option",{value:g})));
    const mems=bulEdit.members.map((m,i)=>{
      const mk=(k,ph,max,lab,extra)=>{const inp=el("input",{id:"bul-m"+k+"-"+i,maxlength:String(max),placeholder:ph,"aria-label":lab+" (ligne "+(i+1)+")",...(extra||{})});inp.value=m[k]||"";inp.addEventListener("input",()=>{m[k]=inp.value});return inp};
      return el("div",{class:"bul-mem-row"},mk("n","Nom",60,"Nom"),mk("m","Matricule",20,"Matricule"),mk("g","Grade / rang",40,"Grade"),mk("grp","Groupe",40,"Groupe",{list:"bul-grp-list"}),
        el("button",{type:"button",class:"x","aria-label":"Retirer cette personne",onclick:()=>{bulEdit.members.splice(i,1);rer()}},"✕"));
    });
    const extra=el("div",{class:"bul-extra"},
      el("div",{class:"bul-extra-h"},el("b",{},"Sous-parties"),el("span",{class:"sup-line"},bulEdit.sections.length+" / "+BUL_SEC_MAX)),
      secs,
      el("button",{type:"button",class:"small",disabled:bulEdit.sections.length>=BUL_SEC_MAX,onclick:()=>{bulEdit.sections.push({t:"",b:""});rer();setTimeout(()=>{const x=$("#bul-st-"+(bulEdit.sections.length-1));if(x)x.focus()},0)}},"+ Ajouter une sous-partie"),
      el("div",{class:"bul-extra-h"},el("b",{},"Personnes (nom, matricule, grade, groupe)"),el("span",{class:"sup-line"},bulEdit.members.length+" / "+BUL_MEM_MAX)),
      dl,mems,
      el("button",{type:"button",class:"small",disabled:bulEdit.members.length>=BUL_MEM_MAX,onclick:()=>{const last=bulEdit.members[bulEdit.members.length-1];bulEdit.members.push({n:"",g:"",grp:last?last.grp||"":""});rer();setTimeout(()=>{const x=$("#bul-mn-"+(bulEdit.members.length-1));if(x)x.focus()},0)}},"+ Ajouter une personne"));
    return el("div",{class:"bul-edit"},ti,bo,extra,keptRow,tools.prev,
      el("div",{class:"acc-row"},tools.inp,el("button",{type:"button",class:"small",disabled:room<=0||imgBusy===key,onclick:()=>tools.inp.click()},imgBusy===key?"Préparation…":"📷 Ajouter des images"),
        el("span",{class:"sup-line"},(kept.length+(pendImg[key]||[]).length)+" / "+BUL_IMG_MAX+" images")),
      el("div",{class:"acc-row"},
      el("button",{type:"button",class:"primary small",disabled:bulSaving,onclick:()=>bulSave(f)},bulSaving?"Enregistrement…":id?"Enregistrer":"Publier le bulletin"),
      el("button",{type:"button",class:"small",onclick:()=>{delete pendImg["bul-"+f];bulEdit=null;renderFormations()}},"Annuler")));
  };
  const items=list.map(b=>{
    const open=bulOpen===b.id,editing=bulEdit&&bulEdit.f===f&&bulEdit.id===b.id;
    if(open&&!editing)bulMarkSeen(f,b);
    return el("article",{class:"bul-item"+(open?" open":""),"data-id":b.id},
      editing?editor(b.id):[
        el("button",{type:"button",class:"bul-title","aria-expanded":String(open),onclick:()=>{bulOpen=open?null:b.id;renderFormations()}},
          el("b",{},b.title),el("small",{},fmtDateTime(b.updatedAt||b.createdAt).split(" ")[0]+(b.by?" · "+b.by:""))),
        open?el("div",{class:"bul-body"},b.body||((b.imgs||[]).length||(b.sections||[]).length||(b.members||[]).length?"":"(Pas de contenu)")):null,
        ...(open?bulExtras(b):[]),
        open&&(b.imgs||[]).length?el("div",{class:"bul-imgs"},b.imgs.map(id=>imgEl(id))):null,
        open?bulViews(b):null,
        !open&&(b.imgs||[]).length?el("span",{class:"bul-nimg"},"🖼 "+b.imgs.length):null,
        open&&admin?el("div",{class:"acc-row bul-act"},
          el("button",{type:"button",class:"small",onclick:()=>{delete pendImg["bul-"+f];bulEdit={f,id:b.id,title:b.title||"",body:b.body||"",imgs:[...(b.imgs||[])],sections:(b.sections||[]).map(x=>({...x})),members:(b.members||[]).map(x=>({...x}))};renderFormations()}},"Modifier"),
          el("button",{type:"button",class:"small danger",onclick:()=>bulDelete(f,b)},"Supprimer")):null]);
  });
  return el("section",{class:"panel bul-panel"},head,
    el("div",{class:"bul-list"},bulEdit&&bulEdit.f===f&&!bulEdit.id?el("article",{class:"bul-item open"},editor(null)):null,
      items.length?items:(bulEdit&&bulEdit.f===f?null:el("p",{class:"ct-empty",style:"padding:18px"},admin?"Aucun bulletin. Publie le premier avec « + Nouveau ».":"Aucun bulletin pour l'instant."))));
}
// salon + bulletins côte à côte
function fcArea(fd){
  const c=fchatPanel(fd),b=bulletinPanel(fd);
  if(!c&&!b)return null;
  return el("div",{class:"fc-area"+(c&&b?" two":"")},c,b);
}
document.addEventListener("click",()=>{if(fcReactOpen||fcEmojiOpen){fcReactOpen=null;fcEmojiOpen=false;if(view==="formations")renderFormations()}});

/* ---------- Contact : messagerie avec son superviseur et les superviseurs (Sergent et plus) ---------- */
let msgsIn=[],msgsOut=[],msgAgent=null,msgUnsubs=[],ctSel=null,ctMobList=true,ctQ="",ctDraft={},ctScrollBottom=true,ctReactOpen=null,ctEmojiOpen=false;
// réactions rapides et émojis du clavier
const REACTS=["👍","❤️","😂","😮","😢","🙏","✅","🔥","👮"];
const EMOJIS=["😀","😁","😂","🤣","😊","😉","😍","😎","🤔","😐","😅","😬","😢","😭","😡","🤯","😴","🥳","👍","👎","👏","🙏","💪","🤝","👋","👌","✌️","🫡","❤️","🔥","⭐","✅","❌","⚠️","❓","❗","🚓","🚨","👮","🚔","🔫","🛡️","📻","📋","📍","🕐","☕","🎉"];
function insertEmoji(e){
  const a=agents.find(x=>x.id===ctSel),t=$("#ct-text");if(!a||!t)return;
  const st=t.selectionStart??t.value.length,en=t.selectionEnd??t.value.length;
  t.value=t.value.slice(0,st)+e+t.value.slice(en);ctDraft[a.id]=t.value;
  const pos=st+e.length;t.focus();t.setSelectionRange(pos,pos);
}
// une réaction par personne et par message ; recliquer la même la retire
async function reactMsg(m,e){
  if(!me||!me.agentId)return;ctReactOpen=null;
  const cur=(m.reactions||{})[me.agentId];
  try{await db.doc("messages/"+m.id).update({reactions:{[me.agentId]:cur===e?deleteField():e}})}catch(err){fail(err)}
  renderContact();
}
function reactChips(m,myId){
  const R=m.reactions||{},count={},who={};Object.entries(R).forEach(([id,e])=>{if(e){count[e]=(count[e]||0)+1;(who[e]=who[e]||[]).push(id===myId?"toi":agentName(id)||"?")}});
  const list=Object.keys(count);if(!list.length)return null;
  return el("div",{class:"ct-reacts"},list.map(e=>el("button",{type:"button",class:"ct-rc"+(R[myId]===e?" mine":""),title:who[e].join(", "),onclick:()=>reactMsg(m,e)},e+(count[e]>1?" "+count[e]:""))),
    ...whoLine("c"+m.id,who,()=>renderContact()));
}
document.addEventListener("click",()=>{if(ctReactOpen||ctEmojiOpen){ctReactOpen=null;ctEmojiOpen=false;if(view==="contact")renderContact()}});
document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&(ctReactOpen||ctEmojiOpen)){ctReactOpen=null;ctEmojiOpen=false;if(view==="contact")renderContact()}});
const SUP_MIN=gIdx("sergent");
function syncMsgListener(){
  const want=me&&me.agentId?me.agentId:null;
  if(want===msgAgent)return;
  msgUnsubs.forEach(u=>{try{u()}catch(e){}});msgUnsubs=[];msgsIn=[];msgsOut=[];msgAgent=want;ctSel=null;
  if(!want)return;
  msgUnsubs.push(db.where("messages","to",want).onSnapshot(s=>{msgsIn=s.docs.map(d=>({id:d.id,...d.data()}));msgChanged()},e=>console.error(e)));
  msgUnsubs.push(db.where("messages","from",want).onSnapshot(s=>{msgsOut=s.docs.map(d=>({id:d.id,...d.data()}));msgChanged()},e=>console.error(e)));
}
function msgChanged(){renderShell()}
const msgUnread=()=>msgsIn.filter(m=>!m.read).length;
// fil de discussion avec un agent
const msgThread=id=>[...msgsIn.filter(m=>m.from===id),...msgsOut.filter(m=>m.to===id)].sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
// peut-on écrire à cet agent ? son superviseur, un Sergent ou plus, ses propres agents, ou n'importe qui si on est soi-même Sergent ou plus
// tout le monde peut écrire à tout le monde (sauf à soi-même)
function canWriteTo(a){
  return !!(me&&me.agentId&&a&&a.id!==me.agentId);
}
let ctSending=false;
async function sendMsg(){
  const a=agents.find(x=>x.id===ctSel);if(!a||!canWriteTo(a)||ctSending)return;
  const text=String(ctDraft[a.id]||"").trim().slice(0,1000),imgs=[...(pendImg[a.id]||[])];if(!text&&!imgs.length)return;
  ctDraft[a.id]="";ctScrollBottom=true;ctSending=true;if(imgs.length)renderContact();
  try{
    const base={from:me.agentId,fromName:me.name||me.id,to:a.id,read:false};
    if(!imgs.length)await db.collection("messages").add({...base,text,createdAt:Date.now()});
    for(let i=0;i<imgs.length;i++){
      const m=await uploadMedia(imgs[i]);
      await db.collection("messages").add({...base,text:i===0?text:"",...m,createdAt:Date.now()});
      pendImg[a.id].shift();
    }
    delete pendImg[a.id];
    notify(a.id,"Nouveau message de "+(agentName(me.agentId)||me.name||me.id)+" : "+(text?text.slice(0,80)+(text.length>80?"…":""):"")+(imgs.length?(text?" ":"")+"📎 "+plural(imgs.length,"pièce jointe","pièces jointes"):""),"messages");
  }catch(e){ctDraft[a.id]=text;fail(e)}
  ctSending=false;renderContact();
}
function markThreadRead(id){
  if(document.hidden)return;
  msgsIn.filter(m=>m.from===id&&!m.read).forEach(m=>db.doc("messages/"+m.id).update({read:true}).catch(()=>{}));
}
function renderContact(){
  const root=$("#v-contact");if(!root)return;
  const mine=me&&me.agentId?agents.find(x=>x.id===me.agentId):null;
  keepFocus(()=>{
    const oldThread=root.querySelector(".ct-thread"),wasBottom=!oldThread||oldThread.scrollHeight-oldThread.scrollTop-oldThread.clientHeight<40;
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Messagerie interne"),el("h2",{},"Contact"),
      el("p",{class:"lede"},"Écris à n'importe quel agent : ton superviseur attitré, les superviseurs (Sergent et plus) ou tes collègues. Les messages arrivent en direct, avec une notification."))));
    if(!mine){root.append(el("div",{class:"notice"},"Ton compte n'est relié à aucune fiche agent : demande à un administrateur de faire le lien pour pouvoir envoyer et recevoir des messages."));return}
    const q=normName(ctQ),match=a=>!q||normName(a.name).includes(q)||normName(gradeLabel(a.grade)).includes(q);
    const mySup=mine.supervisor&&mine.supervisor!==mine.id?agents.find(x=>x.id===mine.supervisor):null;
    // conversations existantes (les plus récentes d'abord)
    const lastBy={};[...msgsIn.map(m=>[m.from,m]),...msgsOut.map(m=>[m.to,m])].forEach(([id,m])=>{if(!lastBy[id]||(m.createdAt||0)>(lastBy[id].createdAt||0))lastBy[id]=m});
    const convs=Object.keys(lastBy).map(id=>agents.find(a=>a.id===id)).filter(Boolean).sort((x,y)=>(lastBy[y.id].createdAt||0)-(lastBy[x.id].createdAt||0));
    const sups=agents.filter(a=>a.id!==mine.id&&gIdx(a.grade)>=SUP_MIN).sort((x,y)=>gIdx(y.grade)-gIdx(x.grade)||byLastName(x,y));
    // tri par grade (du plus haut au Rookie), puis par nom de famille
    const byGrade=(x,y)=>gIdx(y.grade)-gIdx(x.grade)||byLastName(x,y);
    const myAgents=agents.filter(a=>a.supervisor===mine.id&&a.id!==mine.id).sort(byGrade);
    if(!ctSel)ctSel=(convs[0]||mySup||sups[0]||{}).id||null;
    const row=(a,tag)=>{const n=msgsIn.filter(m=>m.from===a.id&&!m.read).length,l=lastBy[a.id];
      return el("button",{type:"button",class:"ct-row"+(a.id===ctSel?" on":"")+(n?" unread":""),onclick:()=>{ctSel=a.id;ctMobList=false;ctScrollBottom=true;renderContact();setTimeout(()=>{if(innerWidth<=800){const m=document.querySelector(".ct-main");if(m)m.scrollIntoView({block:"start"})}const t=$("#ct-text");if(t)t.focus()},0)}},
        el("span",{class:"mono-ini","aria-hidden":"true"},initials(a.name)),
        el("span",{class:"ct-txt"},el("b",{},a.name,tag?el("span",{class:"ct-tag"},tag):null),
          el("small",{},l?(l.from===mine.id?"Toi : ":"")+(String(l.text||"").slice(0,60)||(l.img?"📷 Image":l.vid?"🎬 Vidéo":"")):gradeLabel(a.grade))),
        n?el("span",{class:"ct-n"},String(n)):null)};
    const sec=(title,list,tagOf)=>{const l=list.filter(match);return l.length?[el("h4",{class:"ct-h"},title),...l.map(a=>row(a,tagOf&&tagOf(a)))]:[]};
    const qi=el("input",{type:"search",id:"ct-q",placeholder:"Rechercher…","aria-label":"Rechercher un contact",value:ctQ});
    qi.addEventListener("input",()=>{ctQ=qi.value;renderContact()});
    const side=el("aside",{class:"panel ct-side"},qi,el("div",{class:"ct-list"},
      ...sec("Mon superviseur attitré",mySup?[mySup]:[]),
      ...sec("Conversations",convs.filter(a=>!mySup||a.id!==mySup.id)),
      ...sec("Superviseurs (Sergent et plus)",sups.filter(a=>!lastBy[a.id]&&(!mySup||a.id!==mySup.id))),
      ...sec("Mes agents",myAgents.filter(a=>!lastBy[a.id])),
      ...sec("Tous les agents",agents.filter(a=>a.id!==mine.id&&!lastBy[a.id]&&(!mySup||a.id!==mySup.id)&&gIdx(a.grade)<SUP_MIN&&a.supervisor!==mine.id).sort(byGrade)),
      agents.length<2?el("p",{class:"sup-line"},"Aucun autre agent pour l'instant."):null));
    // conversation ouverte
    const a=agents.find(x=>x.id===ctSel);
    const main=el("section",{class:"panel ct-main"});
    if(!a)main.append(el("div",{class:"state"},"Choisis une personne à gauche pour lui écrire."));
    else{
      const th=msgThread(a.id);
      main.append(el("div",{class:"ct-head"},el("button",{type:"button",class:"ct-back","aria-label":"Retour à la liste des contacts",onclick:()=>{ctMobList=true;renderContact()}},"‹"),el("span",{class:"mono-ini","aria-hidden":"true"},initials(a.name)),
        el("div",{},el("b",{},a.name),el("span",{class:"sup-line"},gradeLabel(a.grade)+(mySup&&mySup.id===a.id?" · ton superviseur attitré":a.supervisor===mine.id?" · tu le supervises":"")))));
      const thread=el("div",{class:"ct-thread"},th.length?th.flatMap((m,i)=>{const prev=th[i-1],day=new Date(m.createdAt).toDateString(),newDay=!prev||new Date(prev.createdAt).toDateString()!==day;
        const d=new Date(m.createdAt),hm=String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
        return[newDay?el("div",{class:"ct-day"},relDay(m.createdAt)):null,
          el("div",{class:"ct-msg "+(m.from===mine.id?"me":"them")},
            m.img?imgEl(m.img):null,m.vid?vidEl(m.vid):null,
            el("div",{class:"ct-line"},m.text?el("div",{class:"ct-bubble"},m.text):el("span",{class:"ct-bubble-ph"}),
              el("button",{type:"button",class:"ct-react-btn",title:"Réagir","aria-label":"Réagir à ce message","aria-expanded":String(ctReactOpen===m.id),onclick:ev=>{ev.stopPropagation();ctReactOpen=ctReactOpen===m.id?null:m.id;renderContact()}},"☺+"),
              ctReactOpen===m.id?el("div",{class:"ct-react-pick",onclick:ev=>ev.stopPropagation()},REACTS.map(e=>el("button",{type:"button",class:(m.reactions||{})[mine.id]===e?"on":"",onclick:()=>reactMsg(m,e)},e))):null),
            reactChips(m,mine.id),
            el("span",{class:"ct-meta"},hm+(m.from===mine.id?(m.read?" · lu":" · envoyé"):"")))]}):el("p",{class:"ct-empty"},"Aucun message pour l'instant. Écris le premier !"));
      main.append(thread);
      if(canWriteTo(a)){
        const ta=el("textarea",{id:"ct-text",maxlength:"1000",placeholder:"Écris ton message à "+a.name+"… (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)","aria-label":"Message à "+a.name});
        ta.value=ctDraft[a.id]||"";ta.addEventListener("input",()=>{ctDraft[a.id]=ta.value});
        ta.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&!ev.shiftKey){ev.preventDefault();sendMsg()}});
        ta.addEventListener("paste",pasteImg(a.id,renderContact));
        const tools=imgTools(a.id,renderContact);
        const emoBtn=el("button",{type:"button",class:"ct-emo-btn",title:"Ajouter un émoji","aria-label":"Ajouter un émoji","aria-expanded":String(ctEmojiOpen),onclick:ev=>{ev.stopPropagation();ctEmojiOpen=!ctEmojiOpen;renderContact();setTimeout(()=>{const t=$("#ct-text");if(t)t.focus()},0)}},"😊");
        if(tools.prev)main.append(el("div",{class:"fc-compose-wrap"},tools.prev));
        main.append(el("div",{class:"ct-compose"},tools.inp,tools.btn,
          ctEmojiOpen?el("div",{class:"ct-emo-panel",onclick:ev=>ev.stopPropagation()},EMOJIS.map(e=>el("button",{type:"button",onmousedown:ev=>ev.preventDefault(),onclick:()=>insertEmoji(e)},e))):null,
          emoBtn,ta,el("button",{type:"button",class:"primary",disabled:ctSending,onclick:sendMsg},ctSending?"Envoi…":"Envoyer")));
      }else main.append(el("p",{class:"sup-line",style:"padding:10px 14px"},"Tu ne peux pas écrire à cet agent."));
      setTimeout(()=>{const t=root.querySelector(".ct-thread");if(t&&(ctScrollBottom||wasBottom))t.scrollTop=t.scrollHeight;ctScrollBottom=false},0);
      if(view==="contact")markThreadRead(a.id);
    }
    root.append(el("div",{class:"ct-layout "+(ctMobList||!a?"m-list":"m-conv")},side,main));
  });
}
function relDay(t){const d=new Date(t),n=new Date(),y=new Date(Date.now()-864e5);
  if(d.toDateString()===n.toDateString())return"Aujourd'hui";if(d.toDateString()===y.toDateString())return"Hier";
  return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0")+"/"+d.getFullYear()}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&view==="contact"&&ctSel)markThreadRead(ctSel)});

/* ---------- Suggestions et bugs : tout le monde écrit, les admins répondent et changent le statut ---------- */
let feedback=[],fbDraft={type:"suggestion",text:""},fbFilter="all",fbStatusF="open",fbDelArm=null,fbReply={};
const FB_TYPES={suggestion:"💡 Suggestion",bug:"🐞 Bug"};
const FB_STATUS={new:"Nouveau",seen:"Pris en compte",progress:"En cours",done:"Fait",refused:"Refusé"};
// gèrent les suggestions : propriétaire, copropriétaires et administrateurs
const fbAdmin=()=>!!me&&(isOwner||perm("admin"));
const fbOpen=x=>["new","seen","progress"].includes(x.status||"new");
async function fbSend(){
  const text=fbDraft.text.trim().slice(0,1500);
  if(text.length<5){toast("Décris ta suggestion ou le bug en quelques mots.");return}
  try{
    await db.collection("feedback").add({type:fbDraft.type,text,by:me.id,byName:me.name||me.id,createdAt:Date.now(),status:"new",votes:{}});
    toast(fbDraft.type==="bug"?"Merci, le bug est signalé !":"Merci pour ta suggestion !");
    audit(fbDraft.type==="bug"?"Bug signalé":"Suggestion envoyée",text.slice(0,180));
    fbDraft.text="";renderFeedback();
  }catch(e){fail(e)}
}
async function fbVote(x){
  const mine=!!(x.votes||{})[me.id];
  try{await db.doc("feedback/"+x.id).update({votes:{[me.id]:mine?deleteField():true}})}catch(e){fail(e)}
}
async function fbSetStatus(x,st){
  if(!fbAdmin())return;
  try{await db.doc("feedback/"+x.id).update({status:st,handledBy:me.name||me.id});audit("Suggestion / bug : statut changé",FB_STATUS[st]+" · "+String(x.text).slice(0,120))}catch(e){fail(e)}
}
async function fbSaveReply(x){
  if(!fbAdmin())return;const r=String(fbReply[x.id]??"").trim().slice(0,500);
  try{await db.doc("feedback/"+x.id).update({reply:r||null,handledBy:me.name||me.id});delete fbReply[x.id];toast("Réponse enregistrée");audit("Suggestion / bug : réponse",r.slice(0,150))}catch(e){fail(e)}
}
async function fbDelete(x){
  undoable(x.type==="bug"?"Bug supprimé":"Suggestion supprimée",x.id,async()=>{await db.doc("feedback/"+x.id).delete();audit("Suggestion / bug supprimé",String(x.text).slice(0,150))});
}
function renderFeedback(){
  const root=$("#v-suggestions");if(!root)return;
  const admin=fbAdmin();
  keepFocus(()=>{
    root.replaceChildren();
    const nOpen=feedback.filter(fbOpen).length;
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Améliorer le site"),el("h2",{},"Suggestions et bugs"),
      el("p",{class:"lede"},"Une idée pour le site ou quelque chose qui ne marche pas ? Écris-le ici : tout le monde peut proposer, voter pour les idées des autres, et les administrateurs répondent.")),
      el("div",{class:"stats"},el("div",{class:"stat"},el("b",{},String(nOpen)),el("span",{},"En attente")),el("div",{class:"stat good"},el("b",{},String(feedback.filter(x=>x.status==="done").length)),el("span",{},"Faits")))));
    // formulaire
    const ty=el("div",{class:"filters",role:"group","aria-label":"Type"},Object.entries(FB_TYPES).map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(fbDraft.type===k),onclick:()=>{fbDraft.type=k;renderFeedback()}},l)));
    const ta=el("textarea",{id:"fb-text",maxlength:"1500",placeholder:fbDraft.type==="bug"?"Décris le bug : sur quelle page, ce que tu as fait, ce qui s'est passé…":"Décris ton idée : ce que tu voudrais, et pourquoi ce serait utile…","aria-label":"Ton message"});
    ta.value=fbDraft.text;ta.addEventListener("input",()=>{fbDraft.text=ta.value;cnt.textContent=ta.value.length+" / 1500"});
    const cnt=el("span",{class:"sup-line"},fbDraft.text.length+" / 1500");
    const form=el("section",{class:"panel fb-form"},el("h3",{},"Écrire"),ty,ta,
      el("div",{class:"acc-row"},cnt,el("span",{class:"grow"}),el("button",{type:"button",class:"primary",onclick:fbSend},"Envoyer")),
      el("p",{class:"sup-line"},"Ton nom est affiché avec ton message. Pour un bug, une capture d'écran envoyée sur Discord aide beaucoup."));
    // liste
    const filt=el("div",{class:"filters fb-filt"},
      [["all","Tout"],["suggestion","Suggestions"],["bug","Bugs"]].map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(fbFilter===k),onclick:()=>{fbFilter=k;renderFeedback()}},l)),
      el("span",{class:"fb-sep"}),
      [["open","En attente"],["closed","Terminés"],["any","Tous"]].map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(fbStatusF===k),onclick:()=>{fbStatusF=k;renderFeedback()}},l)));
    const list=feedback.filter(notDel).filter(x=>(fbFilter==="all"||x.type===fbFilter)&&(fbStatusF==="any"||(fbStatusF==="open")===fbOpen(x)))
      .sort((a,b)=>Object.keys(b.votes||{}).length-Object.keys(a.votes||{}).length||(b.createdAt||0)-(a.createdAt||0));
    const items=list.map(x=>{
      const nv=Object.keys(x.votes||{}).length,voted=!!(x.votes||{})[me.id],own=x.by===me.id,st=x.status||"new";
      return el("article",{class:"panel fb-item "+x.type+" st-"+st},
        el("button",{type:"button",class:"fb-vote"+(voted?" on":""),title:voted?"Retirer mon vote":"Je suis d'accord / ça m'arrive aussi","aria-pressed":String(voted),onclick:()=>fbVote(x)},el("span",{},"▲"),el("b",{},String(nv))),
        el("div",{class:"fb-body"},
          el("div",{class:"fb-top"},el("span",{class:"fb-type"},FB_TYPES[x.type]||x.type),el("span",{class:"fb-st fs-"+st},FB_STATUS[st]||st),
            el("span",{class:"sup-line"},(x.byName||x.by)+" · "+relTime(x.createdAt))),
          el("p",{class:"fb-text"},x.text),
          x.reply?el("div",{class:"fb-reply"},el("b",{},"Réponse"+(x.handledBy?" de "+x.handledBy:"")+" : "),x.reply):null,
          admin?(()=>{const sel=el("select",{"aria-label":"Statut",onchange:ev=>fbSetStatus(x,ev.target.value)},Object.entries(FB_STATUS).map(([k,l])=>el("option",{value:k},l)));sel.value=st;
            const ri=el("input",{id:"fb-r-"+x.id,maxlength:"500",placeholder:"Répondre (visible par tous)…","aria-label":"Réponse"});ri.value=fbReply[x.id]??(x.reply||"");
            ri.addEventListener("input",()=>{fbReply[x.id]=ri.value});ri.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();fbSaveReply(x)}});
            return el("div",{class:"fb-admin"},sel,ri,el("button",{type:"button",class:"small",onclick:()=>fbSaveReply(x)},"Répondre"))})():null,
          admin||own?el("div",{class:"fb-del"},el("button",{type:"button",class:"x"+(fbDelArm===x.id?" confirm":""),onclick:()=>fbDelete(x)},fbDelArm===x.id?"Confirmer la suppression":"Supprimer")):null));
    });
    root.append(el("div",{class:"fb-layout"},form,el("div",{class:"fb-col"},filt,items.length?el("div",{class:"fb-list"},items):el("div",{class:"state"},feedback.length?"Rien dans ce filtre.":"Aucune suggestion pour l'instant : sois le premier !"))));
  });
}

/* ---------- Contrats : mis en place par les administrateurs, visibles ou non par les agents ---------- */
let contracts=[],ctrMode=null,ctrUnsub=null,ctrEdit=null,ctrOpen={},ctrDelArm=null,ctrQ="",ctrF="all";
const ctrAdmin=()=>!!me&&(isOwner||perm("admin"));
const CTR_STATUS={actif:"Actif",attente:"En préparation",suspendu:"Suspendu",termine:"Terminé"};
/* ---------- fiches d'évaluation (SWAT) : théorique, physique, sur terrain ---------- */
const SWAT_QCM=[{"id": "q1", "part": "Connaissances générales", "label": "Quel est le rôle principal du SWAT ?", "answer": "Intervenir dans des situations particulières ou sensibles nécessitant une unité spécialisée et une coordination renforcée."}, {"id": "q2", "part": "Connaissances générales", "label": "Le SWAT remplace-t-il les patrouilles classiques ?", "answer": "Non. Il intervient en complément des autres unités."}, {"id": "q3", "part": "Connaissances générales", "label": "Quel est le responsable actuel du SWAT ?", "answer": "Lieutenant Call Sanchez."}, {"id": "q4", "part": "Connaissances générales", "label": "Qui seconde le directeur du SWAT ?", "answer": "Emilio Reyes, Co-Lead."}, {"id": "q5", "part": "Connaissances générales", "label": "Quel est le rôle de l'instructeur Anibal Juarez ?", "answer": "Former les candidats, transmettre les connaissances et participer à leur évaluation."}, {"id": "q6", "part": "Hiérarchie et discipline", "label": "Pourquoi le respect de la hiérarchie est-il important ?", "answer": "Pour assurer une organisation claire, éviter les conflits de commandement et garantir la coordination."}, {"id": "q7", "part": "Hiérarchie et discipline", "label": "Un membre du SWAT peut-il ignorer un ordre parce qu'il pense avoir une meilleure idée ?", "answer": "Non. Il doit respecter la chaîne de commandement et signaler ses éventuelles préoccupations de manière appropriée."}, {"id": "q8", "part": "Hiérarchie et discipline", "label": "Que doit faire un agent s'il constate un comportement inapproprié d'un collègue ?", "answer": "Signaler les faits à un supérieur et respecter les procédures internes."}, {"id": "q9", "part": "Hiérarchie et discipline", "label": "Peut-on utiliser son statut SWAT pour intimider un citoyen ?", "answer": "Non. Le statut impose davantage de responsabilités et de professionnalisme."}, {"id": "q10", "part": "Hiérarchie et discipline", "label": "Que risque un membre qui ne respecte pas les règles de l'unité ?", "answer": "Un rappel à l'ordre, une sanction ou une exclusion selon la gravité des faits."}, {"id": "q11", "part": "Communication et opérations", "label": "Pourquoi la communication radio est-elle essentielle ?", "answer": "Pour transmettre les informations, coordonner les agents et éviter les erreurs."}, {"id": "q12", "part": "Communication et opérations", "label": "Que doit faire un agent lorsqu'il ne comprend pas une consigne ?", "answer": "Demander une clarification avant d'agir, lorsque la situation le permet."}, {"id": "q13", "part": "Communication et opérations", "label": "Un agent doit-il informer son équipe lorsqu'il rencontre une difficulté ?", "answer": "Oui, afin que les autres membres puissent adapter leur intervention."}, {"id": "q14", "part": "Communication et opérations", "label": "Quels sont les trois principes essentiels à respecter lors d'une intervention ?", "answer": "La nécessité, la proportionnalité et le respect des règles d'engagement."}, {"id": "q15", "part": "Communication et opérations", "label": "Pourquoi le travail d'équipe est-il plus important que la performance individuelle ?", "answer": "Parce que la réussite d'une opération dépend de la coordination, de la confiance et de la sécurité collective."}, {"id": "q16", "part": "Mises en situation", "label": "Votre supérieur vous donne une consigne que vous ne comprenez pas. Que faites-vous ?", "answer": "Je demande une clarification et je ne prends pas d'initiative injustifiée."}, {"id": "q17", "part": "Mises en situation", "label": "Un collègue perd son calme pendant une intervention. Quelle est votre réaction ?", "answer": "Je garde mon calme, je veille à la sécurité de l'équipe et je signale la situation au responsable."}, {"id": "q18", "part": "Mises en situation", "label": "Vous constatez qu'un membre divulgue des informations confidentielles du SWAT. Que faites-vous ?", "answer": "Je signale immédiatement les faits à la hiérarchie."}, {"id": "q19", "part": "Mises en situation", "label": "Vous échouez à un entraînement physique. Comment réagissez-vous ?", "answer": "J'accepte le résultat, je travaille mes lacunes et je demande à repasser l'évaluation selon les règles prévues."}, {"id": "q20", "part": "Mises en situation", "label": "Pourquoi souhaitez-vous rejoindre le SWAT et qu'avez-vous à apporter à l'unité ?", "answer": "Réponse personnelle. L'instructeur doit évaluer la motivation, la maturité, le sens des responsabilités et l'esprit d'équipe du candidat."}];
// manuel lu au candidat avant le questionnaire oral (texte fourni par la direction du SWAT)
const SWAT_MANUAL="# LOS SANTOS POLICE DEPARTMENT\n## MANUEL DE FORMATION THÉORIQUE – UNITÉ SWAT\n\n**Direction :** Lieutenant Call Sanchez  \n**Fonction :** Lieutenant en chef – Directeur du SWAT  \n**Responsable pédagogique :** Anibal Juarez – Instructeur PA et SWAT  \n**Public concerné :** Officiers 3 souhaitant intégrer le SWAT.\n\n---\n\n### INTRODUCTION – À LIRE AU CANDIDAT\n\nBienvenue à cette première étape du recrutement de l'unité SWAT du Los Santos Police Department.\n\nAvant de commencer, vous devez comprendre une chose essentielle : intégrer le SWAT n'est pas une récompense liée à votre ancienneté ou à votre grade. C'est une responsabilité supplémentaire qui exige du sérieux, de la discipline et un engagement constant.\n\nLe SWAT est une unité spécialisée du LSPD dont la mission est d'intervenir dans des situations particulièrement sensibles ou complexes nécessitant une coordination renforcée et des compétences spécifiques.\n\nChaque membre représente l'ensemble du département. Son comportement, ses décisions et son professionnalisme peuvent avoir des conséquences sur l'image du LSPD.\n\nÀ la fin de cette lecture, un questionnaire oral vous sera proposé. Vos réponses permettront à l'instructeur d'évaluer votre compréhension et de décider si vous êtes autorisé à poursuivre le processus de recrutement.\n\n# CHAPITRE 1 – LES MISSIONS DU SWAT\n\nLe SWAT est une unité spécialisée intervenant notamment lors de situations nécessitant des moyens humains et une organisation spécifiques.\n\nSes missions peuvent comprendre :\n\n- L'assistance lors d'opérations policières sensibles.\n- L'intervention lors de situations à haut risque.\n- La sécurisation de zones dangereuses.\n- L'assistance aux unités de patrouille.\n- La gestion de situations impliquant des individus lourdement armés.\n- La protection des civils et des agents.\n- La participation aux opérations spéciales organisées par le LSPD.\n\nLe SWAT n'a pas vocation à remplacer les patrouilles classiques.\n\nIl intervient en complément des autres unités, selon les besoins et les décisions de la hiérarchie.\n\n# CHAPITRE 2 – LA HIÉRARCHIE DU SWAT\n\nLe respect de la hiérarchie est indispensable au bon fonctionnement de l'unité.\n\nLa structure actuelle est organisée comme suit :\n\n**LEAD – Call Sanchez**\nLieutenant en chef et directeur du SWAT. Il assure la direction générale, l'organisation, le recrutement et le développement de l'unité.\n\n**CO-LEAD – Emilio Reyes**\nIl seconde le directeur et participe à la gestion quotidienne ainsi qu'à l'encadrement des membres.\n\n**SUPERVISEUR – Mason Banks (Santi)**\nIl surveille le fonctionnement de l'unité, accompagne les membres et veille au respect des consignes.\n\n**INSTRUCTEUR – Anibal Juarez**\nIl assure la formation, la transmission des connaissances et l'évaluation des candidats.\n\n**MEMBRES OPÉRATIONNELS – Manolo Delgado (Diego) et Tim Walker (El Nino)**\nIls participent aux missions, aux entraînements et à l'accompagnement des nouveaux membres.\n\nChaque membre doit respecter les décisions de ses supérieurs et rendre compte de ses actions.\n\nAucun membre ne peut décider seul de modifier les consignes générales de l'unité.\n\n# CHAPITRE 3 – DISCIPLINE ET COMPORTEMENT\n\nUn membre du SWAT doit respecter des règles de comportement strictes.\n\nIl doit notamment :\n\n- Respecter tous les membres du LSPD, quel que soit leur grade.\n- Respecter les ordres de ses supérieurs.\n- Garder son calme dans les situations difficiles.\n- Ne jamais utiliser son statut pour intimider gratuitement un citoyen.\n- Respecter les procédures du département.\n- Faire preuve de discrétion concernant les informations internes.\n- Éviter les conflits personnels durant le service.\n- Maintenir une attitude professionnelle en toutes circonstances.\n\nLe SWAT ne donne aucun droit supplémentaire en dehors des responsabilités liées à sa fonction.\n\nTout comportement inapproprié pourra entraîner un rappel à l'ordre, une sanction ou une exclusion de l'unité selon la gravité des faits.\n\n# CHAPITRE 4 – COMMUNICATION ET TRAVAIL D'ÉQUIPE\n\nLa communication constitue l'un des piliers fondamentaux du SWAT.\n\nUne mauvaise communication peut compromettre une intervention et mettre en difficulté les autres agents.\n\nChaque membre doit :\n\n- Utiliser correctement les communications radio.\n- Transmettre des informations claires et utiles.\n- Éviter de parler inutilement sur les fréquences.\n- Écouter les consignes du responsable d'intervention.\n- Signaler immédiatement une difficulté.\n- Informer ses collègues de toute évolution importante.\n- Ne jamais abandonner son équipe sans en informer son responsable.\n\nLe travail individuel ne doit jamais prendre le dessus sur la coordination collective.\n\nUn bon agent n'est pas celui qui cherche à se démarquer, mais celui qui contribue à la réussite de son équipe.\n\n# CHAPITRE 5 – PRISE DE DÉCISION ET MAÎTRISE DE SOI\n\nLes situations rencontrées par le SWAT peuvent être stressantes et imprévisibles.\n\nUn membre doit être capable de réfléchir avant d'agir.\n\nIl doit notamment savoir :\n\n- Évaluer une situation avant de prendre une décision.\n- Respecter les consignes reçues.\n- Adapter son comportement à l'évolution des événements.\n- Éviter les initiatives inutiles ou dangereuses.\n- Préserver la sécurité des civils et de ses collègues.\n- Reconnaître ses erreurs et en informer sa hiérarchie.\n\nToute intervention doit respecter les principes de nécessité, de proportionnalité et les règles d'engagement du LSPD.\n\nLa précipitation et l'excès de confiance ne sont jamais des qualités opérationnelles.\n\n# CHAPITRE 6 – RESPONSABILITÉS D'UN MEMBRE SWAT\n\nIntégrer le SWAT implique des responsabilités supplémentaires.\n\nChaque membre doit :\n\n- Participer régulièrement aux entraînements.\n- Connaître les procédures internes.\n- Entretenir ses compétences.\n- Respecter le matériel mis à disposition.\n- Maintenir une bonne condition physique.\n- Respecter la confidentialité des opérations.\n- Faire preuve de disponibilité selon les engagements convenus.\n- Représenter dignement l'unité.\n\nUn membre qui ne respecte plus les exigences de l'unité pourra être convoqué par la direction afin de faire le point sur sa situation.\n\n# CHAPITRE 7 – ESPRIT D'ÉQUIPE ET COHÉSION\n\nLe SWAT repose sur la confiance entre ses membres.\n\nChaque agent doit pouvoir compter sur ses collègues.\n\nL'ancienneté, le grade ou les affinités personnelles ne doivent jamais influencer le fonctionnement de l'équipe.\n\nLa solidarité, le respect et l'entraide sont indispensables.\n\nLes désaccords doivent être réglés dans un cadre professionnel et, si nécessaire, remontés à la hiérarchie.\n\n# CHAPITRE 8 – LE RECRUTEMENT ET L'EXIGENCE\n\nL'intégration au SWAT se déroule en plusieurs étapes.\n\n**Première phase : formation théorique et questionnaire oral.**\n\nLe candidat doit démontrer qu'il comprend les missions, les responsabilités, la hiérarchie et les règles de fonctionnement de l'unité.\n\n**Deuxième phase : évaluations pratiques.**\n\nLe candidat devra réussir :\n\n- Un test physique.\n- Un test de terrain.\n- Un test psychotechnique organisé par les EMS.\n\nLa réussite d'une seule épreuve ne garantit pas l'admission.\n\nLa direction du SWAT étudiera l'ensemble des résultats avant de prendre une décision.\n\n# CONCLUSION – À LIRE AU CANDIDAT\n\nVous venez de terminer la première partie de votre formation théorique.\n\nVous devez désormais comprendre que le SWAT ne recherche pas simplement des agents capables de participer à des interventions.\n\nNous recherchons des agents capables de réfléchir, de communiquer, de respecter leurs collègues et de représenter le LSPD avec sérieux.\n\nVotre grade d'Officier 3 vous permet de présenter votre candidature, mais il ne vous garantit aucune place au sein de notre unité.\n\nLa suite de votre recrutement dépendra de vos connaissances, de vos résultats et de votre comportement.\n\n**Le SWAT est une responsabilité. Pas un privilège.**\n\n*FIN DU MANUEL THÉORIQUE*\n\n**Call Sanchez**  \nLieutenant en chef – Directeur du SWAT  \nLos Santos Police Department";
// mise en forme simple : titres (#), listes (-), gras (**), italique (*), séparateur (---)
function mdInline(t){
  const out=[];const re=/\*\*(.+?)\*\*|\*(.+?)\*/g;let i=0,m;
  while((m=re.exec(t))){if(m.index>i)out.push(t.slice(i,m.index));out.push(m[1]!=null?el("strong",{},m[1]):el("em",{},m[2]));i=re.lastIndex}
  if(i<t.length)out.push(t.slice(i));return out;
}
/* ---------- cours écrits par les formateurs (fcours/{formation}) et masquage des cours PPA ---------- */
// clé = identifiant de la formation, ou « ppa » / « ppal » pour les cours des tests PPA
let fcours={},coursEdit=null,coursDraft={};
const coursOf=k=>fcours[k]||{};
// qui écrit et masque : formateurs et administration ; pour une formation, aussi son Lead et son Co-Lead
function canEditCours(k){
  if(canTrain())return true;
  if(k==="ppa"||k==="ppal")return false;
  const a=me&&me.agentId?agents.find(x=>x.id===me.agentId):null,f=a&&(a.formations||{})[k];
  return !!f&&(f.role==="lead"||f.role==="colead");
}
const coursHidden=k=>coursOf(k).hidden===true&&!canEditCours(k)&&!(k!=="ppa"&&k!=="ppal"?false:perm("ppa"));
async function saveCours(k,patch,msg){
  if(!canEditCours(k))return;
  const cur=coursOf(k);
  const data={text:String(patch.text!==undefined?patch.text:(cur.text||"")).slice(0,30000),hidden:patch.hidden!==undefined?!!patch.hidden:cur.hidden===true,updatedAt:Date.now(),updatedBy:me.name||me.id};
  try{await db.doc("fcours/"+k).set(data);if(msg)toast(msg);audit("Cours modifié",(k==="ppa"?"Test PPA":k==="ppal"?"PPA armes lourdes":fLabel(k))+(patch.hidden!==undefined?(data.hidden?" · masqué":" · visible"):""))}catch(e){fail(e)}
}
function coursHideBox(k,label){
  if(!canEditCours(k))return null;
  const on=coursOf(k).hidden===true;
  return el("label",{class:"cours-hide"+(on?" on":"")},el("input",{type:"checkbox",checked:on,onchange:ev=>saveCours(k,{hidden:ev.target.checked},ev.target.checked?label+" masqué aux agents":label+" de nouveau visible")}),
    " Masquer "+label.toLowerCase()+" aux agents",el("span",{class:"sup-line"},on?" — seuls les formateurs le voient en ce moment.":""));
}
// cours PPA / PPA armes lourdes : case pour les formateurs, onglet masqué pour les autres
function applyCoursHide(){
  for(const [k,tabs,cid,set,label] of [["ppa","#ppa-tabs","#ppa-cours",()=>setPpaTab,"Le cours PPA"],["ppal","#ppal-tabs","#ppal-cours",()=>setPpalTab,"Le cours PPA armes lourdes"]]){
    const chip=document.querySelector(tabs+' .chip[data-t="cours"]'),box=$(cid);if(!chip||!box)continue;
    const hid=coursHidden(k);chip.hidden=hid;
    if(hid&&!box.hidden)set()(k==="ppa"?"hist":"hist");
    let ctl=box.querySelector(":scope > .cours-ctl");
    const want=canEditCours(k);
    if(!want){if(ctl)ctl.remove();continue}
    const sig=String(coursOf(k).hidden===true);
    if(ctl&&ctl.dataset.sig===sig)continue;
    if(ctl)ctl.remove();
    ctl=el("div",{class:"cours-ctl notice","data-sig":sig},coursHideBox(k,label));
    box.prepend(ctl);
  }
}
// cours d'une formation : lu par les inscrits, écrit par les formateurs (et le Lead / Co-Lead)
function formationCoursPanel(fd){
  if(!fd||!me)return null;
  const k=fd.id,c=coursOf(k),edit=canEditCours(k),text=(c.text||"").trim();
  if(!edit&&(!text||c.hidden))return null;
  if(coursEdit===k){
    const ta=el("textarea",{id:"fc-cours-ta",rows:"16",maxlength:"30000",class:"cours-ta","aria-label":"Texte du cours"});
    ta.value=coursDraft[k]!==undefined?coursDraft[k]:(c.text||"");
    const prev=el("div",{class:"cours-prev"},mdBlock(ta.value||"*Aperçu du cours*"));
    ta.addEventListener("input",()=>{coursDraft[k]=ta.value;prev.replaceChildren(mdBlock(ta.value||"*Aperçu du cours*"));cnt.textContent=ta.value.length+" / 30000"});
    const cnt=el("span",{class:"sup-line"},ta.value.length+" / 30000");
    return el("section",{class:"panel cours-edit"},
      el("h3",{},"✏️ Cours de la formation "+fd.label),
      el("p",{class:"sup-line"},"Mise en forme : « # Titre », « ## Sous-titre », « - » pour une liste, **gras**, *italique*, « --- » pour une séparation. L'aperçu se met à jour à droite."),
      el("div",{class:"cours-cols"},ta,prev),
      el("div",{class:"acc-row"},cnt,el("span",{class:"grow"}),
        el("button",{type:"button",onclick:()=>{coursEdit=null;delete coursDraft[k];renderShell()}},"Annuler"),
        el("button",{type:"button",class:"primary",onclick:async()=>{await saveCours(k,{text:ta.value},"Cours enregistré");coursEdit=null;delete coursDraft[k];renderShell()}},"Enregistrer le cours")));
  }
  if(!text)return el("section",{class:"panel cours-empty"},el("b",{},"📘 Cours de la formation"),el("span",{class:"sup-line"}," Aucun cours écrit pour l'instant."),
    el("button",{type:"button",class:"primary small",onclick:()=>{coursEdit=k;renderShell()}},"Écrire le cours"));
  return el("details",{class:"panel manual-panel"},
    el("summary",{},el("b",{},"📘 Cours de la formation "+fd.label),el("span",{class:"sup-line"},(c.updatedBy?" — mis à jour par "+c.updatedBy+" le "+fmtDateTime(c.updatedAt):"")+(c.hidden?" · masqué aux agents":""))),
    edit?el("div",{class:"acc-row cours-tools"},el("button",{type:"button",class:"small",onclick:()=>{coursEdit=k;renderShell()}},"Modifier le cours"),coursHideBox(k,"Le cours")):null,
    mdBlock(text));
}

function mdBlock(text){
  const root=el("div",{class:"manual"});let ul=null;
  for(const raw of text.split("\n")){
    const line=raw.replace(/\s+$/,"");
    if(/^\s*-\s+/.test(line)){if(!ul){ul=el("ul",{});root.append(ul)}ul.append(el("li",{},mdInline(line.replace(/^\s*-\s+/,""))));continue}
    ul=null;
    if(!line.trim())continue;
    if(/^---+$/.test(line.trim())){root.append(el("hr",{}));continue}
    const h=line.match(/^(#{1,4})\s+(.*)$/);
    if(h){root.append(el(h[1].length<=1?"h3":"h4",{},mdInline(h[2])));continue}
    root.append(el("p",{},mdInline(line)));
  }
  return root;
}
// formation Mary (patrouille motorisée) : questions, rappels et barème du support du Sgt-Chef Sven Valcerano
const MARI_COURS="# Formation Mary — Patrouille motorisée\n**Rédigé par :** Sergent-Chef Sven Valcerano — Matricule 77\n\n---\n## 1. Correction des questions\n#### 1. Qu'est-ce que la formation en quinconce ?\nC'est une formation de circulation en groupe où les motos roulent décalées, **jamais côte à côte**, afin de conserver de l'espace de manœuvre et une bonne visibilité.\n#### 2. Quelle distance minimale est recommandée entre chaque moto ?\nLe minimum recommandé est de **2 secondes** entre chaque moto. Il faut raisonner d'abord en secondes, puis adapter selon la vitesse, la météo et la route.\n#### 3. Dans quels cas faut-il passer en file indienne ?\nDans les **virages serrés**, sur **route étroite**, en cas de **mauvaise visibilité**, sur **chaussée dégradée** ou dans les **intersections complexes**.\n#### 4. Quel est le rôle du motard de fermeture ?\nIl **surveille l'arrière du groupe**, vérifie qu'aucun agent ne décroche et signale les incidents ou les retards.\n#### 5. Donne un exemple de communication radio utile en patrouille Mary.\n**Exemple :** « Mary 77, départ en patrouille, formation quinconce. »\nAutres exemples possibles : « Passage en file indienne », « Obstacle sur chaussée », « Arrêt nécessaire, je quitte la formation. »\n\n---\n## 2. Rappels essentiels\n- **Jamais** de roulage côte à côte en patrouille normale.\n- Le **chef de patrouille** fixe l'allure et l'itinéraire.\n- Le groupe **ralentit** si un motard décroche : on ne prend pas de risque pour recoller.\n- Le quinconce n'est utilisé que **lorsque la route s'y prête**.\n- La **sécurité prime toujours** sur la vitesse et la démonstration.\n\n---\n## 3. Barème d'évaluation rapide\n- **Maîtrise de la formation** : OK / À revoir\n- **Respect des distances** : OK / À revoir\n- **Communication radio** : OK / À revoir\n\n*Validation recommandée si les fondamentaux sont acquis et appliqués avec régularité.*";
const isMari=id=>{const f=FORMATIONS.find(x=>x.id===id);return id==="marie"||(!!f&&/\bmar(i|ie|y)\b/.test(normName(f.label)))};
function mariCoursPanel(fd){
  if(!fd||!me||!isMari(fd.id))return null;
  return el("details",{class:"panel manual-panel"},
    el("summary",{},el("b",{},"📘 Formation Mary"),el("span",{class:"sup-line"}," — patrouille motorisée : questions et réponses, rappels essentiels et barème")),
    mdBlock(MARI_COURS));
}
function swatManualPanel(fd){
  if(!fd||!isSwat(fd.id)||!me)return null;
  const d=el("details",{class:"panel manual-panel"},
    el("summary",{},el("b",{},"📘 Manuel de formation théorique"),el("span",{class:"sup-line"}," — à lire au candidat avant le questionnaire oral")),
    mdBlock(SWAT_MANUAL));
  return d;
}
const EVAL_KINDS=[
  {id:"theorique",label:"Théorique",title:"Fiche d'évaluation théorique",crit:[
    {id:"missions",label:"Connaissance des missions du SWAT"},
    {id:"hierarchie",label:"Compréhension de la hiérarchie"},
    {id:"procedures",label:"Connaissance des procédures"},
    {id:"comportement",label:"Raisonnement et comportement"}]},
  {id:"questionnaire",label:"Questionnaire",title:"Questionnaire SWAT (20 questions)",qcm:true,crit:SWAT_QCM},
  {id:"physique",label:"Physique",title:"Fiche d'évaluation du test physique",crit:[
    {id:"endurance",label:"Endurance"},
    {id:"agilite",label:"Rapidité et agilité"},
    {id:"tir",label:"Tir et maniement des armes"},
    {id:"stress",label:"Gestion du stress et de l'effort"}]},
  {id:"terrain",label:"Sur terrain",title:"Fiche d'évaluation du test sur terrain",crit:[
    {id:"placement",label:"Progression tactique et placement"},
    {id:"communication",label:"Communication radio et en équipe"},
    {id:"interventions",label:"Respect des procédures d'intervention"},
    {id:"decision",label:"Prise de décision et sang-froid"}]},
];
const evalKind=k=>EVAL_KINDS.find(x=>x.id===(k||"theorique"))||EVAL_KINDS[0];
const EVAL_MAX=5,EVAL_TOTAL=4*EVAL_MAX;
let EVAL_CRIT=EVAL_KINDS[0].crit;
let evals=[],evalMode=null,evalUnsub=null,evalDraft={agent:"",scores:{},note:""},evalBusy=false,evalFilter="",evalTab="theorique";
const evalDrafts={};
// évaluateurs : formateurs, administrateurs, et le Lead / Co-Lead de l'unité
const evalLeadOf=f=>{if(!me||!me.agentId)return false;const a=agents.find(x=>x.id===me.agentId);return["lead","colead"].includes(fRoleOf(a,f))};
const canEval=f=>canTrain()||evalLeadOf(f);
function syncEvalListener(){
  let want=null;
  if(me){const sw=FORMATIONS.find(f=>isSwat(f.id));
    want=canTrain()?"all":sw&&evalLeadOf(sw.id)?"f:"+sw.id:me.agentId?"a:"+me.agentId:null}
  if(want===evalMode)return;
  if(evalUnsub){try{evalUnsub()}catch(e){}evalUnsub=null}
  evalMode=want;evals=[];if(!want)return;
  const cb=s=>{evals=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));renderShell()};
  // chacun ne lit que ce que les règles Firebase lui permettent : tout, son unité, ou ses propres évaluations
  evalUnsub=want==="all"?db.collection("evals").onSnapshot(cb,e=>console.error(e))
    :want.startsWith("f:")?db.where("evals","formation",want.slice(2)).onSnapshot(cb,e=>console.error(e))
    :db.where("evals","agentId",want.slice(2)).onSnapshot(cb,e=>console.error(e));
}
const evalTotal=(sc,crit=EVAL_CRIT)=>crit.reduce((t,c)=>t+(Number(sc[c.id])||0),0);
async function saveEval(fd){
  if(evalBusy||!canEval(fd.id))return;
  const a=agents.find(x=>x.id===evalDraft.agent);
  if(!a){toast("Choisis l'agent évalué.");return}
  const miss=EVAL_CRIT.filter(c=>typeof evalDraft.scores[c.id]!=="number");
  if(miss.length){toast(evalKind(evalTab).qcm?"Il reste "+plural(miss.length,"question")+" sans note (question "+miss.map(c=>c.id.slice(1)).join(", ")+").":"Note encore : "+miss.map(c=>c.label.toLowerCase()).join(", ")+".");return}
  const scores={};EVAL_CRIT.forEach(c=>scores[c.id]=evalDraft.scores[c.id]);
  const total=evalTotal(scores),note=String(evalDraft.note||"").trim().slice(0,1000);
  evalBusy=true;renderShell();
  try{
    const K=evalKind(evalTab);
    await db.collection("evals").add({formation:fd.id,kind:K.id,agentId:a.id,agentName:a.name,scores,total,note,by:me.id,byName:me.name||me.id,createdAt:Date.now()});
    audit("Évaluation "+K.label.toLowerCase(),a.name+" · "+fd.label+" · "+total+"/"+EVAL_TOTAL);
    notify(a.id,"Nouvelle évaluation ("+K.label.toLowerCase()+") "+fd.label+" : "+frNum(total)+"/"+EVAL_TOTAL+".",a.id);
    toast("Évaluation enregistrée : "+a.name+" — "+frNum(total)+"/"+EVAL_TOTAL);
    evalDraft=evalDrafts[evalTab]={agent:"",scores:{},note:""};evalFilter=a.id;
  }catch(e){fail(e)}
  evalBusy=false;renderShell();
}
const frNum=n=>String(n).replace(".",",");
const QCM_MARKS=[[1,"Correct"],[0.5,"Partiel"],[0,"Faux"]];
const qcmMark=v=>v===1?"Correct":v===0.5?"Partiel":v===0?"Faux":"—";
function qcmSummary(ev){
  const sc=ev.scores||{},parts=[...new Set(SWAT_QCM.map(q=>q.part))];
  return el("div",{class:"qcm-sum"},
    el("ul",{class:"eval-lines"},parts.map(p=>{const qs=SWAT_QCM.filter(q=>q.part===p),v=qs.reduce((t,q)=>t+(Number(sc[q.id])||0),0);
      return el("li",{},el("span",{},p),el("span",{class:"eval-bar","aria-hidden":"true"},el("i",{style:"width:"+(v/qs.length*100)+"%"})),el("b",{},frNum(v)+" / "+qs.length))})),
    el("details",{class:"qcm-detail"},el("summary",{},"Détail des 20 réponses"),
      el("ol",{},SWAT_QCM.map(q=>el("li",{},el("span",{},q.label),el("b",{class:"qcm-m m"+String(sc[q.id]).replace(".","")},qcmMark(sc[q.id])))))));
}
function evalCard(ev,canDel){
  const t=Number(ev.total)||0;const EVAL_CRIT=evalKind(ev.kind).crit;
  return el("article",{class:"panel eval-card"},
    el("div",{class:"eval-top"},
      el("div",{},el("b",{class:"eval-name"},ev.agentName||"Agent"),el("span",{class:"eval-kind"},evalKind(ev.kind).label),
        el("small",{class:"sup-line"},"Évalué le "+new Date(ev.createdAt||0).toLocaleDateString("fr-BE")+" par "+(ev.byName||ev.by||"?"))),
      el("span",{class:"eval-total"+(t>=EVAL_TOTAL*.75?" good":t>=EVAL_TOTAL/2?" mid":" low")},frNum(t)+" / "+EVAL_TOTAL)),
    evalKind(ev.kind).qcm?qcmSummary(ev):
    el("ul",{class:"eval-lines"},EVAL_CRIT.map(c=>{const v=Number((ev.scores||{})[c.id])||0;
      return el("li",{},el("span",{},c.label),el("span",{class:"eval-bar","aria-hidden":"true"},el("i",{style:"width:"+(v/EVAL_MAX*100)+"%"})),el("b",{},v+" / "+EVAL_MAX))})),
    ev.note?el("p",{class:"eval-note"},ev.note):null,
    canDel?el("div",{class:"eval-actions"},el("button",{type:"button",class:"ghost danger",onclick:()=>undoable("Évaluation supprimée",ev.id,async()=>{await db.doc("evals/"+ev.id).delete();audit("Évaluation supprimée",(ev.agentName||"")+" · "+ev.total+"/"+EVAL_TOTAL)})},"Supprimer")):null);
}
function evalPanel(fd){
  if(!fd||!isSwat(fd.id)||!me)return null;
  const ok=canEval(fd.id);
  const mineOnly=!ok;
  const K=evalKind(evalTab);EVAL_CRIT=K.crit;
  evalDraft=evalDrafts[K.id]||(evalDrafts[K.id]={agent:evalDraft.agent||"",scores:{},note:""});
  const all=evals.filter(notDel).filter(e=>e.formation===fd.id&&(mineOnly?e.agentId===me.agentId:true));
  if(mineOnly&&!all.length)return null;
  const list=all.filter(e=>(e.kind||"theorique")===K.id&&(mineOnly||!evalFilter||e.agentId===evalFilter));
  const box=el("section",{class:"panel eval-panel"},
    el("h3",{},mineOnly?"Mes évaluations":"Fiches d'évaluation"),
    el("div",{class:"filters",role:"group","aria-label":"Type d'évaluation",style:"margin:8px 0"},EVAL_KINDS.map(k=>{const n=all.filter(e=>(e.kind||"theorique")===k.id).length;
      return el("button",{type:"button",class:"chip","aria-pressed":String(k.id===K.id),onclick:()=>{evalTab=k.id;renderShell()}},k.label+(n?" · "+n:""))})),
    el("p",{class:"sup-line"},K.title+" : "+(K.qcm?"chaque réponse est notée Correct (1 point), Partiel (0,5) ou Faux (0), total sur "+EVAL_TOTAL+".":EVAL_CRIT.length+" critères notés sur "+EVAL_MAX+" points, total sur "+EVAL_TOTAL+".")+(ok?" Réservé aux formateurs et au Lead / Co-Lead "+fd.label+" ; l'agent évalué voit ses résultats.":"")));
  if(ok){
    const inF=agents.filter(a=>(a.formations||{})[fd.id]).sort((x,y)=>String(x.name).localeCompare(y.name));
    const sa=el("select",{id:"ev-agent","aria-label":"Agent évalué"},el("option",{value:""},"— Agent évalué —"),inF.map(a=>el("option",{value:a.id,selected:a.id===evalDraft.agent},a.name)));
    sa.addEventListener("change",()=>{evalDraft.agent=sa.value;renderShell()});
    let lastPart=null;
    const rows=K.qcm?EVAL_CRIT.map((c,i)=>{const head=c.part!==lastPart?el("h4",{class:"qcm-part"},c.part):null;lastPart=c.part;
      return[head,el("div",{class:"qcm-q"},
        el("p",{class:"qcm-text"},el("b",{},"Question "+(i+1)+" : "),c.label),
        el("p",{class:"qcm-ans"},el("span",{},"Réponse attendue : "),c.answer),
        el("div",{class:"eval-pts",role:"group","aria-label":"Question "+(i+1)},QCM_MARKS.map(([v,l])=>el("button",{type:"button",class:"chip qcm-"+String(v).replace(".",""),"aria-pressed":String(evalDraft.scores[c.id]===v),
          onclick:()=>{if(evalDraft.scores[c.id]===v)delete evalDraft.scores[c.id];else evalDraft.scores[c.id]=v;renderShell()}},l))))]}).flat().filter(Boolean)
    :EVAL_CRIT.map(c=>el("div",{class:"eval-row"},el("span",{class:"eval-lbl"},c.label),
      el("div",{class:"eval-pts",role:"group","aria-label":c.label},Array.from({length:EVAL_MAX+1},(_,i)=>el("button",{type:"button",class:"chip","aria-pressed":String(evalDraft.scores[c.id]===i),
        onclick:()=>{if(evalDraft.scores[c.id]===i)delete evalDraft.scores[c.id];else evalDraft.scores[c.id]=i;renderShell()}},String(i))))));
    const tot=evalTotal(evalDraft.scores),done=EVAL_CRIT.every(c=>typeof evalDraft.scores[c.id]==="number");
    const ta=el("textarea",{id:"ev-note",rows:"3",maxlength:"1000",placeholder:"Remarques (facultatif) : points forts, points à revoir…"});ta.value=evalDraft.note;
    ta.addEventListener("input",()=>{evalDraft.note=ta.value});
    box.append(el("form",{class:"eval-form",onsubmit:ev=>{ev.preventDefault();saveEval(fd)}},
      sa,...rows,ta,
      el("div",{class:"eval-foot"},el("span",{class:"eval-sum"},"Total : ",el("b",{},(done?frNum(tot):frNum(tot)+" (incomplet)")+" / "+EVAL_TOTAL)),
        el("button",{type:"submit",class:"primary",disabled:evalBusy},evalBusy?"Enregistrement…":"Enregistrer l'évaluation "+K.label.toLowerCase()))));
    const fs=el("select",{"aria-label":"Filtrer les évaluations"},el("option",{value:""},"Tous les agents"),
      inF.filter(a=>all.some(e=>e.agentId===a.id)).map(a=>el("option",{value:a.id,selected:a.id===evalFilter},a.name)));
    fs.addEventListener("change",()=>{evalFilter=fs.value;renderShell()});
    box.append(el("div",{class:"eval-head"},el("h4",{},"Évaluations enregistrées"),fs));
  }
  box.append(list.length?el("div",{class:"eval-list"},list.slice(0,60).map(e=>evalCard(e,canTrain()||(e.by===me.id)))):el("p",{class:"sup-line"},"Aucune évaluation pour l'instant."));
  return box;
}

function syncContractListener(){
  const want=!me?null:ctrAdmin()?"all":"visible";
  if(want===ctrMode)return;
  if(ctrUnsub){try{ctrUnsub()}catch(e){}ctrUnsub=null}
  ctrMode=want;contracts=[];if(!want)return;
  const cb=s=>{contracts=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()};
  // les agents ne lisent que les contrats rendus visibles (les règles Firebase l'imposent)
  ctrUnsub=want==="all"?db.collection("contracts").onSnapshot(cb,e=>console.error(e)):db.where("contracts","visible",true).onSnapshot(cb,e=>console.error(e));
}
const ctrBlank=()=>({id:null,title:"",partner:"",content:"",amount:"",startDate:today(),endDate:"",status:"actif",visible:false});
async function ctrSave(){
  if(!ctrAdmin()||!ctrEdit)return;const u=ctrEdit;
  const title=u.title.trim().slice(0,120);if(!title){toast("Donne un titre au contrat.");return}
  if(u.endDate&&u.startDate&&u.endDate<u.startDate){toast("La date de fin est avant la date de début.");return}
  const d={title,partner:u.partner.trim().slice(0,120),content:u.content.trim().slice(0,8000),amount:u.amount.trim().slice(0,120),
    startDate:u.startDate||null,endDate:u.endDate||null,status:u.status,visible:!!u.visible,updatedAt:Date.now(),updatedBy:me.name||me.id};
  try{
    if(u.id){await db.doc("contracts/"+u.id).update(d);toast("Contrat enregistré");audit("Contrat modifié",title)}
    else{await db.collection("contracts").add({...d,createdAt:Date.now(),createdBy:me.name||me.id});toast("Contrat créé");audit("Contrat créé",title+(d.visible?" · visible":" · caché"))}
    ctrEdit=null;renderContracts();
  }catch(e){fail(e)}
}
async function ctrToggleVisible(c){
  if(!ctrAdmin())return;
  try{await db.doc("contracts/"+c.id).update({visible:!c.visible,updatedAt:Date.now(),updatedBy:me.name||me.id});
    toast(c.visible?"Contrat caché aux agents":"Contrat visible par les agents");audit(c.visible?"Contrat caché aux agents":"Contrat rendu visible",c.title)}catch(e){fail(e)}
}
async function ctrDelete(c){
  if(!ctrAdmin())return;
  undoable("Contrat « "+c.title+" » supprimé",c.id,async()=>{await db.doc("contracts/"+c.id).delete();audit("Contrat supprimé",c.title)});
}
function ctrEditor(){
  const u=ctrEdit;
  const inp=(id,key,ph,max,type)=>{const i=el("input",{id,type:type||"text",placeholder:ph||"",maxlength:max||"120"});i.value=u[key]||"";i.addEventListener("input",()=>{u[key]=i.value});return i};
  const st=el("select",{id:"ctr-status"},Object.entries(CTR_STATUS).map(([k,l])=>el("option",{value:k},l)));st.value=u.status;st.addEventListener("change",()=>{u.status=st.value});
  const ta=el("textarea",{id:"ctr-content",maxlength:"8000",placeholder:"Clauses du contrat : engagements de chaque partie, conditions, durée, contacts…"});ta.value=u.content;ta.addEventListener("input",()=>{u.content=ta.value});
  const vis=el("input",{type:"checkbox",id:"ctr-visible"});vis.checked=!!u.visible;vis.addEventListener("change",()=>{u.visible=vis.checked});
  const f=(label,node,wide)=>el("div",{class:"field"+(wide?" wide":"")},el("label",{for:node.id},label),node);
  return el("section",{class:"panel ctr-editor"},el("h3",{},u.id?"Modifier le contrat":"Nouveau contrat"),
    el("div",{class:"ctr-grid"},f("Titre",inp("ctr-title","title","ex. Contrat de sécurité — Vanilla Unicorn"),true),f("Partenaire (entreprise, personne…)",inp("ctr-partner","partner","ex. Vanilla Unicorn")),
      f("Montant / contrepartie",inp("ctr-amount","amount","ex. 15 000 $ par semaine")),f("Début",inp("ctr-start","startDate","","10","date")),f("Fin (facultatif)",inp("ctr-end","endDate","","10","date")),
      f("Statut",st),f("Contenu du contrat",ta,true)),
    el("label",{class:"check",for:"ctr-visible"},vis,el("span",{},el("b",{},"Visible par les agents"),"  — décoché, seuls les administrateurs le voient")),
    el("div",{class:"acc-row"},el("span",{class:"grow"}),el("button",{type:"button",onclick:()=>{ctrEdit=null;renderContracts()}},"Annuler"),el("button",{type:"button",class:"primary",onclick:ctrSave},u.id?"Enregistrer":"Créer le contrat")));
}
function renderContracts(){
  const root=$("#v-contrats");if(!root)return;
  const admin=ctrAdmin();
  keepFocus(()=>{
    root.replaceChildren();
    const nAct=contracts.filter(c=>c.status==="actif").length;
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Partenariats"),el("h2",{},"Contrats"),
      el("p",{class:"lede"},admin?"Les contrats passés par le LSPD. Choisis pour chacun s'il est visible par les agents ou réservé aux administrateurs.":"Les contrats en place avec le LSPD : ce qui a été convenu avec chaque partenaire.")),
      el("div",{class:"stats"},el("div",{class:"stat good"},el("b",{},String(nAct)),el("span",{},"Actifs")),el("div",{class:"stat"},el("b",{},String(contracts.length)),el("span",{},admin?"Au total":"Visibles")),
        admin?el("div",{class:"stat warn"},el("b",{},String(contracts.filter(c=>!c.visible).length)),el("span",{},"Cachés aux agents")):null)));
    if(admin&&ctrEdit)root.append(ctrEditor());
    const qi=el("input",{type:"search",id:"ctr-q",placeholder:"Rechercher un contrat ou un partenaire…","aria-label":"Rechercher un contrat",value:ctrQ});
    qi.addEventListener("input",()=>{ctrQ=qi.value;renderContracts()});
    root.append(el("div",{class:"toolbar"},qi,
      el("div",{class:"filters",style:"margin:0"},[["all","Tous"],...Object.entries(CTR_STATUS)].map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(ctrF===k),onclick:()=>{ctrF=k;renderContracts()}},l))),
      admin&&!ctrEdit?el("button",{type:"button",class:"primary",onclick:()=>{ctrEdit=ctrBlank();renderContracts();setTimeout(()=>{const t=$("#ctr-title");if(t)t.focus()},0)}},"+ Nouveau contrat"):null));
    const q=normName(ctrQ);
    const order={actif:0,attente:1,suspendu:2,termine:3};
    const list=contracts.filter(notDel).filter(c=>(ctrF==="all"||c.status===ctrF)&&(!q||normName(c.title).includes(q)||normName(c.partner||"").includes(q)))
      .sort((a,b)=>(order[a.status]??9)-(order[b.status]??9)||(b.createdAt||0)-(a.createdAt||0));
    if(!list.length){root.append(el("div",{class:"state"},contracts.length?"Aucun contrat dans ce filtre.":admin?"Aucun contrat pour l'instant. Crée le premier avec « + Nouveau contrat ».":"Aucun contrat n'est partagé avec les agents pour l'instant."));return}
    root.append(el("div",{class:"ctr-grid-list"},list.map(c=>{
      const open=!!ctrOpen[c.id],long=String(c.content||"").length>280;
      return el("article",{class:"panel ctr-card st-"+c.status+(c.visible?"":" hidden-ctr")},
        el("div",{class:"ctr-top"},el("span",{class:"ctr-st "+c.status},CTR_STATUS[c.status]||c.status),
          admin?el("span",{class:"ctr-vis "+(c.visible?"on":"off")},c.visible?"👁 Visible par les agents":"🔒 Caché aux agents"):null),
        el("h3",{},c.title),
        c.partner?el("div",{class:"sup-line"},"Partenaire : ",el("b",{},c.partner)):null,
        el("dl",{class:"ctr-meta"},
          c.startDate?[el("dt",{},"Début"),el("dd",{},fmtDate(c.startDate))]:null,
          c.endDate?[el("dt",{},"Fin"),el("dd",{},fmtDate(c.endDate))]:null,
          c.amount?[el("dt",{},"Montant"),el("dd",{},c.amount)]:null),
        c.content?el("p",{class:"ctr-content"},open||!long?c.content:String(c.content).slice(0,280)+"…"):null,
        long?el("button",{type:"button",class:"linkish ctr-more",onclick:()=>{ctrOpen[c.id]=!open;renderContracts()}},open?"Réduire":"Lire tout le contrat"):null,
        admin?el("div",{class:"ctr-actions"},
          el("label",{class:"ctr-switch",title:"Visible par les agents"},el("input",{type:"checkbox",checked:!!c.visible,onchange:()=>ctrToggleVisible(c)}),el("span",{class:"sw"}),"Visible agents"),
          el("span",{class:"grow"}),
          el("button",{type:"button",class:"small",onclick:()=>{ctrEdit={id:c.id,title:c.title||"",partner:c.partner||"",content:c.content||"",amount:c.amount||"",startDate:c.startDate||"",endDate:c.endDate||"",status:c.status||"actif",visible:!!c.visible};renderContracts();scrollTo({top:0,behavior:reduceMotion()?"auto":"smooth"})}},"Modifier"),
          el("button",{type:"button",class:"x"+(ctrDelArm===c.id?" confirm":""),onclick:()=>ctrDelete(c)},ctrDelArm===c.id?"Confirmer":"Supprimer")):null,
        el("span",{class:"ctr-by"},"Mis à jour "+relTime(c.updatedAt||c.createdAt)+(c.updatedBy||c.createdBy?" par "+(c.updatedBy||c.createdBy):"")));
    })));
  });
}

/* ---------- organigramme : qui supervise qui ---------- */
// Lecture : de haut en bas. Consultation par défaut ; « Modifier l'organigramme » active le glisser-déposer et le placement par clic.
let orgQ="",orgQSeen="",orgEdit=false,orgSel=null,orgUndo=null,orgLayout="tree",orgZoom=1,orgAutoFit=true;const orgFold=new Set();
const ORG_COL=["#9aa6bf","#6fd394","#5bc0a8","#5b9cf0","#7b8cff","#a77bff","#d27bff","#f0bb4a","#ff9f4a","#ff7a6b","#e0b44a"];
const orgCol=g=>ORG_COL[gIdx(g)]||"#9aa6bf";
function orgModel(){
  const byId=new Map(agents.map(a=>[a.id,a]));
  const supOfA=a=>a.supervisor&&a.supervisor!==a.id&&byId.has(a.supervisor)?a.supervisor:null;
  const kids=new Map();agents.forEach(a=>{const s=supOfA(a);if(s){if(!kids.has(s))kids.set(s,[]);kids.get(s).push(a)}});
  // tous ceux qui sont en dessous d'un agent (pour interdire les boucles)
  const below=id=>{const out=new Set();const walk=x=>(kids.get(x)||[]).forEach(k=>{if(!out.has(k.id)&&k.id!==id){out.add(k.id);walk(k.id)}});walk(id);return out};
  return{byId,supOfA,kids,below};
}
function renderOrg(){
  const root=$("#v-organigramme");
  const keepX=[...root.querySelectorAll(".org-box")].map(b=>b.scrollLeft),keepY=[...root.querySelectorAll(".org-box")].map(b=>b.scrollTop);
  const {supOfA,kids,below}=orgModel();
  const ord=(x,y)=>gIdx(y.grade)-gIdx(x.grade)||String(x.name).localeCompare(String(y.name),"fr",{sensitivity:"base"});
  const q=normName(orgQ),hit=a=>q&&(normName(a.name).includes(q)||normName(a.matricule||"").includes(q));
  const canOpen=perm("viewAll")||perm("edit"),canMove=canOrg();
  if(!canMove)orgEdit=false;
  const edit=orgEdit;
  if(orgSel&&!agents.some(a=>a.id===orgSel))orgSel=null;
  // en cherchant, on déplie les branches qui contiennent un résultat
  if(q)agents.filter(hit).forEach(a=>{let s=supOfA(a),n=0;while(s&&n++<50){orgFold.delete(s);s=supOfA(agents.find(x=>x.id===s)||{})}});
  const card=(a,withSup)=>{
    const n=(kids.get(a.id)||[]).length,click=edit?()=>{if(Date.now()-orgDrag.end<350)return;orgSel=orgSel===a.id?null:a.id;renderOrg()}:(canOpen||supOf(a))?()=>{if(Date.now()-orgPanEnd<300)return;openAgent(a.id,null)}:null;
    const c=el(click?"button":"div",{type:click?"button":null,"data-id":a.id,class:"org-card"+(hit(a)?" hit":"")+(edit?" movable":"")+(orgSel===a.id?" sel":""),style:"--gc:"+orgCol(a.grade),onclick:click,
        title:edit?"Glisse pour déplacer, ou clique pour choisir son superviseur":(canOpen||supOf(a))?"Ouvrir la fiche de "+a.name:a.name},
      el("span",{class:"mono-ini","aria-hidden":"true"},initials(a.name)),
      el("span",{class:"org-txt"},el("b",{},a.name),el("span",{class:"org-rank"},gradeLabel(a.grade)+(a.matricule?" · "+a.matricule:"")),
        withSup?el("span",{class:"org-n"},supOfA(a)?"Sous "+agentName(supOfA(a)):"Sans superviseur"):null,
        n?el("span",{class:"org-n"},"Supervise "+plural(n,"agent")):null));
    if(edit)c.addEventListener("pointerdown",ev=>orgPointerDown(ev,a,c,below));
    return c};
  const seen=new Set();
  const node=a=>{seen.add(a.id);const ch=(kids.get(a.id)||[]).filter(c=>!seen.has(c.id)).sort(ord);const folded=orgFold.has(a.id);
    return el("li",{},card(a),
      ch.length?el("button",{type:"button",class:"org-fold","aria-expanded":String(!folded),title:folded?"Afficher les agents de "+a.name:"Masquer les agents de "+a.name,
        onclick:()=>{folded?orgFold.delete(a.id):orgFold.add(a.id);renderOrg()}},folded?"▸ "+ch.length:"▾"):null,
      ch.length&&!folded?el("ul",{},ch.map(node)):null)};
  const roots=agents.filter(a=>!supOfA(a)).sort(ord);
  const chiefs=roots.filter(a=>kids.has(a.id)),alone=roots.filter(a=>!kids.has(a.id));
  const nSup=kids.size,nSuped=agents.filter(supOfA).length;
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Encadrement"),el("h2",{},"Organigramme"),
      el("p",{class:"lede"},"Se lit de haut en bas : chaque agent supervise ceux qui sont reliés en dessous de lui. Clique-glisse pour te déplacer dans l'arbre, Ctrl + molette pour zoomer."+(edit?"":canOpen?" Un simple clic sur un agent ouvre sa fiche.":""))),
      el("div",{class:"stats"},el("div",{class:"stat"},el("b",{},String(nSup)),el("span",{},"Superviseurs")),el("div",{class:"stat good"},el("b",{},String(nSuped)),el("span",{},"Agents supervisés")),el("div",{class:"stat warn"},el("b",{},String(alone.length)),el("span",{},"Sans place")))));
    // barre d'outils
    const qi=el("input",{type:"search",id:"org-q",placeholder:"Trouver un agent ou un matricule…","aria-label":"Trouver un agent dans l'organigramme",value:orgQ});
    qi.addEventListener("input",()=>{orgQ=qi.value;renderOrg()});
    const anyFold=orgFold.size>0;
    root.append(el("div",{class:"toolbar org-tools"},qi,
      kids.size?el("button",{type:"button",onclick:()=>{if(anyFold)orgFold.clear();else kids.forEach((v,k)=>orgFold.add(k));renderOrg()}},anyFold?"Tout afficher":"Tout replier"):null,
      orgLayout==="tree"&&chiefs.length?el("div",{class:"org-zoom",role:"group","aria-label":"Zoom"},
        el("button",{type:"button",title:"Dézoomer",onclick:()=>{orgZoom=Math.max(.3,Math.round((orgZoom-.1)*10)/10);orgApplyZoom()}},"−"),
        el("span",{id:"org-zoom-v"},Math.round(orgZoom*100)+" %"),
        el("button",{type:"button",title:"Zoomer",onclick:()=>{orgZoom=Math.min(1.4,Math.round((orgZoom+.1)*10)/10);orgApplyZoom()}},"+"),
        el("button",{type:"button",title:"Tout voir d'un coup",onclick:()=>orgFit()},"Ajuster")):null,
      el("div",{class:"filters org-layout",role:"group","aria-label":"Affichage"},[["tree","Arbre"],["grade","Aligné par grade"]].map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(orgLayout===k),onclick:()=>{orgLayout=k;renderOrg()}},l))),
      canMove?el("button",{type:"button",class:edit?"primary":"",id:"org-edit",onclick:()=>{orgEdit=!orgEdit;orgSel=null;renderOrg()}},edit?"Terminer les modifications":"✎ Modifier l'organigramme"):null));
    // légende des grades présents
    const gs=GRADES.filter(g=>agents.some(a=>a.grade===g.id)).reverse();
    if(gs.length)root.append(el("div",{class:"org-legend"},el("span",{class:"lbl"},"Couleur = grade"),gs.map(g=>el("span",{class:"org-leg",style:"--gc:"+orgCol(g.id)},g.label))));
    // aide du mode modification
    if(edit)root.append(el("section",{class:"panel org-help"},
      el("h3",{},"Mode modification"),
      el("div",{class:"org-steps"},
        el("div",{},el("b",{},"Glisser-déposer"),el("span",{},"Attrape un agent et lâche-le sur un autre : sur le ",el("em",{},"haut")," de la carte il passe au-dessus (il devient son superviseur), sur le ",el("em",{},"bas")," il passe en dessous, sur un ",el("em",{},"côté")," (ou juste à gauche / à droite de la carte) il se met à côté, au même niveau (même superviseur). L'affichage « Aligné par grade » range tout le monde en lignes par grade. Une étiquette verte te dit ce qui va se passer.")),
        el("div",{},el("b",{},"Ou en un clic"),el("span",{},"Clique sur un agent, puis choisis son superviseur ou à côté de qui le mettre. Pratique sur téléphone.")),
        el("div",{},el("b",{},"Sortir quelqu'un"),el("span",{},"Lâche-le dans la zone « Sans place » en bas de la page."))),
      orgUndo?el("div",{class:"acc-row",style:"margin-top:10px"},el("span",{class:"sup-line"},"Dernier changement : "+orgUndo.label),el("button",{type:"button",onclick:orgUndoLast},"↶ Annuler ce changement")):null));
    // panneau de placement (mode modification, après un clic sur un agent)
    if(edit&&orgSel)root.append(orgPlacePanel(agents.find(a=>a.id===orgSel),below));
    if(!agents.length){root.append(el("div",{class:"state"},"Aucun agent dans le registre."));return}
    if(!chiefs.length)root.append(el("div",{class:"state"},"Aucun lien de supervision pour l'instant."+(canMove?(edit?" Glisse un agent sur un autre pour commencer.":" Clique sur « Modifier l'organigramme » pour commencer."):"")));
    if(orgLayout==="grade"){
      // une ligne par grade, du plus haut au plus bas ; dans chaque ligne, les équipes restent groupées
      const bands=[...GRADES].reverse().map(g=>({g,l:agents.filter(a=>a.grade===g.id)})).filter(b=>b.l.length);
      const other=agents.filter(a=>gIdx(a.grade)<0);if(other.length)bands.push({g:{id:"?",label:"Autre"},l:other});
      const teamKey=a=>{const s=supOfA(a);return s?agentName(s):"~"};
      root.append(el("div",{class:"org-bands"+(edit?" editing":"")},bands.map(b=>el("section",{class:"org-band",style:"--gc:"+orgCol(b.g.id)},
        el("div",{class:"org-band-lbl"},el("b",{},b.g.label),el("span",{},String(b.l.length))),
        el("div",{class:"org-band-cards"},b.l.sort((x,y)=>teamKey(x).localeCompare(teamKey(y),"fr")||String(x.name).localeCompare(String(y.name),"fr")).map(a=>card(a,true)))))));
    }else{chiefs.forEach(c=>root.append(el("div",{class:"org-box"+(edit?" editing":"")},el("div",{class:"org"},el("ul",{},node(c))))));}
    // agents restés hors de l'arbre (boucle de supervision : A supervise B qui supervise A)
    const reach=new Set();const walk=id=>{if(reach.has(id))return;reach.add(id);(kids.get(id)||[]).forEach(k=>walk(k.id))};roots.forEach(r=>walk(r.id));
    const loop=agents.filter(a=>!reach.has(a.id)).sort(ord);
    if(loop.length)root.append(el("div",{class:"notice bad"},"Boucle de supervision à corriger : "+loop.map(a=>a.name+" ← "+agentName(a.supervisor)).join(", ")));
    if((alone.length&&orgLayout!=="grade")||edit){
      root.append(el("h3",{class:"section-title"},el("span",{class:"stag"},"Sans place"),"Ni superviseur ni supervisé",el("span",{class:"count"},String(alone.length))));
      root.append(el("div",{class:"org-alone"+(edit?" org-drop":""),"data-drop":"none"},orgLayout==="grade"?[]:alone.map(a=>card(a)),
        edit?el("span",{class:"org-drop-hint"},alone.length?"Glisse ces agents sur un chef pour les placer. Dépose un agent ici pour le sortir de l'organigramme.":"Dépose un agent ici pour le sortir de l'organigramme."):null));
    }
  });
  // chaque arbre : position gardée, sinon centré ; glisser le fond pour se déplacer
  root.querySelectorAll(".org-box").forEach((b,i)=>{orgPan(b);const o=b.querySelector(".org");if(o)o.style.zoom=orgZoom;
    b.scrollLeft=keepX[i]!=null?keepX[i]:Math.max(0,(b.scrollWidth-b.clientWidth)/2);if(keepY[i]!=null)b.scrollTop=keepY[i]});
  // à la première ouverture, un arbre trop large est réduit pour tenir à l'écran (sans descendre sous 60 %)
  if(orgAutoFit&&orgLayout==="tree"&&root.querySelector(".org-box")){orgAutoFit=false;orgFit(.6)}
  // la recherche amène le premier résultat à l'écran
  if(q&&q!==orgQSeen){orgQSeen=q;const h=root.querySelector(".org-card.hit");if(h)h.scrollIntoView({block:"center",inline:"center",behavior:reduceMotion()?"auto":"smooth"})}
  if(!q)orgQSeen="";
}
function orgApplyZoom(){
  document.querySelectorAll("#v-organigramme .org-box").forEach(b=>{const o=b.querySelector(".org");if(!o)return;
    const mid=(b.scrollLeft+b.clientWidth/2)/(b.scrollWidth||1);o.style.zoom=orgZoom;b.scrollLeft=mid*b.scrollWidth-b.clientWidth/2});
  const v=$("#org-zoom-v");if(v)v.textContent=Math.round(orgZoom*100)+" %";
}
// zoom qui fait tenir l'arbre le plus large dans l'écran
function orgFit(min){
  let need=1;
  document.querySelectorAll("#v-organigramme .org-box").forEach(b=>{const o=b.querySelector(".org");if(!o)return;
    const z=o.style.zoom;o.style.zoom=1;const w=o.scrollWidth;o.style.zoom=z;need=Math.min(need,(b.clientWidth-16)/w)});
  orgZoom=Math.max(typeof min==="number"?min:.3,Math.min(1,Math.floor(need*20)/20));orgApplyZoom();
}
// faire glisser le fond de l'arbre pour se déplacer (souris)
let orgPanEnd=0;
function orgPan(b){
  // cliquer-glisser pour se déplacer dans l'arbre, comme une carte (partout en consultation, sur le fond en modification)
  b.addEventListener("pointerdown",ev=>{
    if(ev.pointerType!=="mouse"||ev.button!==0)return;
    if(ev.target.closest(".org-fold,select,input")||(orgEdit&&ev.target.closest(".org-card")))return;
    const x0=ev.clientX,y0=ev.clientY,sl=b.scrollLeft,st=b.scrollTop;let moved=false;
    const mv=e=>{const dx=e.clientX-x0,dy=e.clientY-y0;if(!moved&&Math.hypot(dx,dy)<5)return;
      if(!moved){moved=true;b.classList.add("panning")}e.preventDefault();b.scrollLeft=sl-dx;b.scrollTop=st-dy};
    const up=()=>{removeEventListener("pointermove",mv);removeEventListener("pointerup",up);b.classList.remove("panning");if(moved)orgPanEnd=Date.now()};
    addEventListener("pointermove",mv);addEventListener("pointerup",up);
  });
  // Ctrl + molette : zoom
  b.addEventListener("wheel",ev=>{if(!ev.ctrlKey)return;ev.preventDefault();
    orgZoom=Math.min(1.4,Math.max(.3,Math.round((orgZoom+(ev.deltaY<0?.1:-.1))*10)/10));orgApplyZoom()},{passive:false});
}
function orgPlacePanel(a,below){
  if(!a)return null;
  const ban=below(a.id);
  const opts=agents.filter(x=>x.id!==a.id&&!ban.has(x.id)).sort((x,y)=>String(x.name).localeCompare(y.name));
  const sel=el("select",{id:"org-place-sup","aria-label":"Superviseur de "+a.name},el("option",{value:""},"— Personne (sans superviseur) —"),agentOpts(opts,a.supervisor));
  const under=(orgModel().kids.get(a.id)||[]).map(x=>x.name);
  return el("section",{class:"panel org-place"},
    el("div",{class:"org-place-head"},el("span",{class:"mono-ini","aria-hidden":"true",style:"--gc:"+orgCol(a.grade)},initials(a.name)),
      el("div",{},el("h3",{},"Placer "+a.name),el("span",{class:"sup-line"},gradeLabel(a.grade)+(under.length?" · supervise "+under.join(", "):""))),
      el("button",{type:"button",class:"x",style:"margin-left:auto",onclick:()=>{orgSel=null;renderOrg()}},"Fermer ✕")),
    el("div",{class:"acc-row"},el("label",{class:"lbl",for:sel.id},"Son superviseur"),sel,
      el("button",{type:"button",class:"primary",onclick:()=>{const v=sel.value||null;if((a.supervisor||null)===v){toast("Rien n'a changé.");return}orgMove(a,v);orgSel=null}},"Valider"),
      el("span",{class:"grow"}),
      canOpenFiche()?el("button",{type:"button",onclick:()=>openAgent(a.id,null)},"Ouvrir la fiche"):null),
    (()=>{const ss=el("select",{id:"org-place-side","aria-label":"Mettre "+a.name+" à côté de"},el("option",{value:""},"— Choisir un agent —"),agentOpts(opts.filter(x=>!x.supervisor||!ban.has(x.supervisor)),null));
      return el("div",{class:"acc-row",style:"margin-top:8px"},el("label",{class:"lbl",for:ss.id},"Ou à côté de"),ss,
        el("button",{type:"button",onclick:()=>{const t=agents.find(x=>x.id===ss.value);if(!t){toast("Choisis un agent.");return}
          const sup=t.supervisor&&t.supervisor!==t.id&&agents.some(z=>z.id===t.supervisor)?t.supervisor:null;
          if((a.supervisor||null)===sup){toast(a.name+" est déjà au même niveau que "+t.name+".");return}orgMove(a,sup);orgSel=null}},"Mettre au même niveau"))})(),
    el("p",{class:"sup-line",style:"margin-top:6px"},"Les agents qu'il supervise restent avec lui."));
}
const canOpenFiche=()=>perm("viewAll")||perm("edit");
// mettre un agent sous un superviseur (ou nulle part), avec possibilité d'annuler
async function orgMove(a,sid){
  orgUndo={label:a.name+(sid?" placé sous "+agentName(sid):" sorti de l'organigramme"),changes:[[a.id,a.supervisor||null]]};
  await setSupervisor(a,sid);
}
// placer un agent au-dessus d'un autre : il prend la place de la cible dans l'arbre et devient son superviseur
async function orgPlaceAbove(a,tid){
  const t=agents.find(x=>x.id===tid);if(!t||!canOrg())return;
  const newSup=t.supervisor&&t.supervisor!==a.id?t.supervisor:null;
  orgUndo={label:a.name+" placé au-dessus de "+t.name,changes:[[a.id,a.supervisor||null],[t.id,t.supervisor||null]]};
  try{
    if((a.supervisor||null)!==newSup)await db.doc("agents/"+a.id).update({supervisor:newSup});
    await db.doc("agents/"+t.id).update({supervisor:a.id});
    toast(a.name+" supervise maintenant "+t.name+(newSup?" (sous "+agentName(newSup)+")":""));
    audit("Superviseur modifié",t.name+" : "+a.name+(newSup?" · "+a.name+" : "+agentName(newSup):""));
    notify(a.id,"Tu es maintenant l'officier superviseur de "+t.name+".",t.id);notify(t.id,"Ton officier superviseur est maintenant "+a.name+".",t.id);
  }catch(e){fail(e)}
}
async function orgUndoLast(){
  const u=orgUndo;if(!u||!canOrg())return;orgUndo=null;
  try{for(const[id,sup]of u.changes)await db.doc("agents/"+id).update({supervisor:sup});
    toast("Changement annulé");audit("Organigramme : changement annulé",u.label)}catch(e){fail(e)}
  renderOrg();
}

/* glisser-déposer dans l'organigramme (souris : tout de suite ; tactile : appui long) */
const orgDrag={end:0};
function orgPointerDown(ev,a,card,below){
  if(ev.button>0||orgDrag.a)return;
  const touch=ev.pointerType!=="mouse",x0=ev.clientX,y0=ev.clientY;
  // l'agent ne peut pas passer sous lui-même ni sous quelqu'un qu'il supervise (boucle)
  const banned=below(a.id);banned.add(a.id);
  let started=false,ghost=null,hint=null,zone=null,target=null,timer=null,last={x:x0,y:y0};
  const begin=()=>{
    started=true;orgDrag.a=a;
    const r=card.getBoundingClientRect();
    ghost=card.cloneNode(true);ghost.classList.remove("rise","hit","dragging","sel");ghost.classList.add("org-ghost");ghost.removeAttribute("data-id");
    ghost.style.width=r.width+"px";
    hint=el("div",{class:"org-hint"});
    // calque posé sur la carte visée : moitié haute « au-dessus », moitié basse « en dessous »
    zone=el("div",{class:"org-zone",hidden:true},el("div",{class:"oz-top"},"↑ Au-dessus"),el("div",{class:"oz-left"},"⇠"),el("div",{class:"oz-mid"}),el("div",{class:"oz-right"},"⇢"),el("div",{class:"oz-bot"},"↓ En dessous"));
    document.body.append(zone,ghost,hint);card.classList.add("dragging");document.body.classList.add("org-dragging");
    if(navigator.vibrate&&touch)try{navigator.vibrate(15)}catch(e){}
    move(last.x,last.y);
  };
  const pick=(x,y)=>{
    const t=document.elementFromPoint(x,y);
    const c=t&&t.closest(".org-card[data-id]"),z=t&&t.closest("[data-drop=none]");
    if(c&&c!==card){
      const id=c.dataset.id,r=c.getBoundingClientRect(),up=y<r.top+r.height/2,tg=agents.find(x=>x.id===id);
      // bords gauche / droit : à côté (même superviseur que la cible)
      const side=x<r.left+r.width*.3?"left":x>r.right-r.width*.3?"right":null;
      if(side&&tg){const ts=tg.supervisor&&tg.supervisor!==tg.id&&agents.some(z=>z.id===tg.supervisor)?tg.supervisor:null;
        return{el:c,id,rect:r,mode:"side",side,sup:ts,ok:!banned.has(id)&&(a.supervisor||null)!==ts&&!banned.has(ts),name:tg.name}}
      if(up)return{el:c,id,rect:r,mode:"above",ok:!!tg&&!banned.has(id)&&tg.supervisor!==a.id,name:tg?tg.name:""};
      return{el:c,id,rect:r,mode:"below",ok:!banned.has(id)&&a.supervisor!==id,name:tg?tg.name:""};
    }
    if(z)return{el:z,id:null,mode:"none",ok:!!a.supervisor};
    // juste à gauche ou à droite d'une carte (dans le vide) : à côté
    let best=null;
    document.querySelectorAll(".org-card[data-id]").forEach(cc=>{if(cc===card)return;const r=cc.getBoundingClientRect();
      if(y<r.top-6||y>r.bottom+6)return;const dx=x<r.left?r.left-x:x>r.right?x-r.right:0;if(dx>0&&dx<=90&&(!best||dx<best.dx))best={cc,r,dx,side:x<r.left?"left":"right"}});
    if(best){const id=best.cc.dataset.id,tg=agents.find(q=>q.id===id);if(tg){const ts=tg.supervisor&&tg.supervisor!==tg.id&&agents.some(z2=>z2.id===tg.supervisor)?tg.supervisor:null;
      return{el:best.cc,id,rect:best.r,mode:"side",side:best.side,sup:ts,ok:!banned.has(id)&&(a.supervisor||null)!==ts&&!banned.has(ts),name:tg.name}}}
    return null;
  };
  const move=(x,y)=>{
    ghost.style.transform="translate("+(x+18)+"px,"+(y+18)+"px) rotate(-2deg) scale(.85)";
    hint.style.transform="translate("+(x+18)+"px,"+(y-14)+"px)";
    const t=pick(x,y);
    if(target)target.el.classList.remove("drop-ok","drop-no");
    target=t;if(t)t.el.classList.add(t.ok?"drop-ok":"drop-no");
    if(t&&t.rect){
      const r=t.rect;zone.hidden=false;
      Object.assign(zone.style,{left:(r.left-32)+"px",top:(r.top-30)+"px",width:(r.width+64)+"px",height:(r.height+60)+"px"});
      zone.className="org-zone "+(t.mode==="above"?"up":t.mode==="side"?t.side:"down")+(t.ok?"":" no");
    }else zone.hidden=true;
    hint.textContent=!t?"":!t.ok?"Impossible ici":t.mode==="above"?a.name+" deviendra le superviseur de "+t.name:t.mode==="side"?a.name+" sera à côté de "+t.name+(t.sup?" (sous "+agentName(t.sup)+")":" (sans superviseur)"):t.mode==="below"?a.name+" sera supervisé par "+t.name:"Sortir "+a.name+" de l'organigramme";
    hint.className="org-hint"+(t?(t.ok?" ok":" no"):"");
    // défilement automatique près des bords
    const m=60;if(y<m)scrollBy(0,-12);else if(y>innerHeight-m)scrollBy(0,12);
    const box=document.elementFromPoint(x,y);const ob=box&&box.closest(".org-box");
    if(ob){const r=ob.getBoundingClientRect();if(x<r.left+m)ob.scrollLeft-=12;else if(x>r.right-m)ob.scrollLeft+=12}
  };
  const blockScroll=e=>{if(started)e.preventDefault()};
  const onMove=e=>{
    last={x:e.clientX,y:e.clientY};
    if(!started){
      const d=Math.hypot(e.clientX-x0,e.clientY-y0);
      if(touch){if(d>10)cleanup()}else if(d>6)begin();
      return;
    }
    e.preventDefault();move(e.clientX,e.clientY);
  };
  const cleanup=()=>{
    clearTimeout(timer);
    removeEventListener("pointermove",onMove);removeEventListener("pointerup",onUp);removeEventListener("pointercancel",onCancel);
    document.removeEventListener("touchmove",blockScroll,{passive:false});
    [ghost,hint,zone].forEach(n=>{if(n)n.remove()});card.classList.remove("dragging");document.body.classList.remove("org-dragging");
    if(target)target.el.classList.remove("drop-ok","drop-no");
    if(started)orgDrag.end=Date.now();orgDrag.a=null;
  };
  const onUp=()=>{
    const t=target,was=started;cleanup();
    if(!was||!t)return;
    if(!t.ok){toast(!t.id?a.name+" n'a pas de superviseur.":t.mode==="side"&&!banned.has(t.id)?a.name+" est déjà au même niveau que "+t.name+".":banned.has(t.id)?a.name+" supervise déjà "+t.name+" (directement ou plus bas) : impossible.":t.mode==="above"?a.name+" supervise déjà "+t.name+".":a.name+" est déjà sous "+t.name+".");return}
    if(t.mode==="above")orgPlaceAbove(a,t.id);else if(t.mode==="side")orgMove(a,t.sup);else orgMove(a,t.id);
  };
  const onCancel=()=>cleanup();
  addEventListener("pointermove",onMove,{passive:false});addEventListener("pointerup",onUp);addEventListener("pointercancel",onCancel);
  document.addEventListener("touchmove",blockScroll,{passive:false});
  if(touch)timer=setTimeout(begin,380);
}

/* ---------- import d'une sauvegarde ---------- */
let imp=null,impBusy=false,impProg="",impWord="",impReplace=true,impDone=null;
const BK_SITES=["LSPD — Centre de commandement","Intranet LSPD"];
function validateBackup(j){
  if(!j||typeof j!=="object"||Array.isArray(j))return"Ce fichier n'est pas une sauvegarde du site.";
  if(!BK_SITES.includes(j.site))return"Ce fichier ne vient pas du site LSPD — Centre de commandement.";
  if(j.version!==1)return"Version de sauvegarde inconnue ("+String(j.version)+").";
  const okId=x=>x&&typeof x==="object"&&typeof x.id==="string"&&x.id.length>0&&x.id.length<=150&&!x.id.includes("/")&&x.id!=="."&&x.id!=="..";
  const okKey=k=>k.length>0&&k.length<=150&&!k.includes("/")&&k!=="."&&k!=="..";
  const isStr=v=>typeof v==="string";
  const lists={agents:x=>isStr(x.name)&&x.name.trim().length>0,entries:x=>isStr(x.agentId)&&isStr(x.note),blames:x=>isStr(x.agentId)&&isStr(x.reason),
    ppa:x=>isStr(x.name)&&typeof x.score==="number"&&["ok","ko"].includes(x.result),requests:x=>isStr(x.agentId)&&isStr(x.formation)};
  for(const[k,test]of Object.entries(lists)){
    if(k==="requests"&&j[k]==null)continue;
    if(!Array.isArray(j[k]))return"La partie « "+k+" » manque ou est abîmée.";
    if(j[k].length>5000)return"La partie « "+k+" » est anormalement grande.";
    const bad=j[k].findIndex(x=>!okId(x)||!test(x));
    if(bad>=0)return"Élément n°"+(bad+1)+" de « "+k+" » invalide.";
    if(new Set(j[k].map(x=>x.id)).size!==j[k].length)return"Doublons dans « "+k+" ».";
  }
  for(const k of["contracts","feedback"]){
    if(j[k]==null)continue;
    if(!Array.isArray(j[k])||j[k].length>5000)return"La partie « "+k+" » est abîmée.";
    const bad=j[k].findIndex(x=>!okId(x)||(k==="contracts"?!isStr(x.title):!isStr(x.text)));
    if(bad>=0)return"Élément n°"+(bad+1)+" de « "+k+" » invalide.";
  }
  for(const k of["criteria","civils","config"])if(!j[k]||typeof j[k]!=="object"||Array.isArray(j[k]))return"La partie « "+k+" » manque ou est abîmée.";
  for(const[k,v]of Object.entries(j.criteria))if(!okKey(k)||!v||!Array.isArray(v.items))return"Critère « "+k+" » invalide.";
  for(const[k,v]of Object.entries(j.civils))if(!okKey(k)||!v||!isStr(v.name)||!Array.isArray(v.weapons))return"Fiche civile « "+k+" » invalide.";
  for(const k of["formations","exam-ppa","exam-rookie","defcon","formation-req","equipment","fchat","bulletins","fcollab"])if(j.config[k]!=null&&!Array.isArray(j.config[k]))return"Configuration « "+k+" » invalide.";
  return null;
}
async function readBackupFile(f){
  impDone=null;impWord="";impReplace=true;$("#imp-fname").textContent=f.name;
  if(f.size>15*1024*1024){imp={err:"Fichier trop gros ("+Math.round(f.size/1048576)+" Mo) : ce n'est pas une sauvegarde du site."};renderImport();return}
  let j;try{j=JSON.parse(await f.text())}catch(e){imp={err:"Ce fichier n'est pas lisible : ce n'est pas un fichier JSON valide."};renderImport();return}
  const err=validateBackup(j);
  imp=err?{err}:{data:j,name:f.name};
  renderImport();
}
function renderImport(){
  const box=$("#imp-check");if(!box)return;
  $("#imp-ro").hidden=isOwner;$("#imp-pick").hidden=!isOwner;
  if(!isOwner){box.replaceChildren();return}
  $("#imp-btn").disabled=impBusy;
  keepFocus(()=>{
    box.replaceChildren();
    if(impDone){box.append(el("div",{class:"notice "+(impDone.fail?"bad":"good")},impDone.text));return}
    if(!imp)return;
    if(imp.err){box.append(el("div",{class:"notice bad"},"Fichier refusé : "+imp.err+" Rien n'a été modifié."));return}
    const j=imp.data,n=x=>Array.isArray(x)?x.length:Object.keys(x||{}).length;
    const rows=[["Agents",n(j.agents),agents.length],["Remarques",n(j.entries),entries.length],["Blâmes",n(j.blames),blames.length],["PPA",n(j.ppa),ppas.length],
      ["Civils (fiches d'armes)",n(j.civils),Object.keys(civils).length],["Critères et modules",n(j.criteria),Object.keys(criteria).length],["Demandes de formation",n(j.requests),requests.length],
      ["Formations créées",n(j.config.formations),cfg.formations.length],["Questions ajoutées (Test PPA)",n(j.config["exam-ppa"]),cfg["exam-ppa"].length],
      ["Questions ajoutées (Entretien Rookie)",n(j.config["exam-rookie"]),cfg["exam-rookie"].length],["Équipement (lignes)",n(j.config.equipment),cfg.equipment.length],
      ["Contrats",j.contracts?n(j.contracts):"—",contracts.length],["Bulletins de formation",j.bulletinItems?Object.values(j.bulletinItems).reduce((t,l)=>t+(Array.isArray(l)?l.length:0),0):"—",Object.values(bulItems).reduce((t,l)=>t+l.length,0)],["Suggestions / bugs",j.feedback?n(j.feedback):"—",feedback.length]];
    const when=j.exportedAt?new Date(j.exportedAt):null;
    const word=el("input",{id:"imp-word",placeholder:"IMPORTER",autocomplete:"off","aria-label":"Écris IMPORTER pour confirmer",style:"width:160px;font-family:var(--f-mono)"});
    word.value=impWord;word.addEventListener("input",()=>{impWord=word.value;go.disabled=impBusy||impWord.trim().toUpperCase()!=="IMPORTER"});
    const rep=el("input",{type:"checkbox",id:"imp-rep"});rep.checked=impReplace;rep.addEventListener("change",()=>{impReplace=rep.checked;renderImport()});
    const go=el("button",{type:"button",class:"danger",id:"imp-go",disabled:impBusy||impWord.trim().toUpperCase()!=="IMPORTER",onclick:runImport},impBusy?"Import en cours…":"Importer la sauvegarde");
    box.append(el("div",{class:"imp-card"},
      el("div",{class:"notice good"},"Fichier vérifié : c'est bien une sauvegarde valide du site."+(when&&!isNaN(when)?" Faite le "+fmtDateTime(when.getTime())+(j.exportedBy?" par "+j.exportedBy:"")+".":"")),
      el("table",{class:"imp-table"},el("thead",{},el("tr",{},el("th",{},""),el("th",{},"Dans la sauvegarde"),el("th",{},"Sur le site maintenant"))),
        el("tbody",{},rows.map(([l,a,b])=>el("tr",{},el("td",{},l),el("td",{},String(a)),el("td",{class:a!==b?"diff":""},String(b)))))),
      el("label",{class:"check",for:"imp-rep"},rep,el("span",{},"Remettre le site exactement comme dans la sauvegarde : ce qui a été ajouté depuis (agents, remarques, PPA…) sera supprimé. Décoche pour seulement rajouter et remettre ce qui est dans le fichier.")),
      el("div",{class:"notice bad"},"Attention : l'import remplace les fiches, remarques, blâmes, formations, PPA, civils, questions, l'équipement, les contrats et le DEFCON par ceux du fichier. Ce n'est pas annulable. Télécharge d'abord une sauvegarde de l'état actuel pour pouvoir revenir en arrière."),
      el("div",{class:"acc-row"},el("button",{type:"button",onclick:downloadBackup},"Télécharger d'abord l'état actuel"),el("span",{class:"grow"}),
        el("label",{class:"lbl",for:"imp-word"},"Écris IMPORTER pour confirmer"),word,go,
        el("button",{type:"button",class:"x",disabled:impBusy,onclick:()=>{imp=null;impWord="";$("#imp-fname").textContent="";renderImport()}},"Annuler")),
      impProg?el("p",{class:"sup-line",id:"imp-prog"},impProg):null));
  });
}
async function runImport(){
  if(!isOwner||!imp||!imp.data||impBusy||impWord.trim().toUpperCase()!=="IMPORTER")return;
  const j=imp.data,strip=x=>{const{id,...d}=x;return d};
  const ops=[];
  const C=j.config||{};
  ["formations","exam-ppa","exam-rookie","formation-req","equipment","fchat","bulletins","fcollab"].forEach(k=>ops.push(["config/"+k,{items:Array.isArray(C[k])?C[k]:[]}]));
  const ds=C.defconState||{};
  ops.push(["config/defcon",{items:Array.isArray(C.defcon)?C.defcon:[],current:[1,2,3,4,5].includes(ds.current)?ds.current:null,until:typeof ds.until==="number"?ds.until:null}]);
  Object.entries(j.criteria).forEach(([k,v])=>ops.push(["criteria/"+k,v]));
  j.agents.forEach(x=>ops.push(["agents/"+x.id,strip(x)]));
  [["entries",j.entries],["blames",j.blames],["ppa",j.ppa],["requests",j.requests||[]]].forEach(([c,l])=>l.forEach(x=>ops.push([c+"/"+x.id,strip(x)])));
  Object.entries(j.civils).forEach(([k,v])=>ops.push(["civils/"+k,v]));
  if(Array.isArray(j.contracts))j.contracts.forEach(x=>ops.push(["contracts/"+x.id,strip(x)]));
  if(Array.isArray(j.ops))j.ops.filter(x=>x&&typeof x.id==="string"&&/^[A-Za-z0-9_-]{1,60}$/.test(x.id)&&typeof x.title==="string").forEach(x=>ops.push(["ops/"+x.id,strip(x)]));
  // bulletins des formations
  if(j.bulletinItems&&typeof j.bulletinItems==="object")Object.entries(j.bulletinItems).forEach(([f,l])=>{if(/^[A-Za-z0-9_-]{1,40}$/.test(f)&&Array.isArray(l))l.filter(x=>x&&typeof x.id==="string"&&/^[A-Za-z0-9_-]{1,60}$/.test(x.id)&&typeof x.title==="string").forEach(x=>ops.push(["bulletins/"+f+"/items/"+x.id,strip(x)]))});
  // suggestions : on remet seulement celles qui ont disparu (les votes et réponses en cours ne sont pas écrasés)
  if(Array.isArray(j.feedback)){const have=new Set(feedback.map(x=>x.id));j.feedback.filter(x=>!have.has(x.id)).forEach(x=>ops.push(["feedback/"+x.id,strip(x)]))}
  const dels=[];
  if(impReplace){
    const keep=(l)=>new Set(l.map(x=>x.id));
    const ka=keep(j.agents),ke=keep(j.entries),kb=keep(j.blames),kp=keep(j.ppa),kr=keep(j.requests||[]);
    agents.filter(x=>!ka.has(x.id)).forEach(x=>dels.push("agents/"+x.id));
    entries.filter(x=>!ke.has(x.id)).forEach(x=>dels.push("entries/"+x.id));
    blames.filter(x=>!kb.has(x.id)).forEach(x=>dels.push("blames/"+x.id));
    ppas.filter(x=>!kp.has(x.id)).forEach(x=>dels.push("ppa/"+x.id));
    requests.filter(x=>!kr.has(x.id)).forEach(x=>dels.push("requests/"+x.id));
    Object.keys(criteria).filter(k=>!(k in j.criteria)).forEach(k=>dels.push("criteria/"+k));
    Object.keys(civils).filter(k=>!(k in j.civils)).forEach(k=>dels.push("civils/"+k));
    if(Array.isArray(j.contracts)){const kc=keep(j.contracts);contracts.filter(x=>!kc.has(x.id)).forEach(x=>dels.push("contracts/"+x.id))}
    if(Array.isArray(j.feedback)){const kf=keep(j.feedback);feedback.filter(x=>!kf.has(x.id)).forEach(x=>dels.push("feedback/"+x.id))}
  }
  impBusy=true;let done=0,failed=0,total=0;
  const tick=()=>{impProg="Import en cours : "+done+" / "+total+(failed?" · "+failed+" refusé(s)":"");const pe=$("#imp-prog");if(pe)pe.textContent=impProg;else renderImport()};
  tick();
  // on ne réécrit pas ce qui est déjà identique sur le site
  const stable=v=>JSON.stringify(v,(k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,k2)=>(o[k2]=x[k2],o),{}):x);
  const cur={};
  [["agents",agents],["entries",entries],["blames",blames],["ppa",ppas],["requests",requests],["contracts",contracts]].forEach(([c,l])=>l.forEach(x=>{const{id,...d}=x;cur[c+"/"+id]=stable(d)}));
  Object.entries(criteria).forEach(([k,v])=>cur["criteria/"+k]=stable(v));Object.entries(civils).forEach(([k,v])=>cur["civils/"+k]=stable(v));
  const todo=ops.filter(([p,d])=>cur[p]!==stable(d));
  const jobs=[...todo.map(([p,d])=>()=>db.doc(p).set(d)),...dels.map(p=>()=>db.doc(p).delete())];
  total=jobs.length;tick();
  let i=0;
  const worker=async()=>{while(i<jobs.length){const job=jobs[i++];try{await job()}catch(e){failed++;console.error(e)}done++;if(done%10===0||done===total)tick()}};
  await Promise.all(Array.from({length:6},worker));
  impBusy=false;impProg="";
  impDone={fail:failed>0,text:failed?"Import terminé avec "+failed+" élément(s) refusé(s) sur "+total+" (souvent des données trop anciennes). Le reste a bien été importé.":"Sauvegarde importée : "+(todo.length?plural(todo.length,"élément")+" remis":"rien à remettre, tout était déjà identique")+(dels.length?", "+dels.length+" supprimé(s)":"")+"."};
  audit("Sauvegarde importée",(imp.name||"fichier")+" · "+plural(j.agents.length,"agent")+(impReplace?" · remise à l'identique":" · ajout")+(failed?" · "+failed+" refus":""));
  toast(failed?"Import terminé avec des erreurs":"Sauvegarde importée");
  imp=null;impWord="";$("#imp-fname").textContent="";renderImport();
}

/* ---------- sauvegarde téléchargeable ---------- */
async function downloadBackup(){
  if(!perm("admin"))return;
  const now=new Date(),pad=n=>String(n).padStart(2,"0");
  const stamp=now.getFullYear()+"-"+pad(now.getMonth()+1)+"-"+pad(now.getDate())+"_"+pad(now.getHours())+"h"+pad(now.getMinutes());
  const clean=o=>JSON.parse(JSON.stringify(o,(k,v)=>v&&typeof v.toMillis==="function"?new Date(v.toMillis()).toISOString():v));
  const data={site:"LSPD — Centre de commandement",version:1,exportedAt:now.toISOString(),exportedBy:me.name||me.id,
    agents,entries,blames,criteria,ppa:ppas,civils,requests,config:{...cfg,defconState},contracts,feedback,ops,bulletinItems:Object.fromEntries(Object.entries(bulItems).filter(([k,v])=>v.length)),
    accounts:accounts.map(a=>({id:a.id,name:a.name,agentId:a.agentId||null,perms:a.perms||{},disabled:!!a.disabled,coowner:!!a.coowner,owner:!!a.owner,mustChange:!!a.mustChange,createdAt:a.createdAt||null})),
    audit:isOwner?audits:undefined};
  const blob=new Blob([JSON.stringify(clean(data),null,2)],{type:"application/json"});
  const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download="sauvegarde-lspd-"+stamp+".json";
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  toast("Sauvegarde téléchargée");audit("Sauvegarde téléchargée",plural(agents.length,"agent")+" · "+plural(ppas.length,"PPA"));
}

buildExam("ppa");buildExam("rookie");
(function(){
  // onglets du Test PPA : Questionnaire / Cours / Historique
  const root=$("#v-ppa"),head=root.querySelector(".view-head");
  const exam=el("div",{id:"ppa-exam"});[...root.children].filter(c=>c!==head).forEach(c=>exam.append(c));
  const tabs=el("div",{class:"filters",id:"ppa-tabs",role:"group","aria-label":"Partie du Test PPA",style:"margin:0 0 14px"},
    [["exam","Questionnaire"],["cours","Cours"],["hist","Historique"]].map(([t,l])=>el("button",{class:"chip",type:"button","data-t":t,"aria-pressed":String(t==="exam"),onclick:()=>setPpaTab(t)},l)));
  const cours=el("div",{id:"ppa-cours",hidden:true});cours.innerHTML=PPA_COURS;
  const q=el("input",{type:"search",id:"ppa-hq",placeholder:"Rechercher une personne…","aria-label":"Rechercher une personne"});
  q.addEventListener("input",()=>{ppaHistQ=q.value;renderPpaHist()});
  const hist=el("div",{id:"ppa-hist",hidden:true},el("div",{class:"toolbar"},q,el("span",{class:"sup-line",id:"ppa-hist-count"})),el("div",{class:"grid",id:"ppa-hist-list"}));
  const ro=el("div",{class:"notice",id:"ppa-ro",hidden:true},"Le cours PPA est ouvert à tous les agents, tout comme l'historique. Seuls les agents avec le rôle « Test PPA », les administrateurs et le propriétaire peuvent faire passer le test, enregistrer un résultat ou une arme.");
  root.append(tabs,ro,exam,cours,hist);
  // champ Civil / agent
  const nameIn=$("#ppa-f-name"),field=nameIn.closest(".field");
  const type=el("select",{id:"ppa-type","aria-label":"Civil ou agent"},el("option",{value:"civil"},"Civil"),el("option",{value:"agent"},"Agent (forces de l'ordre)"));
  const ag=el("select",{id:"ppa-agent","aria-label":"Agent",hidden:true});
  field.append(el("div",{class:"ppa-who"},type,nameIn,ag));
  type.addEventListener("change",()=>{ppaSavedKey="";renderPpaExtras()});
  ag.addEventListener("change",()=>{ppaSavedKey="";renderPpaExtras()});
  nameIn.addEventListener("input",()=>renderPpaExtras());
  $("#v-ppa .candidate").after(el("div",{class:"ppa-person",id:"ppa-person",hidden:true}));
  // enregistrement du résultat
  $("#v-ppa .note").before(el("section",{class:"sheet create-fiche",style:"margin-top:2rem"},
    el("span",{class:"grow",id:"ppa-save-txt"}),
    el("label",{id:"ppa-serial-wrap",hidden:true,style:"display:flex;gap:6px;align-items:center;font-size:.8rem;color:var(--muted)"},"N° de série de l'arme",
      el("input",{id:"ppa-serial",maxlength:"40",autocomplete:"off",placeholder:"optionnel",style:"width:170px;font-family:var(--f-mono)"}),
      weaponSelect("ppa-model","",()=>{},"Type d'arme")),
    el("label",{id:"ppa-also-wrap",hidden:true,style:"display:flex;gap:6px;align-items:center;font-size:.85rem;color:var(--fg);cursor:pointer"},
      el("input",{type:"checkbox",id:"ppa-also"}),"Compter aussi comme PPA civil"),
    el("button",{class:"primary",type:"button",id:"ppa-save-btn",onclick:savePpa},"Enregistrer le résultat")));
  updatePpaSave();
})();
(function(){
  const lab={style:"display:flex;gap:6px;align-items:center;font-size:.8rem;color:var(--muted)"};
  const sel=el("select",{id:"rk-sup","aria-label":"Officier superviseur du futur Rookie",onchange:()=>{sel.dataset.touched="1"}});
  $("#v-rookie .note").before(el("section",{class:"sheet create-fiche",id:"rk-create",style:"margin-top:2rem"},
    el("span",{class:"grow",id:"rk-create-txt"}),
    el("label",lab,"Superviseur",sel),
    el("button",{class:"primary",type:"button",id:"rk-create-btn",onclick:createRookieFiche},"Créer la fiche agent")));
  $("#rookie-f-name").addEventListener("input",updateRookieCreate);
  updateRookieCreate();
})();
buildExam("ppal");
(function(){
  const root=$("#v-ppal"),head=root.querySelector(".view-head");
  const exam=el("div",{id:"ppal-exam"});[...root.children].filter(c=>c!==head).forEach(c=>exam.append(c));
  const tabs=el("div",{class:"filters",id:"ppal-tabs",role:"group","aria-label":"Partie du PPA armes lourdes",style:"margin:0 0 14px"},
    [["exam","Questionnaire et pratique"],["cours","Cours"],["hist","Historique"]].map(([t,l])=>el("button",{class:"chip",type:"button","data-t":t,"aria-pressed":String(t==="exam"),onclick:()=>setPpalTab(t)},l)));
  const ro=el("div",{class:"notice",id:"ppal-ro",hidden:true},"Le cours et l'historique sont ouverts à tous les agents. Seuls les agents avec le rôle « Test PPA », les administrateurs et le propriétaire font passer l'examen.");
  const cours=el("div",{id:"ppal-cours",hidden:true});cours.innerHTML=PPAL_COURS;
  const hist=el("div",{id:"ppal-hist",hidden:true},el("div",{class:"grid",id:"ppal-hist-list"}));
  root.append(tabs,ro,exam,cours,hist);
  const ag=el("select",{id:"ppal-agent","aria-label":"Lier à un agent (facultatif)"});
  ag.addEventListener("change",()=>{ppalSavedKey="";if(ag.value){const a=agents.find(x=>x.id===ag.value);if(a){$("#ppal-f-name").value=a.name;sessField("ppal","name",a.name)}}renderPpalExtras()});
  $("#ppal-f-name").addEventListener("input",()=>renderPpalExtras());
  $("#v-ppal .candidate").after(el("div",{class:"ppa-person",id:"ppal-person"},el("label",{class:"sup-line",for:"ppal-agent"},"Agent LSPD (facultatif)"),ag,el("p",{class:"sup-line",id:"ppal-pre"})));
  $("#v-ppal .note").before(el("section",{class:"sheet create-fiche",style:"margin-top:2rem"},
    el("span",{class:"grow",id:"ppal-save-txt"}),
    el("button",{class:"primary",type:"button",id:"ppal-save-btn",onclick:savePpal},"Enregistrer le résultat")));
})();
examLayout("ppa",$("#ppa-exam"));examLayout("rookie",$("#v-rookie"));examLayout("ppal",$("#ppal-exam"));

/* ---------- BCSO : accès et bascule entre les deux corps ---------- */
function bcsoAllowed(){return !!me&&(isOwner||(me.corps==="bcso"&&bcsoOn))}
function renderCorpsBtn(){
  const b=$("#corps-btn");if(!b)return;
  b.hidden=!isOwner;
  b.textContent=BCSO?"Retour LSPD":"BCSO";
  b.title=BCSO?"Revenir au site du LSPD":"Ouvrir le site du BCSO (réservé à l'administration)";
}
// sortie automatique du BCSO quand il est désactivé ou que le compte n'est plus administrateur
let bcsoLeaving=false;
function bcsoGuard(){if(BCSO&&!bcsoLeaving&&me&&loaded.acc&&loaded.cfg&&!bcsoAllowed()){bcsoLeaving=true;
  if(isOwner){toast("Retour au LSPD.");setTimeout(()=>setCorps("lspd"),900);return}
  wantLogout=true;signOut(auth);$("#l-err").textContent="Le BCSO est désactivé pour le moment. Réessaie plus tard."}}
// chaque compte n'ouvre que le site de son corps : on bascule vers le bon avant d'afficher quoi que ce soit
function corpsRedirect(){
  if(!authUser||!loaded.acc||bcsoLeaving)return false;
  const raw=accRaw.find(a=>a.uid===authUser.uid);
  if(!raw||accBoth(raw)||authUser.uid===OWNER_UID)return false;
  const want=accCorps(raw);if(want===(BCSO?"bcso":"lspd"))return false;
  bcsoLeaving=true;setCorps(want);return true;
}
async function setBcsoOn(v){
  if(!isOwner)return;
  try{await db.doc("config/bcso").set({on:!!v,at:Date.now(),by:me.name||me.id});toast(v?"BCSO activé : les comptes BCSO peuvent se connecter.":"BCSO désactivé : seuls les propriétaires y ont accès.");audit(v?"BCSO activé":"BCSO désactivé","")}catch(e){fail(e)}
}

/* ---------- État-major : demandes officielles et signalements ---------- */
// visibles seulement par leur auteur et par l'état-major (Lieutenant et au-dessus, administration, propriétaires)
const EM_MIN=7;
const EM_KINDS={demande:"Demande officielle",signalement:"Signalement d'un agent",autre:"Autre sujet"};
const EM_STATUS={open:"Nouvelle",progress:"En traitement",closed:"Clôturée"};
let emItems=[],emUnsub=null,emMode=null,emDraft={kind:"demande",subject:"",text:"",about:""},emOpen=null,emReply={},emFilter="open",emDelArm=null;
const emSeen=(()=>{try{return JSON.parse(localStorage.getItem("lspd-em-seen")||"{}")||{}}catch(e){return{}}})();
function emStaff(){return !!me&&(isOwner||perm("admin")||myGradeIdx()>=EM_MIN)}
function syncEmListener(){
  const want=!me?null:emStaff()?"all":"me:"+me.id;
  if(want===emMode)return;
  emStop();emMode=want;if(!want)return;
  const cb=s=>{emItems=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()};
  emUnsub=want==="all"?db.collection("emreq").onSnapshot(cb,e=>console.error(e)):db.where("emreq","by",me.id).onSnapshot(cb,e=>console.error(e));
}
function emStop(){if(emUnsub){try{emUnsub()}catch(e){}emUnsub=null}emMode=null;emItems=[]}
const emLast=t=>(t.replies||[]).at(-1)||{by:t.by,at:t.createdAt,staff:false};
const emLastAt=t=>emLast(t).at||t.createdAt||0;
// à traiter : pour l'état-major, les demandes dont le dernier mot vient de l'auteur ; pour l'auteur, les réponses non lues
function emTodo(t){
  if(t.status==="closed")return false;
  if(emStaff()&&t.by!==me.id)return !emLast(t).staff;
  return emLast(t).staff&&emLastAt(t)>(emSeen[t.id]||0);
}
function emBadge(){return me?emItems.filter(emTodo).length:0}
function emStaffAgents(){
  const ids=new Set(agents.filter(a=>gIdx(a.grade)>=EM_MIN).map(a=>a.id));
  accounts.filter(a=>!a.disabled&&(a.owner||a.coowner||(a.perms&&a.perms.admin))&&a.agentId).forEach(a=>ids.add(a.agentId));
  if(me&&me.agentId)ids.delete(me.agentId);
  return [...ids];
}
async function emSend(){
  const kind=emDraft.kind,subject=emDraft.subject.trim(),text=emDraft.text.trim();
  if(!subject){toast("Donne un sujet à la conversation.");return}
  if(!text){toast("Écris ton premier message avant de l'envoyer.");return}
  if(kind==="signalement"&&!emDraft.about){toast("Choisis l'agent concerné par le signalement.");return}
  try{
    const ref=await db.collection("emreq").add({kind,subject:subject.slice(0,120),text:text.slice(0,3000),about:kind==="signalement"?emDraft.about:null,
      by:me.id,byName:me.name||me.id,agentId:me.agentId||null,createdAt:Date.now(),updatedAt:Date.now(),status:"open",replies:[]});
    emStaffAgents().forEach(id=>notify(id,"État-major : "+EM_KINDS[kind].toLowerCase()+" de "+(me.name||me.id)+" — « "+subject.slice(0,70)+" »","etatmajor"));
    emDraft={kind:"demande",subject:"",text:"",about:""};emNew=false;if(ref&&ref.id){emSel=ref.id;emScroll=true}
    toast("Envoyé à l'état-major. Tu recevras une notification à chaque réponse.");
    audit("Demande à l'état-major",EM_KINDS[kind]+" : "+subject.slice(0,120));
  }catch(e){fail(e)}
}
async function emSendReply(t){
  const text=(emReply[t.id]||"").trim();if(!text)return;
  if((t.replies||[]).length>=200){toast("Cette conversation a atteint 200 messages : ouvre une nouvelle conversation.");return}
  const staff=emStaff()&&t.by!==me.id;
  const r={by:me.id,byName:me.name||me.id,text:text.slice(0,2000),at:Date.now(),staff};
  const patch={replies:[...(t.replies||[]),r],updatedAt:Date.now()};
  if(staff&&t.status==="open"){patch.status="progress";patch.handledBy=me.name||me.id}
  try{
    emReply[t.id]="";emScroll=true;await db.doc("emreq/"+t.id).update(patch);
    if(staff){if(t.agentId)notify(t.agentId,"État-major : réponse à « "+String(t.subject).slice(0,60)+" »","etatmajor")}
    else{const ids=new Set((t.replies||[]).filter(x=>x.staff).map(x=>(accounts.find(a=>a.id===x.by)||{}).agentId).filter(Boolean));
      (ids.size?[...ids]:emStaffAgents()).forEach(id=>notify(id,"État-major : "+(me.name||me.id)+" a répondu sur « "+String(t.subject).slice(0,60)+" »","etatmajor"))}
  }catch(e){emReply[t.id]=text;renderEm();fail(e)}
}
async function emSetStatus(t,v){
  if(!emStaff()||t.status===v)return;
  try{await db.doc("emreq/"+t.id).update({status:v,updatedAt:Date.now(),handledBy:me.name||me.id});
    if(t.agentId&&t.by!==me.id)notify(t.agentId,"État-major : ta demande « "+String(t.subject).slice(0,60)+" » est "+EM_STATUS[v].toLowerCase()+".","etatmajor");
    toast("Demande "+EM_STATUS[v].toLowerCase()+".");audit("État-major : statut modifié",String(t.subject).slice(0,100)+" → "+EM_STATUS[v])}catch(e){fail(e)}
}
async function emDelete(t){
  if(emDelArm!==t.id){emDelArm=t.id;renderEm();setTimeout(()=>{if(emDelArm===t.id){emDelArm=null;renderEm()}},4000);return}
  emDelArm=null;
  try{await db.doc("emreq/"+t.id).delete();toast("Demande supprimée.");audit("État-major : demande supprimée",String(t.subject).slice(0,120))}catch(e){fail(e)}
}
// état-major : une vraie messagerie (liste des conversations à gauche, discussion à droite)
let emSel=null,emNew=false,emMob=true,emScroll=false;
function renderEm(){
  const root=$("#v-etatmajor");if(!root||!me)return;
  const staff=emStaff();
  const pool=staff?emItems:emItems.filter(t=>t.by===me.id);
  const nOpen=pool.filter(t=>t.status==="open").length,nProg=pool.filter(t=>t.status==="progress").length,nDone=pool.filter(t=>t.status==="closed").length;
  const list=pool.filter(t=>emFilter==="all"||(emFilter==="open")===(t.status!=="closed")).sort((a,b)=>emTodo(b)-emTodo(a)||emLastAt(b)-emLastAt(a));
  if(emSel&&!pool.some(t=>t.id===emSel))emSel=null;
  if(!emSel&&!emNew&&list.length&&innerWidth>800)emSel=list[0].id;
  const wasBottom=(()=>{const t=root.querySelector(".ct-thread");return !t||t.scrollHeight-t.scrollTop-t.clientHeight<60})();
  const hm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")};
  const ico=k=>k==="signalement"?"⚠️":k==="demande"?"📝":"💬";
  keepFocus(()=>{
    root.replaceChildren();
    root.append(el("div",{class:"view-head"},el("div",{},el("p",{class:"eyebrow"},"Communication officielle"),el("h2",{},"Contacter l'état-major"),
      el("p",{class:"lede"},"Discute directement avec l'état-major pour signaler un problème avec un autre agent ou faire une demande officielle. Seuls toi et l'état-major (Lieutenant et au-dessus, administration) voient la conversation ; l'agent signalé n'est jamais prévenu.")),
      el("div",{class:"stats"},el("div",{class:"stat warn"},el("b",{},String(nOpen)),el("span",{},"Nouvelles")),el("div",{class:"stat"},el("b",{},String(nProg)),el("span",{},"En cours")),el("div",{class:"stat good"},el("b",{},String(nDone)),el("span",{},"Clôturées")))));
    // liste des conversations
    const rows=list.map(t=>{const l=emLast(t),txt=(t.replies||[]).length?l.text:t.text,todo=emTodo(t);
      return el("button",{type:"button",class:"ct-row"+(t.id===emSel&&!emNew?" on":"")+(todo?" unread":""),onclick:()=>{emSel=t.id;emNew=false;emMob=false;emScroll=true;renderEm();setTimeout(()=>{const x=$("#em-msg");if(x)x.focus()},0)}},
        el("span",{class:"mono-ini","aria-hidden":"true"},ico(t.kind)),
        el("span",{class:"ct-txt"},el("b",{},t.subject),
          el("small",{},(staff&&t.by!==me.id?(t.byName||t.by)+" · ":"")+(l.by===me.id?"Toi : ":"")+String(txt||"").slice(0,60))),
        el("span",{class:"em-st es-"+t.status},EM_STATUS[t.status]||t.status),todo?el("span",{class:"ct-n"},"•"):null)});
    const side=el("aside",{class:"panel ct-side"},
      el("button",{type:"button",class:"primary",onclick:()=>{emNew=true;emSel=null;emMob=false;renderEm();setTimeout(()=>{const x=$("#em-subj");if(x)x.focus()},0)}},"+ Nouvelle conversation"),
      el("div",{class:"filters",style:"margin:0"},[["open","En cours"],["closed","Clôturées"],["all","Toutes"]].map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(emFilter===k),onclick:()=>{emFilter=k;renderEm()}},l))),
      el("div",{class:"ct-list"},rows.length?rows:el("p",{class:"sup-line"},pool.length?"Rien dans ce filtre.":staff?"Aucune conversation pour l'instant.":"Tu n'as encore écrit à personne. Lance une conversation avec « + Nouvelle conversation ».")));
    const main=el("section",{class:"panel ct-main"});
    const back=el("button",{type:"button",class:"ct-back","aria-label":"Retour à la liste des conversations",onclick:()=>{emMob=true;emNew=false;renderEm()}},"‹");
    const t=emNew?null:pool.find(x=>x.id===emSel);
    if(emNew){
      // nouvelle conversation : sujet, puis premier message
      const kinds=el("div",{class:"filters",role:"group","aria-label":"Type de conversation",style:"margin:0"},Object.entries(EM_KINDS).map(([k,l])=>el("button",{type:"button",class:"chip","aria-pressed":String(emDraft.kind===k),onclick:()=>{emDraft.kind=k;renderEm()}},l)));
      const subj=el("input",{id:"em-subj",maxlength:"120",placeholder:"Sujet (ex. demande de congé, comportement en patrouille…)","aria-label":"Sujet"});subj.value=emDraft.subject;subj.addEventListener("input",()=>{emDraft.subject=subj.value});
      let about=null;
      if(emDraft.kind==="signalement"){about=el("select",{id:"em-about","aria-label":"Agent concerné",onchange:ev=>{emDraft.about=ev.target.value}},el("option",{value:""},"— Agent concerné —"),...agentOpts([...agents].filter(a=>a.id!==me.agentId).sort((a,b)=>String(a.name).localeCompare(b.name)),null));about.value=emDraft.about}
      const ta=el("textarea",{id:"em-msg",maxlength:"3000",placeholder:emDraft.kind==="signalement"?"Ton premier message : date, lieu, ce qui s'est passé… (Entrée pour envoyer)":"Ton premier message… (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)","aria-label":"Premier message"});
      ta.value=emDraft.text;ta.addEventListener("input",()=>{emDraft.text=ta.value});
      ta.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&!ev.shiftKey){ev.preventDefault();emSend()}});
      main.append(el("div",{class:"ct-head"},back,el("span",{class:"mono-ini","aria-hidden":"true"},"✉️"),el("div",{},el("b",{},"Nouvelle conversation avec l'état-major"),el("span",{class:"sup-line"},"Ton nom est joint. Tu reçois une notification à chaque réponse."))),
        el("div",{class:"em-newform"},kinds,about,subj,el("p",{class:"ct-empty",style:"margin:auto"},"Choisis le type et le sujet, puis écris ton premier message en bas.")),
        el("div",{class:"ct-compose"},ta,el("button",{type:"button",class:"primary",onclick:emSend},"Envoyer")));
    }else if(!t){
      main.append(el("div",{class:"state",style:"margin:auto"},pool.length?"Choisis une conversation à gauche.":"Lance une conversation avec « + Nouvelle conversation »."));
    }else{
      const other=t.by===me.id?"État-major":(t.byName||t.by);
      const aboutName=t.about?agentName(t.about)||"agent supprimé":null;
      const head=el("div",{class:"ct-head"},back,el("span",{class:"mono-ini","aria-hidden":"true"},ico(t.kind)),
        el("div",{style:"flex:1"},el("b",{},t.subject),el("span",{class:"sup-line"},(EM_KINDS[t.kind]||t.kind)+" · avec "+other+(aboutName?" · agent concerné : "+aboutName:"")+(t.handledBy&&t.status!=="open"?" · suivi par "+t.handledBy:""))));
      const acts=el("div",{class:"em-hacts"});
      if(staff){const sel=el("select",{"aria-label":"Statut de la conversation",onchange:ev=>emSetStatus(t,ev.target.value)},Object.entries(EM_STATUS).map(([k,l])=>el("option",{value:k},l)));sel.value=t.status;acts.append(sel)}
      else acts.append(el("span",{class:"em-st es-"+t.status},EM_STATUS[t.status]||t.status));
      if(perm("admin")||(t.by===me.id&&!(t.replies||[]).length))acts.append(el("button",{type:"button",class:"x"+(emDelArm===t.id?" confirm":""),onclick:()=>emDelete(t)},emDelArm===t.id?"Confirmer":"Supprimer"));
      head.append(acts);
      const msgs=[{by:t.by,byName:t.byName,text:t.text,at:t.createdAt,staff:false},...(t.replies||[])];
      const thread=el("div",{class:"ct-thread"},msgs.flatMap((m,i)=>{const prev=msgs[i-1],newDay=!prev||new Date(prev.at).toDateString()!==new Date(m.at).toDateString(),mine=m.by===me.id;
        return[newDay?el("div",{class:"ct-day"},relDay(m.at)):null,
          el("div",{class:"ct-msg "+(mine?"me":"them")+(m.staff?" em-staff":"")},
            mine?null:el("span",{class:"ct-meta"},(m.byName||m.by)+(m.staff?" · état-major":"")),
            el("div",{class:"ct-bubble"},m.text),
            el("span",{class:"ct-meta"},hm(m.at)))]}));
      main.append(head,thread);
      const canWrite=t.status!=="closed"||staff;
      if(canWrite){
        const ta=el("textarea",{id:"em-msg",maxlength:"2000",placeholder:"Écris ton message… (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)","aria-label":"Message"});
        ta.value=emReply[t.id]||"";ta.addEventListener("input",()=>{emReply[t.id]=ta.value});
        ta.addEventListener("keydown",ev=>{if(ev.key==="Enter"&&!ev.shiftKey){ev.preventDefault();emSendReply(t)}});
        main.append(el("div",{class:"ct-compose"},ta,el("button",{type:"button",class:"primary",onclick:()=>emSendReply(t)},"Envoyer")));
      }else main.append(el("p",{class:"sup-line",style:"padding:12px 16px;margin:0;border-top:1px solid var(--stroke)"},"Conversation clôturée par l'état-major. Pour un nouveau sujet, lance une nouvelle conversation."));
      setTimeout(()=>{const th=root.querySelector(".ct-thread");if(th&&(emScroll||wasBottom))th.scrollTop=th.scrollHeight;emScroll=false},0);
    }
    root.append(el("div",{class:"ct-layout em-chat "+(emMob?"m-list":"m-conv")},side,main));
  });
  // messages lus : la conversation ouverte compte comme vue
  if(emSel&&view==="etatmajor"){const t=emItems.find(x=>x.id===emSel);if(t&&emLastAt(t)>(emSeen[t.id]||0)){emSeen[t.id]=emLastAt(t);try{localStorage.setItem("lspd-em-seen",JSON.stringify(emSeen))}catch(e){}setTimeout(renderShell,0)}}
}

/* ---------- PPA non réglementaires : marque visible du propriétaire, des copropriétaires et à partir du grade de Commandant ---------- */
let ppaMarks={},flagUnsub=null,flagOn=false;
const canSeeFlags=()=>!!me&&(isOwner||myGradeIdx()>=10);
function syncFlagListener(){
  const want=canSeeFlags();if(want===flagOn)return;
  flagStop();flagOn=want;
  if(want)flagUnsub=db.collection("ppaflags").onSnapshot(s=>{ppaMarks={};s.docs.forEach(d=>ppaMarks[d.id]=d.data());renderShell()},e=>console.error(e));
}
function flagStop(){if(flagUnsub){try{flagUnsub()}catch(e){}flagUnsub=null}flagOn=false;ppaMarks={}}
function ppaFlagBox(a){
  const f=canSeeFlags()&&ppaMarks[a.id];if(!f)return null;
  return el("div",{class:"notice bad ppa-flag"},el("b",{},"⚠ PPA non passé de façon réglementaire"),
    el("span",{}," Formation PPA retirée le "+fmtDateTime(f.at)+(f.by?" par "+f.by:"")+(f.prev?" (elle était « "+(f.prev==="valide"?"validée":"en cours")+" »)":"")+". À faire repasser avant de la réattribuer. Visible seulement par le propriétaire, les copropriétaires et le commandant."),
    el("button",{type:"button",class:"x",onclick:()=>clearPpaFlag(a)},"Retirer la marque"));
}
async function clearPpaFlag(a){
  if(!canSeeFlags())return;
  try{await db.doc("ppaflags/"+a.id).delete();toast("Marque retirée pour "+a.name);audit("Marque PPA retirée",a.name)}catch(e){fail(e)}
}

/* ---------- Administration > Outils et contrôles ---------- */
const AL_KEEP=["alexandre atar","luca wiwou","quentin dubois"];
let toolArm=null,toolBusy=null;
const alFormationId=()=>{const f=FORMATIONS.find(x=>/\barmes? lourdes?\b/.test(normName(x.label)));return f?f.id:null};
const ppaOkSet=()=>new Set(ppas.filter(p=>p.result==="ok").map(p=>ppaAgentOf(p)).filter(Boolean));
function toolArmed(k){if(toolArm===k){toolArm=null;return true}toolArm=k;renderTools();setTimeout(()=>{if(toolArm===k){toolArm=null;renderTools()}},5000);return false}
const localDay=t=>{const d=new Date(t);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
function toolLists(){
  const pid=ppaFormationId(),ok=ppaOkSet(),al=alFormationId();
  const ppaBad=pid?agents.filter(a=>(a.formations||{})[pid]&&!ok.has(a.id)):[];
  const alOut=al?agents.filter(a=>(a.formations||{})[al]&&!AL_KEEP.includes(normName(a.name))):[];
  const noDate=agents.filter(a=>!a.joinedAt).map(a=>{const ac=accounts.filter(x=>x.agentId===a.id&&x.createdAt).sort((x,y)=>x.createdAt-y.createdAt)[0];return ac?{a,day:localDay(ac.createdAt)}:null}).filter(Boolean);
  return {pid,al,ppaBad,alOut,noDate};
}
async function toolPpaFix(){
  const {pid,ppaBad}=toolLists();if(!pid||!ppaBad.length||!canSeeFlags()||toolBusy)return;
  if(!toolArmed("ppa"))return;
  toolBusy="ppa";renderTools();
  let n=0;
  try{for(const a of ppaBad){const prev=((a.formations||{})[pid]||{}).status||null;
      await db.doc("agents/"+a.id).update({formations:{[pid]:deleteField()}});
      await db.doc("ppaflags/"+a.id).set({name:a.name,prev,at:Date.now(),by:me.name||me.id});n++}
    toast("PPA retiré et marqué pour "+plural(n,"agent")+".");audit("PPA non réglementaires retirés",ppaBad.map(a=>a.name).join(", ").slice(0,190));
  }catch(e){fail(e)}finally{toolBusy=null;renderTools()}
}
async function toolAlReset(){
  const {al,alOut}=toolLists();if(!al||!alOut.length||!canFormation()||toolBusy)return;
  if(!toolArmed("al"))return;
  toolBusy="al";renderTools();
  try{for(const a of alOut)await db.doc("agents/"+a.id).update({formations:{[al]:deleteField()}});
    toast("Armes lourdes : "+plural(alOut.length,"agent")+" retiré"+(alOut.length>1?"s":"")+" de la formation.");audit("Armes lourdes réinitialisée",alOut.map(a=>a.name).join(", ").slice(0,190));
  }catch(e){fail(e)}finally{toolBusy=null;renderTools()}
}
async function toolDates(){
  const {noDate}=toolLists();if(!noDate.length||!perm("edit")&&!perm("admin")||toolBusy)return;
  if(!toolArmed("date"))return;
  toolBusy="date";renderTools();
  try{for(const x of noDate)await db.doc("agents/"+x.a.id).update({joinedAt:x.day});
    toast("Date d'entrée enregistrée pour "+plural(noDate.length,"agent")+".");audit("Dates d'entrée remplies",noDate.map(x=>x.a.name+" "+x.day).join(", ").slice(0,190));
  }catch(e){fail(e)}finally{toolBusy=null;renderTools()}
}
// répartition des superviseurs : chacun est suivi par un agent d'un grade plus élevé, en répartissant la charge
let supPlan=null,supKeep=false;
// grade minimum du superviseur : plus haut que l'agent et Officier III au moins (un Officier III suit les Officiers I, II et les Rookies)
const supMin=g=>Math.max(g+1,gIdx("officier3"));
function makeSupPlan(){
  const list=agents.filter(a=>gIdx(a.grade)>=0),load={},plan={};
    const shuffle=l=>{l=[...l];for(let i=l.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[l[i],l[j]]=[l[j],l[i]]}return l};
  const okSup=(a,sid)=>{const s=list.find(x=>x.id===sid);return !!s&&gIdx(s.grade)>=supMin(gIdx(a.grade))};
  if(supKeep)list.forEach(a=>{if(a.supervisor&&okSup(a,a.supervisor)){plan[a.id]=a.supervisor;load[a.supervisor]=(load[a.supervisor]||0)+1}});
  // les grades les plus bas d'abord : ce sont eux qui ont le plus besoin d'être répartis
  for(const a of shuffle(list).sort((x,y)=>gIdx(x.grade)-gIdx(y.grade))){
    if(a.id in plan)continue;
    const g=gIdx(a.grade),lo=supMin(g);
    const above=list.filter(s=>gIdx(s.grade)>=lo);
    if(!above.length){plan[a.id]=null;continue}
    // de préférence le grade autorisé le plus bas ou celui juste au-dessus, sinon le plus proche disponible
    let pool=above.filter(s=>gIdx(s.grade)-lo<=1);
    if(!pool.length){const d=Math.min(...above.map(s=>gIdx(s.grade)-lo));pool=above.filter(s=>gIdx(s.grade)-lo===d)}
    const min=Math.min(...pool.map(s=>load[s.id]||0));
    const pick=shuffle(pool.filter(s=>(load[s.id]||0)===min))[0];
    plan[a.id]=pick.id;load[pick.id]=(load[pick.id]||0)+1;
  }
  return plan;
}
// demandé le 21/12/2026 : nouvelle répartition des superviseurs, faite une fois par le compte propriétaire à sa prochaine visite
let autoSupT=null;
function autoSupOnce(){
  if(BCSO||!me||!me.owner||!loaded.ag||agents.length<5||autoSupT||lsGet("lspd-sup-auto-2"))return;
  autoSupT=setTimeout(async()=>{
    if(lsGet("lspd-sup-auto-2"))return;lsSet("lspd-sup-auto-2","1");
    // déjà fait depuis un autre appareil : chaque agent a un superviseur qui respecte les règles
    const valid=agents.filter(a=>gIdx(a.grade)>=0).every(a=>{const lo=supMin(gIdx(a.grade));
      if(!agents.some(x=>gIdx(x.grade)>=lo))return !a.supervisor;
      const s=agents.find(x=>x.id===a.supervisor);return !!s&&gIdx(s.grade)>=lo});
    if(valid)return;
    supKeep=false;const plan=makeSupPlan();
    const ch=agents.filter(a=>a.id in plan&&(a.supervisor||null)!==plan[a.id]);
    try{for(const a of ch)await db.doc("agents/"+a.id).update({supervisor:plan[a.id]});
      supPlan=plan;toast("Superviseurs répartis : "+plural(ch.length,"agent")+" mis à jour.");audit("Superviseurs répartis",plural(ch.length,"agent"));
    }catch(e){lsSet("lspd-sup-auto-2",null);fail(e)}
  },3000);
}
async function toolSup(){
  if(!(perm("org")||perm("edit"))||toolBusy||!supPlan)return;
  const ch=agents.filter(a=>a.id in supPlan&&(a.supervisor||null)!==supPlan[a.id]);
  if(!ch.length)return;
  if(!toolArmed("sup"))return;
  toolBusy="sup";renderTools();
  try{for(const a of ch)await db.doc("agents/"+a.id).update({supervisor:supPlan[a.id]});
    toast("Superviseur attribué à "+plural(ch.length,"agent")+".");audit("Superviseurs répartis",plural(ch.length,"agent"));
  }catch(e){fail(e)}finally{toolBusy=null;renderTools()}
}
function renderTools(){
  const box=$("#adm-outils");if(!box||box.hidden)return;
  const {pid,al,ppaBad,alOut,noDate}=toolLists();
  const names=l=>el("ul",{class:"tool-names"},l.map(x=>el("li",{},x)));
  const btn=(k,label,fn,dis)=>el("button",{type:"button",class:"primary"+(toolArm===k?" confirm":""),disabled:!!dis||!!toolBusy,onclick:fn},toolBusy===k?"En cours…":toolArm===k?"Confirmer : "+label.toLowerCase():label);
  keepFocus(()=>{
    box.replaceChildren();
    if(isOwner&&!BCSO)box.append(el("section",{class:"panel tool"},el("h3",{},"BCSO"),
      el("p",{class:"sup-line"},"Version du site pour le Blaine County Sheriff's Office : mêmes outils, ses propres agents, formations, salons, dispatch et messages. Les comptes, les civils, les PPA, le DEFCON et les suggestions sont communs. Chaque compte ne voit que son site : choisis le site d'un compte dans « Comptes et accès », ou crée-le depuis l'administration du BCSO. À la connexion, on choisit LSPD ou BCSO ; le BCSO y est grisé tant qu'il est désactivé. Désactivé, seuls les propriétaires y entrent (bouton « BCSO » en haut de l'écran)."),
      el("div",{class:"acc-row"},el("button",{type:"button",class:"freq-sw",role:"switch","aria-checked":String(bcsoOn),"aria-label":"BCSO activé pour les administrateurs",onclick:()=>setBcsoOn(!bcsoOn)},el("span",{class:"knob"}),el("span",{},bcsoOn?"Activé":"Désactivé")),
        el("span",{class:"grow"}),el("button",{type:"button",onclick:()=>setCorps("bcso")},"Ouvrir le BCSO"))));
    if(BCSO)box.append(el("div",{class:"notice"},"Tu es sur le BCSO. Les contrôles ci-dessous portent sur les fiches du BCSO."+(isOwner?" L'interrupteur du BCSO se trouve dans cet onglet côté LSPD.":"")));
    // PPA sans fiche civile LSPD
    const pp=el("section",{class:"panel tool"},el("h3",{},"PPA sans fiche dans l'onglet Civils (LSPD)"),
      el("p",{class:"sup-line"},"Agents qui ont la formation PPA alors qu'aucun PPA réussi n'est enregistré à leur nom côté LSPD. Le bouton leur retire la formation et les marque « PPA non passé de façon réglementaire », une marque que seuls le propriétaire, les copropriétaires et le commandant voient sur leur fiche."));
    if(!pid)pp.append(el("p",{class:"state"},"Aucune formation PPA trouvée."));
    else if(!canSeeFlags())pp.append(el("p",{class:"state"},"Réservé au propriétaire, aux copropriétaires et à partir du grade de Commandant."));
    else{pp.append(ppaBad.length?names(ppaBad.map(a=>a.name+" · "+(((a.formations||{})[pid]||{}).status==="valide"?"validée":"en cours"))):el("p",{class:"state"},"Aucun : chaque agent qui a la formation PPA a bien sa fiche."),
        el("div",{class:"acc-row"},btn("ppa","Retirer le PPA de "+plural(ppaBad.length,"agent"),toolPpaFix,!ppaBad.length)));
      const fl=Object.entries(ppaMarks);
      if(fl.length)pp.append(el("h4",{class:"tool-sub"},"Marqués « non réglementaire » ("+fl.length+")"),
        el("div",{class:"tool-flags"},fl.sort((x,y)=>String(x[1].name).localeCompare(y[1].name)).map(([id,f])=>{const a=agents.find(x=>x.id===id),ok=ppaOkSet().has(id);
          return el("div",{class:"req-row"},el("span",{class:"req-name"},el("b",{},a?a.name:f.name||id),el("small",{},(ok?"PPA réussi depuis · ":"")+"marqué le "+fmtDate(localDay(f.at)))),
            a?el("button",{type:"button",class:"x",onclick:()=>openAgent(a.id,null)},"Fiche"):null,el("button",{type:"button",class:"x",onclick:()=>clearPpaFlag(a||{id,name:f.name})},"Retirer la marque"))})));
    }
    box.append(pp);
    // armes lourdes
    const alp=el("section",{class:"panel tool"},el("h3",{},"Formation Armes lourdes : remise à zéro"),
      el("p",{class:"sup-line"},"Retire de la formation tous les inscrits sauf Alexandre Atar, Luca Wiwou et Quentin Dubois."));
    if(!al)alp.append(el("p",{class:"state"},"Aucune formation « Armes lourdes » trouvée."));
    else alp.append(alOut.length?names(alOut.map(a=>a.name+" · "+(((a.formations||{})[al]||{}).status==="valide"?"validée":"en cours"))):el("p",{class:"state"},"Déjà fait : il ne reste que les trois agents gardés."),
      el("div",{class:"acc-row"},btn("al","Retirer "+plural(alOut.length,"agent"),toolAlReset,!alOut.length||!canFormation())));
    box.append(alp);
    // superviseurs
    if(perm("org")||perm("edit")){
      if(!supPlan)supPlan=makeSupPlan();
      const nm=id=>{const a=agents.find(x=>x.id===id);return a?a.name:"?"},gl=id=>{const a=agents.find(x=>x.id===id);return a?gradeLabel(a.grade):""};
      const ch=agents.filter(a=>a.id in supPlan&&(a.supervisor||null)!==supPlan[a.id]);
      const by={};Object.entries(supPlan).forEach(([id,sid])=>{if(sid)(by[sid]=by[sid]||[]).push(id)});
      const groups=Object.keys(by).sort((x,y)=>gIdx((agents.find(a=>a.id===y)||{}).grade)-gIdx((agents.find(a=>a.id===x)||{}).grade)||nm(x).localeCompare(nm(y)));
      box.append(el("section",{class:"panel tool"},el("h3",{},"Répartition des superviseurs"),
        el("p",{class:"sup-line"},"Chaque agent reçoit un superviseur d'un grade plus élevé, Officier III au minimum : un Officier III peut suivre des Rookies, des Officiers I et II. On prend le grade autorisé le plus proche en répartissant les agents le plus équitablement possible. « Nouveau tirage » propose une autre répartition. Rien n'est enregistré avant de confirmer."),
        el("label",{class:"perm"},el("input",{type:"checkbox",checked:supKeep,onchange:e=>{supKeep=e.target.checked;supPlan=null;renderTools()}}),el("b",{},"Garder les superviseurs déjà en place quand leur grade convient")),
        groups.length?el("ul",{class:"tool-names"},groups.map(sid=>el("li",{},el("b",{},gl(sid)+" "+nm(sid)+" ("+by[sid].length+") : "),by[sid].map(nm).sort((x,y)=>x.localeCompare(y)).join(", ")))):el("p",{class:"state"},"Pas assez d'agents de grades différents."),
        el("div",{class:"acc-row"},el("button",{type:"button",disabled:!!toolBusy,onclick:()=>{supPlan=makeSupPlan();toolArm=null;renderTools()}},"Nouveau tirage"),
          btn("sup",ch.length?"Appliquer à "+plural(ch.length,"agent"):"Déjà en place",toolSup,!ch.length))));
    }
    // dates d'entrée
    box.append(el("section",{class:"panel tool"},el("h3",{},"Dates d'entrée manquantes"),
      el("p",{class:"sup-line"},"Agents sans date d'entrée au LSPD : la date prise est celle de la création de leur compte."),
      noDate.length?names(noDate.map(x=>x.a.name+" → "+fmtDate(x.day))):el("p",{class:"state"},"Tous les agents reliés à un compte ont une date d'entrée."),
      el("div",{class:"acc-row"},btn("date","Enregistrer "+plural(noDate.length,"date"),toolDates,!noDate.length))));
  });
}

/* ---------- Administration > Mises à jour ---------- */
const CHANGELOG=[
  {v:"1.5",date:"2026-12-10",items:[
    "Deux nouveaux grades au-dessus de Commandant : Assistant Chief, puis Chief",
    "Comptes : l'identifiant de connexion se modifie (l'ancien ne permet plus de se connecter)",
    "Formation Marie renommée Mary, avec sa partie écrite « Formation Mary » (questions et réponses, rappels, barème)",
    "Formations : les formateurs (et le Lead / Co-Lead) écrivent le cours de leur formation ; case pour masquer les cours PPA aux agents",
    "État-major : vraie messagerie (conversations et discussion en direct)",
    "Dispatch : que des Adam de 2 à 6 agents en patrouille, une Tango de 7 à 11, deux à partir de 12",
    "Accueil : boutons « En service » et « En patrouille »",
    "Barre d'onglets à fond plein : plus aucun texte ne passe dessous en faisant défiler",
    "Nouveau rôle « Armes des civils » : enregistrer et retirer les armes des civils sans avoir le Test PPA",
    "Dispatch : les patrouilles ne se forment qu'au dispatch automatique (ou par les agents eux-mêmes), agents rangés par grade, Tango et X-Ray désactivables",
    "Opérations › Mes notes : bloc-notes personnel de chaque agent, consultable seulement par l'administration",
    "Nouvel onglet « État-major » : demandes officielles et signalements, visibles seulement par leur auteur et l'état-major, avec réponses et suivi",
    "Version BCSO du site : chaque compte ne voit que son site (LSPD ou BCSO), choix du site à la connexion, BCSO grisé tant qu'il est désactivé",
    "Administration : outils de contrôle (PPA sans fiche civile, formation Armes lourdes, dates d'entrée) et historique des mises à jour",
    "Menus et panneaux opaques (plus de texte mélangé avec l'arrière-plan), messagerie adaptée aux téléphones, images agrandies qui défilent et se zooment"]},
  {v:"1.4",date:"2026-12-09",items:[
    "Permission « Formateur » : inscrire, cocher les modules et valider sans être administrateur",
    "SWAT : fiches d'évaluation (théorique, physique, terrain), questionnaire de 20 questions et manuel de formation",
    "PPA armes lourdes (30 questions, 15 éliminatoires, seuil 27/30) avec son cours, épreuve pratique ajoutée au PPA",
    "Bulletins : sous-parties, listes de personnes par groupe, « vu par » avec matricules, « qui a réagi »",
    "Formations renommables, la GND devient la DOA",
    "Dispatch : agents en service, unités Lincoln / Adam / Tango / X-Ray et spécialisées, répartition automatique, glisser-déposer, notifications",
    "Armes : catégorie DOA avec nom de l'arme ; téléphone et ADN sur les fiches des agents et des civils",
    "Comptes inactifs désactivés après 7 jours et supprimés après 14 jours ; plus de changement de mot de passe obligatoire à la première connexion"]},
  {v:"1.3",date:"2026-12-08",items:[
    "Rôles Lead et Co-lead dans les formations, affichés sur les fiches et dans les salons",
    "Nouvelle navigation par thèmes, barre du bas sur téléphone, installation de l'application et notifications sur téléphone",
    "Vidéos et émojis dans les salons et dans Contact",
    "Supervision sur trois niveaux de l'organigramme, matricules enregistrés par les superviseurs",
    "Bloc-notes des opérations partagé, unité SWAT avec salon et bulletins"]},
  {v:"1.2",date:"2026-12-07",items:[
    "Salons de discussion par formation, avec images, réactions, mentions @ et bulletins #",
    "Gestion partagée des bulletins par formation",
    "Sauvegarde automatique quotidienne sur Discord, choix de l'affichage téléphone ou ordinateur"]},
  {v:"1.1",date:"2026-12-06",items:[
    "Nouveau nom et logo, style du site revu",
    "DEFCON, organigramme modifiable, onglet Équipement, onglet Contrats",
    "Sessions partagées en direct pour le Test PPA et l'Entretien Rookie",
    "Contact : messagerie entre agents ; onglet Suggestions et bugs",
    "Civils : PPA civils et LSPD, armes et numéros de série déclarés par chaque agent",
    "Sauvegarde et import, date d'entrée, demandes de formation, page Mon profil"]},
  {v:"1.0",date:"2026-12-05",items:[
    "Ouverture du site : registre des agents par grade, fiches, remarques et blâmes",
    "Formations Mary, Henri et Bravo, superviseurs et montée en grade",
    "Comptes et permissions, notifications",
    "Test PPA avec historique et cours, onglet Civils"]},
];
function renderChangelog(){
  const box=$("#adm-maj");if(!box)return;
  box.replaceChildren(el("div",{class:"chlog"},CHANGELOG.map((c,i)=>el("section",{class:"panel chlog-v"+(i===0?" cur":"")},
    el("div",{class:"chlog-h"},el("b",{class:"chlog-num"},"Version "+c.v),el("span",{class:"sup-line"},fmtDate(c.date)),i===0?el("span",{class:"flag gold"},"Actuelle"):null),
    el("ul",{},c.items.map(t=>el("li",{},t)))))));
}

/* ---------- administration ---------- */
PERMS.forEach(p=>$("#na-perms").append(el("label",{class:"perm"},el("input",{type:"checkbox",id:"na-p-"+p.id,value:p.id}),el("div",{},el("b",{},p.label),el("small",{},p.desc)))));
function agentOptions(sel,current){
  const sorted=[...agents].sort((a,b)=>String(a.name).localeCompare(b.name));
  sel.replaceChildren(el("option",{value:""},"— Aucune fiche —"),...agentOpts(sorted,null));
  sel.value=current&&agents.some(a=>a.id===current)?current:"";
}
let admTab="comptes",admF="marie";
$("#save-btn").addEventListener("click",downloadBackup);
$("#corps-btn").addEventListener("click",()=>setCorps(BCSO?"lspd":"bcso"));
// page de connexion : choix du site, BCSO grisé quand il est désactivé
(function corpsPick(){
  const opts=document.querySelectorAll(".corps-opt");if(!opts.length)return;
  opts.forEach(o=>{o.setAttribute("aria-pressed",String((o.dataset.c==="bcso")===BCSO));
    o.addEventListener("click",()=>{if(o.disabled||(o.dataset.c==="bcso")===BCSO)return;setCorps(o.dataset.c)})});
  const b=document.querySelector('.corps-opt[data-c="bcso"]'),st=$("#corps-bcso-st");
  const off=()=>{if(BCSO)return;b.disabled=true;b.classList.add("off");b.title="Le BCSO est désactivé pour le moment";if(st)st.textContent="Inactif pour le moment"};
  if(!configured||initError){off();return}
  db.doc("config/bcso").get().then(d=>{if(!(d&&d.on===true))off()}).catch(()=>off());
})();
$("#imp-btn").addEventListener("click",()=>{if(isOwner&&!impBusy)$("#imp-file").click()});
$("#imp-file").addEventListener("change",ev=>{const f=ev.target.files&&ev.target.files[0];ev.target.value="";if(f)readBackupFile(f)});
document.querySelectorAll("#adm-tabs .chip").forEach(c=>c.addEventListener("click",()=>{admTab=c.dataset.t;renderAdmin();animateView($("#adm-"+admTab))}));
function renderFAdmin(){
  const box=$("#f-admin");if(!box)return;
  if(!FORMATIONS.some(f=>f.id===admF))admF=FORMATIONS[0].id;
  const fd=FORMATIONS.find(f=>f.id===admF);
  keepFocus(()=>{
    box.replaceChildren();
    const ni=el("input",{id:"f-new-name",placeholder:"Nom de la nouvelle formation",maxlength:"40","aria-label":"Nom de la nouvelle formation"});ni.value=fNewName;
    ni.addEventListener("input",()=>{fNewName=ni.value});
    ni.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();addFormation()}});
    box.append(el("div",{class:"panel newagent f-manage"},el("h3",{},"Nouvelle formation"),ni,el("button",{type:"button",class:"primary",onclick:addFormation},"Créer la formation")));
    box.append(el("div",{class:"filters",role:"group","aria-label":"Formation à modifier",style:"margin:0 0 12px"},
      FORMATIONS.map(x=>el("button",{class:"chip",type:"button","aria-pressed":String(x.id===admF),onclick:()=>{admF=x.id;renderFAdmin()}},x.label+" · "+plural(critOf(fKey(x.id)).length,"module")))));
    const mn=el("select",{id:"f-min","aria-label":"Grade minimum pour demander la formation "+fd.label,onchange:ev=>setFMin(fd.id,ev.target.value)},
      GRADES.map(g=>el("option",{value:g.id},g.id==="rookie"?"Tous les grades (dès Rookie)":"À partir de "+g.label)),el("option",{value:FREQ_CLOSED},"Personne (demandes fermées)"));
    mn.value=fClosed(fd.id)?FREQ_CLOSED:fMin(fd.id);
    box.append(el("div",{class:"panel f-min"},el("h3",{},"Qui peut demander la formation "+fd.label+" ?"),
      el("div",{class:"acc-row"},mn,el("span",{class:"sup-line"},"Les agents de ce grade et au-dessus voient un bouton « Demander » sur leur fiche.")),
      el("p",{class:"sup-line",style:"margin-top:8px"},FORMATIONS.map(x=>x.label+" : "+fMinLabel(x.id).replace("À partir de ","dès ")).join(" · "))));
    const sw=(on,label,fn,lock)=>el("button",{type:"button",class:"freq-sw",role:"switch","aria-checked":String(on),"aria-label":label,disabled:!!lock,title:lock?"Toujours activé pour la DOA et le SWAT":"",onclick:fn},el("span",{class:"knob"}),el("span",{},on?"Activé":"Désactivé"));
    box.append(el("div",{class:"panel f-min fc-admin"},el("h3",{},"Salons et bulletins des formations"),
      el("p",{class:"sup-line",style:"margin:-4px 0 10px"},"Visibles dans l'onglet Formations par les agents inscrits (et par les administrateurs). Salon : discussion avec texte, images, réactions et mentions @. Bulletins : informations à garder, que les formateurs publient et que l'on cite dans le salon avec #. « Inscrits : tout gérer » : chaque inscrit peut aussi écrire, modifier et supprimer les bulletins et supprimer les messages du salon. Désactiver cache l'élément sans effacer son contenu."),
      el("div",{class:"fc-adm-list"},FORMATIONS.map(x=>{const on=fcEnabled(x.id),bon=bulEnabled(x.id);
        return el("div",{class:"req-row fc-adm-row"},el("span",{class:"req-name"},el("b",{},x.label),el("small",{},plural(agents.filter(a=>(a.formations||{})[x.id]).length,"inscrit"))),
          el("span",{class:"fc-adm-sw"},el("small",{},"Salon"),sw(on,"Salon de la formation "+x.label,()=>setFcEnabled(x.id,!on))),
          el("span",{class:"fc-adm-sw"},el("small",{},"Bulletins"),sw((cfg.bulletins||[]).includes(x.id),"Bulletins de la formation "+x.label,()=>setBulEnabled(x.id,!(cfg.bulletins||[]).includes(x.id)))),
          el("span",{class:"fc-adm-sw",title:"Tous les inscrits peuvent écrire, modifier et supprimer les bulletins, et supprimer les messages du salon"},el("small",{},"Inscrits : tout gérer"),sw((cfg.fcollab||[]).includes(x.id),"Gestion partagée de la formation "+x.label,()=>setFcCollab(x.id,!(cfg.fcollab||[]).includes(x.id)))))}))));
    if(!FORMATIONS.some(f=>/\bswat\b/.test(normName(f.label))))box.append(el("div",{class:"acc-row"},el("span",{class:"sup-line"},"L'unité SWAT n'existe pas encore : un clic la crée avec son salon, ses bulletins et la gestion partagée (comme la GND)."),el("span",{class:"grow"}),el("button",{type:"button",class:"primary",onclick:createSwat},"Créer l'unité SWAT")));
    {const rn=el("input",{id:"f-rename",maxlength:"40","aria-label":"Nouveau nom de la formation "+fd.label,placeholder:"Nouveau nom"});rn.value=fd.label;
      rn.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();renameFormation(fd.id,rn.value)}});
      box.append(el("div",{class:"panel f-min"},el("h3",{},"Renommer la formation "+fd.label),
        el("div",{class:"acc-row"},rn,el("button",{type:"button",class:"primary small",onclick:()=>renameFormation(fd.id,rn.value)},"Renommer")),
        el("p",{class:"sup-line",style:"margin-top:8px"},"Les inscriptions, modules, salon et bulletins sont gardés."+(isGnd(fd.id)?" Garde « DOA » ou « SWAT » dans le nom pour conserver la gestion partagée automatique.":""))))}
    box.append(critPanel({key:fKey(fd.id),title:"Modules de la formation "+fd.label,label:fd.label,unit:"module",empty:"Aucun module défini pour cette formation.",ph:"Ajouter un module…"},true));
    if(isCustomF(fd.id))box.append(el("div",{class:"acc-row"},el("span",{class:"sup-line"},"Formation créée par l'administration · "+plural(agents.filter(a=>(a.formations||{})[fd.id]).length,"inscrit")),el("span",{class:"grow"}),
      el("button",{type:"button",class:"x"+(fDelArmed===fd.id?" confirm":""),onclick:()=>delFormation(fd.id)},fDelArmed===fd.id?"Confirmer : supprimer « "+fd.label+" » et ses inscriptions":"Supprimer la formation "+fd.label)));
    else box.append(el("p",{class:"sup-line"},BASE_FORMATIONS.map(b=>fLabel(b.id)).join(", ")+" sont les formations de base : elles se renomment et leurs modules se modifient, mais elles ne peuvent pas être supprimées."));
  });
}
function renderAdmin(){
  if(!perm("admin"))return;
  document.querySelectorAll("#adm-tabs .chip").forEach(c=>c.setAttribute("aria-pressed",String(c.dataset.t===admTab)));
  $("#adm-comptes").hidden=admTab!=="comptes";$("#adm-contenu").hidden=admTab!=="contenu";$("#adm-save").hidden=admTab!=="save";
  $("#adm-outils").hidden=admTab!=="outils";$("#adm-maj").hidden=admTab!=="maj";
  if(admTab==="outils"){renderTools();return}
  if(admTab==="maj"){renderChangelog();return}
  if(admTab==="save"){$("#save-info").textContent=plural(agents.length,"agent")+" · "+plural(entries.length,"remarque")+" · "+plural(ppas.length,"PPA")+" · "+plural(accounts.length,"compte");renderImport();return}
  if(admTab==="contenu"){renderFAdmin();renderQAdmin("ppa");renderQAdmin("rookie");renderDefAdmin();return}
  PERMS.filter(p=>p.ownerOnly).forEach(p=>{const cb=$("#na-p-"+p.id);if(cb){cb.disabled=!isOwner;if(!isOwner)cb.checked=false;cb.closest(".perm").hidden=!isOwner}});
  $("#import-box").hidden=!(me.owner&&!agents.length);
  renderBulk();renderAudit();
  const naSel=$("#na-agent");const cur=naSel.value;agentOptions(naSel,cur);
  if(naSel.options[0])naSel.options[0].textContent="— Créer une nouvelle fiche —";
  keepFocus(()=>{
    const list=$("#acc-list");list.replaceChildren();
    const q=accQuery.trim().toLowerCase();
    const accs=[...accounts].filter(a=>!q||a.id.includes(q)||String(a.name||"").toLowerCase().includes(q)).sort((a,b)=>(b.uid===OWNER_UID)-(a.uid===OWNER_UID)||isOwnerAcc(b)-isOwnerAcc(a)||String(a.name||a.id).localeCompare(b.name||b.id));
    if(!accounts.length)list.append(el("div",{class:"panel state"},"Aucun compte pour l'instant. Crée le premier avec le formulaire."));
    else if(!accs.length)list.append(el("div",{class:"panel state"},"Aucun compte ne correspond à cette recherche."));
    // regroupés par grade (fiche agent reliée), du plus haut au plus bas
    const groups=[];
    const own=accs.filter(isOwnerAcc);
    if(own.length)groups.push({label:own.length>1?"Propriétaires":"Propriétaire",chev:0,list:own});
    const rest=accs.filter(a=>!isOwnerAcc(a));
    const gOf=a=>{const ag=agents.find(x=>x.id===a.agentId);return ag?ag.grade:null};
    [...GRADES].reverse().forEach(g=>{const l=rest.filter(a=>gOf(a)===g.id);if(l.length)groups.push({label:g.label,chev:g.chev,list:l})});
    const none=rest.filter(a=>!GRADES.some(g=>g.id===gOf(a)));
    if(none.length)groups.push({label:"Sans fiche agent",chev:0,list:none});
    groups.forEach(gr=>{
      list.append(el("div",{class:"grade-head acc-grade"},el("h2",{},chev(gr.chev),gr.label),el("span",{class:"count"},plural(gr.list.length,"compte"))));
      gr.list.forEach(a=>list.append(accCard(a)));
    });
  });
}
// changer l'identifiant de connexion : le nouveau mène au même compte Firebase, l'ancien ne permet plus de se connecter
async function renameIdent(a,raw){
  const v=normId(raw),old=identOf(a);
  if(v===old)return;
  if(!validId(v)){toast("L'identifiant doit faire 2 à 32 caractères : lettres, chiffres, point, tiret ou tiret bas.");return}
  if(accounts.some(x=>x.id!==a.id&&(x.id===v||identOf(x)===v))){toast("Cet identifiant est déjà utilisé.");return}
  try{
    const cur=await db.doc("logins/"+v).get();
    if(cur&&cur.email&&cur.email!==LOGIN_GONE&&v!==a.id){toast("Cet identifiant est déjà utilisé.");return}
    let email=emailOf(a.id);
    try{const m=await db.doc("logins/"+old).get();if(m&&m.email&&m.email!==LOGIN_GONE)email=m.email}catch(e){}
    await db.doc("logins/"+v).set({email});
    await db.doc("accounts/"+a.id).update({ident:v});
    await db.doc("logins/"+old).set({email:LOGIN_GONE});
    audit("Identifiant modifié","@"+old+" → @"+v);
    toast("Identifiant changé : "+(a.name||old)+" se connecte maintenant avec « "+v+" ».");
  }catch(e){fail(e)}
}
function accCard(a){
  const u=accUI[a.id]||(accUI[a.id]={confirmDel:false});
  const self=me&&a.id===me.id;
  const mainAcc=a.uid===OWNER_UID,ownerAcc=isOwnerAcc(a);
  const ag=agents.find(x=>x.id===a.agentId);
  const c=el("article",{class:"acc"+(a.disabled&&!ownerAcc?" off":"")});
  c.append(el("div",{class:"acc-top"},
    el("div",{class:"mono-ini","aria-hidden":"true"},initials(a.name||a.id)),
    el("div",{class:"agent-id"},el("h3",{},a.name||a.id),el("span",{class:"idtag"},"@"+identOf(a)+(ag?" · "+ag.name:""))),
    el("div",{class:"pills"},
      ownerAcc?el("span",{class:"flag gold"},mainAcc?"Propriétaire":"Copropriétaire"):a.perms&&a.perms.admin?el("span",{class:"flag gold"},"Admin"):null,
      self?el("span",{class:"flag"},"Toi"):null,
      a.mustChange?el("span",{class:"flag"},"Mot de passe provisoire"):null,
      a.disabled?el("span",{class:"flag bad"},a.disabledReason==="inactif"?"Désactivé (inactif)":"Désactivé"):null),
    el("small",{class:"sup-line acc-seen"},accSeenText(a))));
  const selfLock=self&&!isOwner;
  const privAcc=!!(a.perms&&(a.perms.admin||a.perms.pwview||a.perms.blame));
  const sel=el("select",{id:"acc-ag-"+a.id,"aria-label":"Fiche agent de "+(a.name||a.id),disabled:selfLock,title:selfLock?"Seul un propriétaire peut modifier ton propre compte":false,onchange:ev=>saveAcc(a.id,{agentId:ev.target.value||null},"Fiche reliée")});
  agentOptions(sel,a.agentId);
  c.append(el("div",{class:"acc-row"},el("span",{class:"lbl"},"Fiche agent"),sel));
  if(isOwner&&!ownerAcc){const cs=el("select",{id:"acc-corps-"+a.id,"aria-label":"Site de "+(a.name||a.id),onchange:ev=>saveAcc(a.id,{corps:ev.target.value},(a.name||a.id)+" passe sur le "+ev.target.value.toUpperCase())},
      el("option",{value:"lspd"},"LSPD"),el("option",{value:"bcso"},"BCSO"));cs.value=accCorps(a);
    c.append(el("div",{class:"acc-row"},el("span",{class:"lbl"},"Site"),cs,el("span",{class:"sup-line"},"Le compte ne voit que ce site.")))}
  if((self&&isOwner)||(!self&&!mainAcc&&(!a.coowner||isMainOwner))){
    const idf=el("input",{id:"acc-ident-"+a.id,class:"grow",maxlength:"32",autocomplete:"off",spellcheck:"false","aria-label":"Identifiant de connexion",value:identOf(a)});
    c.append(el("div",{class:"acc-row"},el("span",{class:"lbl"},"Identifiant (@)"),idf,
      el("button",{type:"button",onclick:()=>renameIdent(a,idf.value)},"Changer l'identifiant")));
    const nm=el("input",{id:"acc-nm-"+a.id,class:"grow",maxlength:"60","aria-label":"Nom affiché",value:a.name||""});
    c.append(el("div",{class:"acc-row"},el("span",{class:"lbl"},"Nom affiché"),nm,
      el("button",{type:"button",onclick:()=>{const v=nm.value.trim();if(v)saveAcc(a.id,{name:v},"Nom mis à jour")}},"Changer le nom")));
  }
  const tg=el("div",{class:"toggles",role:"group","aria-label":"Permissions"});
  PERMS.forEach(p=>{
    const ownerOnlyLock=p.ownerOnly&&!isOwner;
    const on=ownerAcc||!!(a.perms&&a.perms[p.id]);const lock=ownerAcc||(self&&p.id==="admin")||ownerOnlyLock||selfLock;
    const cb=el("input",{type:"checkbox",id:"acc-p-"+a.id+"-"+p.id,disabled:lock,title:lock?"Tu ne peux pas retirer ton propre accès administrateur":false});cb.checked=on;
    if(ownerOnlyLock)cb.title="Seul le propriétaire peut donner ou retirer ce rôle";
    if(selfLock)cb.title="Seul un propriétaire peut modifier tes propres accès";
    if(ownerAcc)cb.title="Le propriétaire a toujours tous les accès";
    cb.addEventListener("change",()=>saveAcc(a.id,{perms:{...(a.perms||{}),[p.id]:cb.checked}},p.label+(cb.checked?" accordé":" retiré")));
    tg.append(el("label",{class:"toggle"+(on?" on":"")+(lock?" dis":""),for:cb.id,title:p.desc},cb,p.label));
  });
  if(isMainOwner&&!mainAcc){
    const co=el("input",{type:"checkbox",id:"acc-co-"+a.id});co.checked=!!a.coowner;
    co.addEventListener("change",()=>saveAcc(a.id,{coowner:co.checked},co.checked?(a.name||a.id)+" est maintenant copropriétaire":(a.name||a.id)+" n'est plus copropriétaire"));
    tg.append(el("label",{class:"toggle owner-toggle"+(a.coowner?" on":""),for:co.id,title:"Donne les mêmes droits que le propriétaire. Seul toi peux le donner ou le retirer."},co,"Copropriétaire"));
  }
  c.append(tg);
  if(canSeePw()){
    const known=pwv[a.id]&&pwv[a.id].pw;const shown=!!pwShow[a.id];
    const box=el("div",{class:"pwbox"},el("span",{class:"lbl"},"Mot de passe"));
    if(mainAcc)box.append(el("small",{},self?"Ton mot de passe est géré par Firebase : il n'est enregistré nulle part en clair. Tu peux le changer dans « Mon profil ».":"Le mot de passe du propriétaire n'est jamais visible."));
    else if(known){
      box.append(...[el("code",{},shown?known:"••••••••"),
        el("button",{type:"button",onclick:()=>{pwShow[a.id]=!shown;renderAdmin()}},shown?"Masquer":"Afficher"),
        a.mustChange?null:el("small",{},"L'agent l'a changé depuis : celui-ci ne marche plus.")].filter(Boolean));
    }else if(pwErr)box.append(el("small",{},isOwner?"Firebase refuse la lecture des mots de passe. Republie les dernières règles (firebase/firestore.rules).":"Firebase refuse encore l'accès aux mots de passe : le propriétaire doit publier les dernières règles (firebase/firestore.rules) dans Firebase."));
    else box.append(el("small",{},"Pas enregistré : ce compte a été créé sans mot de passe provisoire visible. Pour le voir ici, recrée le compte avec un mot de passe provisoire."));
    c.append(box);
  }
  const manageable=!self&&!mainAcc&&(!a.coowner||isMainOwner);
  if(manageable&&privAcc&&!isOwner)c.append(el("p",{class:"sup-line"},"Compte à responsabilités : seul un propriétaire peut réinitialiser son mot de passe."));
  if(manageable&&(!privAcc||isOwner)){
    const rp=el("input",{id:"acc-rp-"+a.id,class:"grow",type:"text",maxlength:"64",autocomplete:"off",placeholder:"Nouveau mot de passe provisoire (6 caractères min.)","aria-label":"Nouveau mot de passe provisoire pour "+(a.name||a.id)});
    rp.value=u.pw||"";rp.addEventListener("input",()=>{u.pw=rp.value});
    c.append(el("div",{class:"acc-row reset-row"},el("span",{class:"lbl"},"Réinitialiser"),rp,
      el("button",{type:"button",class:u.confirmReset?"primary":"",disabled:!!u.resetting,onclick:()=>resetPw(a)},u.resetting?"Réinitialisation…":u.confirmReset?"Confirmer la réinitialisation":"Réinitialiser le mot de passe")));
  }
  if(manageable)c.append(el("div",{class:"acc-row"},
    el("button",{type:"button",onclick:()=>saveAcc(a.id,a.disabled?{disabled:false,disabledReason:deleteField(),reactivatedAt:Date.now()}:{disabled:true},a.disabled?"Compte réactivé":"Compte désactivé")},a.disabled?"Réactiver":"Désactiver"),
    el("button",{type:"button",class:"x"+(u.confirmDel?" confirm":""),onclick:()=>delAcc(a)},u.confirmDel?"Confirmer la suppression":"Supprimer")));
  return c;
}
/* ---------- comptes inactifs : désactivés après 7 jours, supprimés après 14 jours ----------
   Chaque agent connecté note sa dernière activité (lastSeen). Le contrôle est fait par le navigateur
   d'un administrateur (au plus une fois par heure). Propriétaire et copropriétaires ne sont jamais concernés.
   Les comptes jamais vus sont comptés à partir de la mise en place de ce contrôle. */
const INACT_START=Date.UTC(2026,11,9,18,0),DAY=86400000,INACT_OFF=7*DAY,INACT_DEL=14*DAY;
const accLast=a=>Math.max(a.lastSeen||0,a.createdAt||0,a.reactivatedAt||0,a.resetAt||0,INACT_START);
function accSeenText(a){
  if(a.uid===OWNER_UID||a.coowner)return a.lastSeen?"Dernière activité : "+relTime(a.lastSeen):"";
  const left=accLast(a)+(a.disabled&&a.disabledReason==="inactif"?INACT_DEL:INACT_OFF)-Date.now();
  return (a.lastSeen?"Dernière activité : "+relTime(a.lastSeen):"Jamais connecté depuis la mise en place du suivi")+
    (a.disabled&&a.disabledReason!=="inactif"?"":" · "+(a.disabled?"suppression":"désactivation")+" automatique dans "+Math.max(0,Math.ceil(left/DAY))+" j sans connexion");
}
let lastSeenSent=0;
function touchLastSeen(){
  if(!me||!me.id||me.owner||Date.now()-lastSeenSent<6*3600000)return;
  lastSeenSent=Date.now();
  db.doc("accounts/"+me.id).update({lastSeen:Date.now()}).catch(e=>{console.error(e);lastSeenSent=0});
}
let inactBusy=false;
async function inactiveSweep(){
  if(inactBusy||!perm("admin")||!loaded.acc||!accounts.length)return;
  const lastRun=+lsGet("lspd-inact-run")||0;if(Date.now()-lastRun<3600000)return;
  inactBusy=true;lsSet("lspd-inact-run",String(Date.now()));
  try{
    const now=Date.now();
    for(const a of accounts){
      if(a.uid===OWNER_UID||a.owner||a.coowner||(me&&a.id===me.id))continue;
      const idle=now-accLast(a);
      if(idle>INACT_DEL){
        await db.doc("accounts/"+a.id).delete();
        if(a.uid){try{await db.doc("users/"+a.uid).delete()}catch(e){}queueAuthDelete(a.uid,a.id,"inactif depuis 14 jours")}
        try{await db.doc("pwview/"+a.id).delete()}catch(e){}
        try{await db.doc("logins/"+a.id).delete()}catch(e){}
        if(a.ident&&a.ident!==a.id)try{await db.doc("logins/"+a.ident).delete()}catch(e){}
        audit("Compte supprimé (inactif 14 jours)","@"+a.id+" ("+(a.name||a.id)+")");
      }else if(idle>INACT_OFF&&!a.disabled){
        await db.doc("accounts/"+a.id).update({disabled:true,disabledReason:"inactif"});
        audit("Compte désactivé (inactif 7 jours)","@"+a.id+" ("+(a.name||a.id)+")");
      }
    }
  }catch(e){console.error(e)}
  inactBusy=false;
}
async function saveAcc(id,patch,msg){if(!perm("admin"))return;
  if(BCSO&&"agentId" in patch){const v=patch.agentId;patch={...patch};delete patch.agentId;
    try{if(v)await db.doc("bcso_links/"+id).set({agentId:v});else await db.doc("bcso_links/"+id).delete()}catch(e){fail(e);return}
    if(!Object.keys(patch).length){if(msg)toast(msg);audit(msg||"Compte modifié","@"+id+" (BCSO)");return}}
  try{await db.doc("accounts/"+id).update(patch);if(msg)toast(msg);audit(msg||"Compte modifié","@"+id)}catch(e){fail(e)}}
/* ---------- création des comptes pour les agents déjà enregistrés ---------- */
// identifiant = prénom + nom collés, sans accents ni espaces (ex. « Juan Scott » -> juanscott)
const loginFromName=n=>String(n||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,32);
function genPw(){const al="abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";const r=crypto.getRandomValues(new Uint8Array(8));return [...r].map(x=>al[x%al.length]).join("")}
const agentsWithoutAccount=()=>agents.filter(a=>!accounts.some(c=>c.agentId===a.id)).sort((x,y)=>String(x.name).localeCompare(y.name));
let bulkBusy=false,bulkArmed=false,bulkResult=[],bulkDelArmed=false;
function renderBulk(){
  const box=$("#bulk-box");const todo=agentsWithoutAccount();
  // section retirée à la demande du propriétaire (22/12/2026) : les comptes se créent un par un
  box.hidden=true;
  if(box.hidden)return;
  $("#bulk-txt").textContent=todo.length?plural(todo.length,"agent")+" du registre "+(todo.length>1?"n'ont":"n'a")+" pas encore de compte : "+todo.map(a=>a.name).join(", ")+". Le bouton crée pour chacun un identifiant « prénomnom » et un mot de passe provisoire, relié à sa fiche, sans permission particulière (tu pourras en ajouter ensuite).":"Tous les agents du registre ont un compte.";
  const b=$("#bulk-btn");b.hidden=!todo.length;b.disabled=bulkBusy;
  b.textContent=bulkBusy?"Création en cours…":bulkArmed?"Confirmer : créer "+plural(todo.length,"compte"):"Créer "+plural(todo.length,"compte");
  const d=$("#bulk-del");d.hidden=!todo.length||!perm("edit");d.disabled=bulkBusy;
  d.textContent=bulkBusy?"Patiente…":bulkDelArmed?"Confirmer : supprimer "+plural(todo.length,"agent")+" du registre":"Supprimer ces "+plural(todo.length,"agent");
  $("#bulk-out").hidden=!bulkResult.length;
  const rows=$("#bulk-rows");rows.replaceChildren(...bulkResult.map(r=>el("tr",{class:r.err?"err":""},el("td",{},r.name),el("td",{},r.err?"—":r.login),el("td",{},r.err?r.err:el("code",{},r.pw)))));
}
async function bulkCreate(){
  if(!perm("admin")||bulkBusy)return;
  if(!bulkArmed){bulkArmed=true;renderBulk();setTimeout(()=>{bulkArmed=false;renderBulk()},6000);return}
  bulkArmed=false;bulkBusy=true;bulkResult=[];renderBulk();
  const todo=agentsWithoutAccount();const taken=new Set(accounts.flatMap(a=>[a.id,identOf(a)]));
  for(let i=0;i<todo.length;i++){
    const a=todo[i];$("#bulk-prog").textContent=(i+1)+" / "+todo.length+" : "+a.name;
    let base=loginFromName(a.name)||"agent",login=base,k=2;
    while(taken.has(login)||!validId(login)){login=(base+k).slice(0,32);k++}
    const pw=genPw();
    try{
      let uid;
      try{const cred=await createUserWithEmailAndPassword(auth2,emailOf(login),pw);uid=cred.user.uid;await signOut(auth2)}
      catch(e){if(e&&e.code==="auth/email-already-in-use"){login=(base+"-"+Date.now().toString(36).slice(-3)).slice(0,32);const cred=await createUserWithEmailAndPassword(auth2,emailOf(login),pw);uid=cred.user.uid;await signOut(auth2)}else throw e}
      const perms={};PERMS.forEach(p=>perms[p.id]=false);
      await db.doc("accounts/"+login).set({name:a.name,uid,agentId:a.id,perms,mustChange:true,createdAt:Date.now()});
      await db.doc("users/"+uid).set({login});
      try{await db.doc("logins/"+login).set({email:emailOf(login)})}catch(e){}
      audit("Compte créé (création groupée)","@"+login);
      try{await db.doc("pwview/"+login).set({pw,at:Date.now()})}catch(e){}
      taken.add(login);bulkResult.push({name:a.name,login,pw});
    }catch(e){console.error(e);bulkResult.push({name:a.name,err:e&&e.code==="auth/too-many-requests"?"Trop de créations d'un coup : réessaie dans quelques minutes":"Échec ("+((e&&e.code)||"erreur")+")"})}
    renderBulk();
  }
  bulkBusy=false;$("#bulk-prog").textContent="";renderBulk();
  toast(bulkResult.filter(r=>!r.err).length+" compte(s) créé(s)");
}
$("#bulk-btn").addEventListener("click",bulkCreate);
// supprimer du registre les agents qui n'ont pas de compte (avec leurs remarques et blâmes)
async function bulkDelete(){
  if(!perm("edit")||bulkBusy)return;
  if(!bulkDelArmed){bulkDelArmed=true;renderBulk();setTimeout(()=>{bulkDelArmed=false;renderBulk()},6000);return}
  bulkDelArmed=false;bulkBusy=true;renderBulk();
  const todo=agentsWithoutAccount();let ok=0;
  for(let i=0;i<todo.length;i++){
    const a=todo[i];$("#bulk-prog").textContent=(i+1)+" / "+todo.length+" : "+a.name;
    try{
      for(const e of entries.filter(x=>x.agentId===a.id))await db.doc("entries/"+e.id).delete();
      if(perm("admin"))for(const b of blames.filter(x=>x.agentId===a.id))await db.doc("blames/"+b.id).delete();
      await db.doc("agents/"+a.id).delete();audit("Agent retiré du registre",a.name);ok++;
    }catch(e){console.error(e);fail(e);break}
  }
  bulkBusy=false;$("#bulk-prog").textContent="";renderBulk();
  toast(plural(ok,"agent")+" retiré"+(ok>1?"s":"")+" du registre.");
}
$("#bulk-del").addEventListener("click",bulkDelete);
$("#bulk-copy").addEventListener("click",async()=>{
  const txt=bulkResult.filter(r=>!r.err).map(r=>r.name+" : identifiant "+r.login+" / mot de passe "+r.pw).join("\n");
  try{await navigator.clipboard.writeText(txt);toast("Liste copiée")}catch(e){toast("Copie impossible : sélectionne le tableau à la main.")}
});

// Réinitialisation : crée un nouveau compte Firebase pour le même identifiant avec un mot de passe
// provisoire, puis débranche l'ancien (l'agent est déconnecté et doit utiliser le nouveau).
async function resetPw(a){
  if(!perm("admin")||a.uid===OWNER_UID||(a.coowner&&!isMainOwner)||(me&&a.id===me.id))return;
  const u=accUI[a.id]||(accUI[a.id]={});const p=(u.pw||"").trim();
  if(p.length<6){toast("Écris un mot de passe provisoire d'au moins 6 caractères.");return}
  if(!u.confirmReset){u.confirmReset=true;renderAdmin();clearTimeout(u.hr);u.hr=setTimeout(()=>{u.confirmReset=false;renderAdmin()},6000);return}
  u.confirmReset=false;u.resetting=true;renderAdmin();
  try{
    const email=a.id+".r"+Date.now().toString(36)+"@"+EMAIL_DOMAIN;
    const cred=await createUserWithEmailAndPassword(auth2,email,p);const uid=cred.user.uid;await signOut(auth2);
    await db.doc("accounts/"+a.id).update({uid,mustChange:true,resetAt:Date.now(),resetBy:me.name||me.id});
    await db.doc("users/"+uid).set({login:a.id});
    await db.doc("logins/"+identOf(a)).set({email});
    audit("Mot de passe réinitialisé","@"+identOf(a));
    if(a.uid&&a.uid!==uid){try{await db.doc("users/"+a.uid).delete()}catch(e){console.error(e)}queueAuthDelete(a.uid,a.id,"ancien mot de passe (réinitialisé)")}
    try{await db.doc("pwview/"+a.id).set({pw:p,at:Date.now()})}catch(e){}
    u.pw="";toast("Mot de passe de @"+identOf(a)+" réinitialisé. Transmets-lui le nouveau mot de passe provisoire.");
  }catch(e){
    if(e&&e.code==="auth/weak-password")toast("Mot de passe trop faible : 6 caractères minimum.");else fail(e);
  }finally{u.resetting=false;renderAdmin()}
}
// Firebase Authentication ne peut être nettoyé que côté serveur : on dépose une demande,
// traitée toutes les 10 minutes par GitHub Actions (scripts/automatique/auth-cleanup.mjs)
function queueAuthDelete(uid,login,reason){
  if(!uid||uid===OWNER_UID)return;
  db.doc("authDeletions/"+uid).set({uid,login,reason,by:me.name||me.id,at:Date.now()}).catch(e=>console.error(e));
}
async function delAcc(a){
  if(!perm("admin")||(me&&a.id===me.id)||a.uid===OWNER_UID||(a.coowner&&!isMainOwner))return;
  const u=accUI[a.id];
  if(!u.confirmDel){u.confirmDel=true;renderAdmin();setTimeout(()=>{u.confirmDel=false;renderAdmin()},4000);return}
  try{
    await db.doc("accounts/"+a.id).delete();
    if(a.uid){try{await db.doc("users/"+a.uid).delete()}catch(e){}queueAuthDelete(a.uid,a.id,"compte supprimé")}
    try{await db.doc("pwview/"+a.id).delete()}catch(e){}
    try{await db.doc("logins/"+a.id).delete()}catch(e){}
    if(a.ident&&a.ident!==a.id)try{await db.doc("logins/"+a.ident).delete()}catch(e){}
    delete accUI[a.id];toast("Compte @"+identOf(a)+" supprimé.");audit("Compte supprimé","@"+a.id+" ("+(a.name||a.id)+")");
  }catch(e){fail(e)}
}
$("#new-acc").addEventListener("submit",async ev=>{
  ev.preventDefault();if(!perm("admin"))return;
  const err=$("#na-err");err.className="form-err";err.textContent="";
  const id=normId($("#na-id").value),name=$("#na-dn").value.trim(),pw=$("#na-pw").value;
  if(!validId(id)){err.textContent="L'identifiant doit faire 2 à 32 caractères : lettres, chiffres, point, tiret ou tiret bas.";return}
  if(accounts.some(a=>a.id===id||identOf(a)===id)){err.textContent="Cet identifiant est déjà utilisé.";return}
  try{const m=await db.doc("logins/"+id).get();if(m&&m.email&&m.email!==LOGIN_GONE){err.textContent="Cet identifiant est déjà utilisé.";return}}catch(e){}
  if(pw.length<6){err.textContent="Le mot de passe doit faire au moins 6 caractères.";return}
  const perms={};PERMS.forEach(p=>perms[p.id]=$("#na-p-"+p.id).checked);
  $("#na-btn").disabled=true;
  try{
    let uid;
    try{const cred=await createUserWithEmailAndPassword(auth2,emailOf(id),pw);uid=cred.user.uid;await signOut(auth2)}
    catch(e){
      err.textContent=e&&e.code==="auth/email-already-in-use"?"Cet identifiant existe encore dans Firebase (compte supprimé il y a peu). Il est libéré automatiquement dans les 10 minutes : réessaie ensuite.":e&&e.code==="auth/weak-password"?"Mot de passe trop faible : 6 caractères minimum.":"Création impossible ("+((e&&e.code)||"erreur")+").";
      return;
    }
    const grade=$("#na-grade2").value||"rookie";
    let agentId=$("#na-agent").value||null;
    if(!agentId){const ref=await db.collection("agents").add({name:name||id,grade,order:99});agentId=ref&&ref.id?ref.id:null}
    else{const ag=agents.find(x=>x.id===agentId);if(ag&&ag.grade!==grade)await db.doc("agents/"+agentId).update({grade})}
    await db.doc("accounts/"+id).set({name:name||id,uid,agentId:BCSO?null:agentId,perms,mustChange:true,createdAt:Date.now(),...(BCSO?{corps:"bcso"}:{})});
    if(BCSO&&agentId)await db.doc("bcso_links/"+id).set({agentId});
    await db.doc("users/"+uid).set({login:id});
    try{await db.doc("logins/"+id).set({email:emailOf(id)})}catch(e){}
    audit("Compte créé","@"+id+(Object.keys(perms).filter(k=>perms[k]).length?" · accès : "+PERMS.filter(p=>perms[p.id]).map(p=>p.label).join(", "):""));
    try{await db.doc("pwview/"+id).set({pw,at:Date.now()})}catch(e){}
    ["#na-id","#na-dn","#na-pw"].forEach(s=>$(s).value="");PERMS.forEach(p=>$("#na-p-"+p.id).checked=false);$("#na-agent").value="";$("#na-grade2").value="rookie";
    err.className="form-err form-ok";err.textContent="Compte @"+id+" créé. Transmets-lui son identifiant et son mot de passe provisoire.";
  }catch(e){fail(e)}
  finally{$("#na-btn").disabled=false}
});
$("#na-agent").addEventListener("change",ev=>{const a=agents.find(x=>x.id===ev.target.value);if(a&&a.grade)$("#na-grade2").value=a.grade});
$("#acc-q").addEventListener("input",ev=>{accQuery=ev.target.value;renderAdmin()});

/* ---------- import de l'ancienne version ---------- */
const OLD={
  agents:{
    "24uq92y7g35ddq768eb1":{acquired:{o2d:false},grade:"officier2",name:"Juan Scott",order:99},
    "aiden-wiwou":{grade:"officier3",name:"Aiden Wiwou",order:1},
    "bobby-teller":{grade:"rookie",name:"Bobby Teller",order:1},
    "deon-simmons":{grade:"rookie",name:"Deon Simmons",order:3},
    "entoni-duval":{grade:"officier2",name:"Entoni Duval",order:1},
    "koby-winter":{grade:"officier1",name:"Koby Winter",order:1},
    "liam-carter":{grade:"officier3",name:"Liam Carter",order:2},
    "maak-haaris":{grade:"officier1",name:"Maak Haaris",order:2},
    "shaw-delson":{grade:"rookie",name:"Shaw Delson",order:2},
    "sven-valcerano":{grade:"officier3",name:"Sven Valcerano",order:3},
  },
  criteria:{
    rookie:{items:[{id:"r1",text:"Connaître les codes radio (10-codes) et la procédure de communication"},{id:"r2",text:"Maîtriser la procédure d'interpellation et les droits Miranda"},{id:"r3",text:"Savoir rédiger un rapport d'intervention complet"},{id:"r4",text:"Connaître les bases du code pénal (infractions courantes et amendes)"},{id:"r5",text:"Réussir l'évaluation de conduite (patrouille et poursuite)"},{id:"r6",text:"Avoir effectué ses patrouilles encadrées par un supérieur"}]},
    officier1:{items:[{id:"o1a",text:"Patrouiller en autonomie sans erreur de procédure"},{id:"o1b",text:"Gérer seul un contrôle routier et une fouille"},{id:"o1c",text:"Utiliser la force de manière proportionnée"},{id:"o1d",text:"Mener une poursuite en tant qu'unité principale"},{id:"o1e",text:"Gérer une mise en cellule et le dossier judiciaire"}]},
    officier2:{items:[{id:"o2a",text:"Sécuriser une scène de crime et mettre en place un périmètre"},{id:"o2b",text:"Coordonner plusieurs unités à la radio"},{id:"o2c",text:"Intervenir sur un braquage (négociation et prise d'otage)"},{id:"o2d",text:"Encadrer un Rookie pendant une patrouille"},{id:"o2e",text:"Aucun défaut majeur sur la dernière période"}]},
    officier3:{items:[{id:"o3a",text:"Diriger une opération de bout en bout"},{id:"o3b",text:"Former et évaluer les agents de grade inférieur"},{id:"o3c",text:"Maîtrise complète du code pénal et des procédures"},{id:"o3d",text:"Comportement exemplaire, aucun défaut récent"},{id:"o3e",text:"Recommandation d'un gradé (Sergent ou plus)"}]},
  }
};
$("#import-btn").addEventListener("click",async()=>{
  if(!isOwner)return;
  const b=$("#import-btn");b.disabled=true;
  try{
    for(const[id,d]of Object.entries(OLD.agents))await db.doc("agents/"+id).set(d);
    for(const[id,d]of Object.entries(OLD.criteria))await db.doc("criteria/"+id).set(d);
    toast("Ancien registre importé");audit("Ancien registre importé","");
  }catch(e){fail(e)}finally{b.disabled=false}
});

function fail(e){
  console.error(e);
  if(e&&e.code==="permission-denied")toast(perm("admin")?"Firebase a refusé l'enregistrement. Vérifie que les dernières règles (firebase/firestore.rules) sont bien publiées dans Firebase.":"Tu n'as pas le droit d'enregistrer cette modification.");
  else if(e&&e.code==="resource-exhausted")toast("Le quota gratuit de Firebase est atteint pour aujourd'hui.");
  else toast("L'enregistrement a échoué. Réessaie dans un instant.");
}

/* ---------- journal de sécurité ---------- */
let audits=[],auditUnsub=null,auditOn=false,auditQ="",pendingLoginAudit=false;
function audit(action,target){
  if(!authUser||!me)return;
  db.collection("audit").add({action:String(action).slice(0,200),target:String(target||"").slice(0,200),by:me.id,byName:me.name||me.id,uid:authUser.uid,at:serverTimestamp()}).catch(e=>console.error(e));
}
function syncAuditListener(){
  const want=!!me&&isOwner;
  if(want===auditOn)return;
  auditOn=want;if(auditUnsub){try{auditUnsub()}catch(e){}auditUnsub=null}audits=[];
  // le journal grandit sans fin : on ne charge que les 300 derniers événements
  if(want)auditUnsub=db.latest("audit","at",300).onSnapshot(s=>{audits=s.docs.map(d=>({id:d.id,...d.data()}));if(view==="admin")renderAudit()},e=>console.error(e));
}
const tsMs=t=>!t?0:typeof t.toMillis==="function"?t.toMillis():t instanceof Date?t.getTime():+t||0;
function fmtDateTime(ms){if(!ms)return"";const d=new Date(ms);return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0")+"/"+d.getFullYear()+" "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")}
function renderAudit(){
  const box=$("#audit-box");box.hidden=!isOwner;if(!isOwner)return;
  const q=normName(auditQ);
  const list=audits.slice().sort((a,b)=>tsMs(b.at)-tsMs(a.at)).filter(a=>!q||normName((a.byName||"")+" "+(a.by||"")+" "+a.action+" "+(a.target||"")).includes(q));
  $("#audit-count").textContent=plural(audits.length,"événement");
  const root=$("#audit-list");root.replaceChildren();
  if(!list.length){root.append(el("p",{class:"empty-entries",style:"padding:0"},audits.length?"Rien ne correspond à cette recherche.":"Aucun événement pour l'instant."));return}
  root.append(el("table",{class:"bulk-table audit-table"},el("thead",{},el("tr",{},el("th",{},"Date"),el("th",{},"Qui"),el("th",{},"Action"),el("th",{},"Concerne"))),
    el("tbody",{},list.slice(0,200).map(a=>el("tr",{},el("td",{class:"nowrap"},fmtDateTime(tsMs(a.at))),el("td",{},a.byName||a.by||"?",a.by?el("span",{class:"sup-line"}," @"+a.by):null),el("td",{},a.action),el("td",{},a.target||""))))));
}
$("#audit-q").addEventListener("input",ev=>{auditQ=ev.target.value;renderAudit()});

/* ---------- mots de passe provisoires (propriétaire + rôle « Voir les mots de passe ») ---------- */
let pwUnsub=null,pwOn=false,pwErr=false;
function syncPwListener(){
  const want=!!me&&canSeePw();
  if(want===pwOn)return;
  pwOn=want;if(pwUnsub){try{pwUnsub()}catch(e){}pwUnsub=null}pwv={};
  pwErr=false;
  if(want)pwUnsub=db.collection("pwview").onSnapshot(s=>{pwErr=false;pwv={};s.docs.forEach(d=>pwv[d.id]=d.data());renderShell()},e=>{console.error(e);pwErr=true;renderShell()});
}

/* ---------- notifications ---------- */
let notifs=[],notifAgent=null,notifUnsub=null,notifSeen=new Set(),notifFirst=true;
// petit son (généré, aucun fichier) quand une notification arrive ; réglable dans Mon profil
let sndCtx=null;
const sndOn=()=>{try{return localStorage.getItem("lspd-notif-sound")!=="off"}catch(e){return true}};
function sndUnlock(){try{if(!sndCtx){const A=window.AudioContext||window.webkitAudioContext;if(A)sndCtx=new A()}if(sndCtx&&sndCtx.state==="suspended")sndCtx.resume()}catch(e){}}
addEventListener("pointerdown",sndUnlock,{passive:true});addEventListener("keydown",sndUnlock);
function notifSound(force){
  if(!force&&!sndOn())return;
  try{sndUnlock();const c=sndCtx;if(!c)return;const t=c.currentTime;
    [[880,0],[1318.5,.13]].forEach(([f,d])=>{const o=c.createOscillator(),g=c.createGain();o.type="sine";o.frequency.value=f;
      g.gain.setValueAtTime(0,t+d);g.gain.linearRampToValueAtTime(.16,t+d+.02);g.gain.exponentialRampToValueAtTime(.001,t+d+.45);
      o.connect(g).connect(c.destination);o.start(t+d);o.stop(t+d+.5)});
  }catch(e){}
}
// envoie une notification à la personne reliée à une fiche agent (jamais à soi-même)
function notify(agentId,text,link){
  if(!agentId||!me||agentId===me.agentId||!agents.some(a=>a.id===agentId))return;
  db.collection("notifications").add({agentId,text,link:link||null,createdAt:Date.now(),by:me.name||me.id,read:false}).catch(e=>console.error(e));
}
function syncNotifListener(){
  const want=me&&me.agentId?me.agentId:null;
  if(want===notifAgent)return;
  if(notifUnsub){try{notifUnsub()}catch(e){}notifUnsub=null}
  notifAgent=want;notifs=[];notifSeen=new Set();notifFirst=true;
  if(want)notifUnsub=db.where("notifications","agentId",want).onSnapshot(s=>{
    notifs=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    // alerte du navigateur pour les nouvelles notifications reçues pendant la session
    let fresh=0;
    notifs.forEach(n=>{
      if(!notifSeen.has(n.id)){notifSeen.add(n.id);
        if(!notifFirst&&!n.read){fresh++;toast(n.text);phoneAlert(n.text,n.link==="formations"?"#formations":n.link==="messages"?"#contact":n.link==="dispatch"?"#dispatch":n.link==="etatmajor"?"#etatmajor":"#accueil","n-"+n.id)}}
    });
    // son : à chaque nouvelle notification, et une fois à la connexion s'il y en a de non lues
    if(fresh||(notifFirst&&notifs.some(n=>!n.read)))notifSound();
    notifFirst=false;renderNotifs();
  },e=>console.error(e));
  renderNotifs();
}
function relTime(t){
  const d=Math.round((Date.now()-(t||0))/60000);
  if(d<1)return "à l'instant";if(d<60)return "il y a "+d+" min";
  const h=Math.round(d/60);if(h<24)return "il y a "+h+" h";
  const j=new Date(t);return "le "+String(j.getDate()).padStart(2,"0")+"/"+String(j.getMonth()+1).padStart(2,"0")+"/"+j.getFullYear();
}
function renderNotifs(){
  const unread=notifs.filter(n=>!n.read).length;
  const c=$("#notif-count");c.hidden=!unread;$("#notif-btn").classList.toggle("has-unread",!!unread);c.textContent=unread>99?"99+":String(unread);
  $("#notif-btn").setAttribute("aria-label",unread?"Notifications ("+unread+" non lues)":"Notifications");
  if($("#notif-panel").hidden)return;
  const list=$("#notif-list");list.replaceChildren();
  if(!me||!me.agentId)list.append(el("div",{class:"notif-empty"},"Relie ton compte à une fiche agent pour recevoir des notifications."));
  else if(!notifs.length)list.append(el("div",{class:"notif-empty"},"Aucune notification pour l'instant."));
  else notifs.slice(0,40).forEach(n=>list.append(el("div",{class:"notif-row"},
    el("button",{type:"button",class:"notif-item"+(n.read?"":" unread"),onclick:()=>openNotif(n)},
      el("span",{class:"dot","aria-hidden":"true"}),el("span",{},el("span",{class:"nt"},n.text),el("span",{class:"nm"},relTime(n.createdAt)+(n.by?" · "+n.by:"")))),
    el("button",{type:"button",class:"x notif-del","aria-label":"Retirer cette notification",title:"Retirer",onclick:ev=>{ev.stopPropagation();delNotifs([n.id])}},"✕"))));
  $("#notif-readall").hidden=!unread;
  const cl=$("#notif-clear");cl.hidden=!notifs.length;cl.textContent=notifClearArmed?"Confirmer : tout effacer":"Tout effacer";cl.classList.toggle("confirm",notifClearArmed);
  const foot=$("#notif-foot");foot.replaceChildren();
  if(notifs.length)foot.append(el("button",{type:"button",class:"danger",onclick:ev=>{ev.stopPropagation();$("#notif-clear").click()}},notifClearArmed?"Confirmer : retirer toutes les notifications":"Retirer les notifications"));
  if("Notification" in window&&Notification.permission==="default")
    foot.append(el("button",{type:"button",onclick:async()=>{try{await Notification.requestPermission()}catch(e){}renderNotifs()}},"Recevoir aussi les alertes du navigateur"));
}
async function markRead(ids){for(const id of ids){try{await db.doc("notifications/"+id).update({read:true})}catch(e){console.error(e)}}}
function openNotif(n){
  if(!n.read)markRead([n.id]);
  toggleNotifPanel(false);
  if(n.link&&agents.some(a=>a.id===n.link))openAgent(n.link,null);
  else if(n.link==="formations")location.hash="formations";
  else if(n.link==="dispatch")location.hash="dispatch";
  else if(n.link==="etatmajor")location.hash="etatmajor";
  else if(n.link==="messages"){const m=[...msgsIn].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).find(x=>!x.read)||msgsIn[0];if(m){ctSel=m.from;ctMobList=false}ctScrollBottom=true;location.hash="contact"}
}
function toggleNotifPanel(open){
  const p=$("#notif-panel");open=open==null?p.hidden:open;
  p.hidden=!open;$("#notif-btn").setAttribute("aria-expanded",String(open));
  if(open){renderNotifs();placeNotifPanel()}
}
// sur petit écran, le panneau est posé sur toute la largeur de l'écran, juste sous la cloche
function placeNotifPanel(){
  const p=$("#notif-panel");if(p.hidden)return;
  if(innerWidth<=760){const b=$("#notif-btn").getBoundingClientRect();p.style.top=Math.round(b.bottom+8)+"px";p.style.maxHeight=Math.max(220,innerHeight-b.bottom-24)+"px"}
  else{p.style.top="";p.style.maxHeight=""}
}
addEventListener("resize",placeNotifPanel);addEventListener("scroll",()=>{if(innerWidth<=760)placeNotifPanel()},{passive:true});
$("#notif-btn").addEventListener("click",ev=>{ev.stopPropagation();toggleNotifPanel()});
$("#notif-readall").addEventListener("click",()=>markRead(notifs.filter(n=>!n.read).map(n=>n.id)));
let notifClearArmed=false;
async function delNotifs(ids){
  const set=new Set(ids);notifs=notifs.filter(n=>!set.has(n.id));renderNotifs(); // retrait immédiat à l'écran
  for(const id of ids){try{await db.doc("notifications/"+id).delete()}catch(e){console.error(e);fail(e)}}
}
$("#notif-clear").addEventListener("click",ev=>{
  ev.stopPropagation();
  if(!notifClearArmed){notifClearArmed=true;renderNotifs();setTimeout(()=>{notifClearArmed=false;renderNotifs()},4000);return}
  notifClearArmed=false;delNotifs(notifs.map(n=>n.id));toast("Notifications effacées");
});
document.addEventListener("click",ev=>{const p=$("#notif-panel");if(!p.hidden&&!ev.target.closest(".notif-wrap"))toggleNotifPanel(false)});
document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&!$("#notif-panel").hidden)toggleNotifPanel(false)});


/* ---------- effets : vague au clic, barre de lecture ---------- */
document.addEventListener("pointerdown",e=>{
  const b=e.target.closest("button:not(.notif-btn),.tab,.chip");if(!b||b.disabled||reduceMotion())return;
  const r=b.getBoundingClientRect(),z=Math.max(r.width,r.height)*2,d=document.createElement("span");
  d.className="ripple";d.setAttribute("aria-hidden","true");d.style.cssText="width:"+z+"px;height:"+z+"px;left:"+(e.clientX-r.left-z/2)+"px;top:"+(e.clientY-r.top-z/2)+"px";
  b.append(d);setTimeout(()=>d.remove(),650);
},{passive:true});
{let q=false;const bar=$("#scroll-prog");
 const upd=()=>{q=false;const h=document.documentElement.scrollHeight-innerHeight;bar.style.width=(h>0?Math.min(100,scrollY/h*100):0)+"%"};
 addEventListener("scroll",()=>{if(!q){q=true;requestAnimationFrame(upd)}},{passive:true});addEventListener("resize",upd)}
/* ---------- démarrage ---------- */
function stopListeners(){fcStop();if(opsAdmUnsub){try{opsAdmUnsub()}catch(e){}opsAdmUnsub=null}opsAdm=[];opsAdmOn=false;emStop();flagStop();accRaw=[];bcsoLinks={};cfgB={};duty=[];dutyPrevUnit=undefined;ppalSub=false;ppals=[];fViewPicked=false;if(ctrUnsub){try{ctrUnsub()}catch(e){}ctrUnsub=null}ctrMode=null;contracts=[];ctrEdit=null;msgUnsubs.forEach(u=>{try{u()}catch(e){}});msgUnsubs=[];msgsIn=[];msgsOut=[];msgAgent=null;ctSel=null;ctDraft={};unsubs.forEach(u=>{try{u()}catch(e){}});unsubs=[];["#board","#fiche-box","#acc-list","#my-perms"].forEach(x=>{const n=$(x);if(n)n.replaceChildren()});agents=[];entries=[];criteria={};requests=[];feedback=[];sess.ppa=[];sess.rookie=[];sess.ppal=[];curSess.ppa=null;curSess.rookie=null;curSess.ppal=null;sessSub.ppa=sessSub.rookie=sessSub.ppal=false;accounts=[];pwv={};blames=[];ppas=[];ppaSavedKey="";civils={};civType="all";civQ="";loaded.acc=false;loaded.ag=loaded.ppa=loaded.cfg=false;detail=null;cfg={formations:[],"exam-ppa":[],"exam-rookie":[],defcon:[],"formation-req":[],equipment:[],fchat:[],bulletins:[],fcollab:[]};defconCur=null;defconState={current:null,until:null};FORMATIONS=[...BASE_FORMATIONS];refreshExams();if(auditUnsub){try{auditUnsub()}catch(e){}auditUnsub=null}auditOn=false;audits=[];if(pwUnsub){try{pwUnsub()}catch(e){}pwUnsub=null}pwOn=false;if(notifUnsub){try{notifUnsub()}catch(e){}notifUnsub=null}notifAgent=null;notifs=[];const np=$("#notif-panel");if(np){np.hidden=true;renderNotifs()}const m=$("#detail");if(m){m.hidden=true;$("#detail-body").replaceChildren();document.body.classList.remove("modal-open")}}
let ownerSetup=false;
async function ensureOwnerAccount(){
  if(ownerSetup||accounts.some(a=>a.uid===OWNER_UID))return;
  ownerSetup=true;
  let login=normId(String(authUser.email||"proprio").split("@")[0]).replace(/[^a-z0-9._-]/g,"")||"proprio";
  if(accounts.some(a=>a.id===login))login=login+"-proprio";
  const perms={};PERMS.forEach(p=>perms[p.id]=true);
  try{
    await db.doc("accounts/"+login).set({name:"Propriétaire",uid:OWNER_UID,agentId:null,perms,mustChange:false,owner:true,createdAt:Date.now()});
    await db.doc("users/"+OWNER_UID).set({login});
  }catch(e){ownerSetup=false;console.error(e)}
}
function startListeners(){
  if(BCSO)unsubs.push(db.collection("bcso_links").onSnapshot(s=>{bcsoLinks={};s.docs.forEach(d=>bcsoLinks[d.id]=(d.data()||{}).agentId||null);mapAcc();renderShell()},e=>console.error(e)));
  if(BCSO)unsubs.push(db.collection("bcso_config").onSnapshot(s=>{cfgB={};s.docs.forEach(d=>{const x=d.data()||{};if(Array.isArray(x.items))cfgB[d.id]=x.items});applyCfgB();FORMATIONS=buildFormations();refreshExams();renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("accounts").onSnapshot(s=>{
    accRaw=s.docs.map(d=>({id:d.id,...d.data()}));mapAcc();
    if(!s.metadata.fromCache)loaded.acc=true;
    if(loaded.acc&&isMainOwner)ensureOwnerAccount();
    renderShell();
  },e=>{console.error(e);
    if(e&&e.code==="permission-denied"&&authUser&&authUser.uid!==OWNER_UID){$("#l-err").textContent="Accès refusé : ce compte est désactivé ou n'est relié à aucun identifiant. Contacte un administrateur.";signOut(auth)}
    else $("#l-err").textContent="Impossible de charger les comptes. Vérifie les règles Firestore.";}));
  unsubs.push(db.collection("agents").onSnapshot(s=>{agents=s.docs.map(d=>({id:d.id,...d.data()}));if(!s.metadata.fromCache)loaded.ag=true;renderShell()},()=>toast("Impossible de charger les agents.")));
  unsubs.push(db.collection("criteria").onSnapshot(s=>{criteria={};s.docs.forEach(d=>criteria[d.id]=d.data());renderShell()},()=>{}));
  unsubs.push(db.collection("civils").onSnapshot(s=>{civils={};s.docs.forEach(d=>civils[d.id]=d.data());renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("ppa").onSnapshot(s=>{ppas=s.docs.map(d=>({id:d.id,...d.data()}));if(!s.metadata.fromCache)loaded.ppa=true;renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("blames").onSnapshot(s=>{blames=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()},()=>{}));
  unsubs.push(db.collection("config").onSnapshot(s=>{if(!s.metadata.fromCache)loaded.cfg=true;
    cfg={formations:[],"exam-ppa":[],"exam-rookie":[],defcon:[],"formation-req":[],equipment:[],fchat:[],bulletins:[],fcollab:[]};defconCur=null;defconState={current:null,until:null};
    flash=null;bcsoOn=false;
    s.docs.forEach(d=>{const x=d.data()||{};if(d.id==="bcso")bcsoOn=x.on===true;if(Array.isArray(x.items))cfg[d.id]=x.items;if(d.id==="flash"&&x.active===true&&typeof x.text==="string"&&x.text.trim())flash=x;if(d.id==="defcon")defconState={current:[1,2,3,4,5].includes(x.current)?x.current:null,until:typeof x.until==="number"?x.until:null}});
    applyCfgB();
    FORMATIONS=buildFormations();
    refreshExams();renderShell();
  },e=>console.error(e)));
  unsubs.push(db.collection("fcours").onSnapshot(s=>{fcours={};s.docs.forEach(d=>fcours[d.id]=d.data());renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("duty").onSnapshot(s=>{duty=s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.on);dutyWatch();renderShell()},e=>console.error(e)));
  unsubs.push(db.latest("ops","createdAt",300).onSnapshot(s=>{ops=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("feedback").onSnapshot(s=>{feedback=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("requests").onSnapshot(s=>{requests=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()},e=>console.error(e)));
  unsubs.push(db.collection("entries").onSnapshot(s=>{entries=s.docs.map(d=>({id:d.id,...d.data()}));renderShell()},()=>toast("Impossible de charger les notes.")));

}
/* ---------- déconnexion après 10 minutes d'inactivité ---------- */
const IDLE_MS=10*60*1000;
const idleStore={get(){try{return +localStorage.getItem("lspd-last-activity")||0}catch(e){return 0}},set(v){try{localStorage.setItem("lspd-last-activity",String(v))}catch(e){}}};
let lastAct=Date.now(),lastSaved=0;
function markActive(){lastAct=Date.now();if(lastAct-lastSaved>15000){lastSaved=lastAct;idleStore.set(lastAct)}}
["mousemove","mousedown","keydown","scroll","touchstart","wheel"].forEach(ev=>window.addEventListener(ev,markActive,{passive:true}));
// propriétaire et copropriétaires : jamais déconnectés pour inactivité
// (le statut de copropriétaire est retenu sur l'appareil pour le contrôle fait au démarrage, avant le chargement des comptes)
const NOIDLE_KEY="lspd-noidle";
function noIdle(u){
  u=u||authUser;if(!u)return false;
  if(u.uid===OWNER_UID)return true;
  if(isOwner&&authUser&&u.uid===authUser.uid){try{localStorage.setItem(NOIDLE_KEY,u.uid)}catch(e){}return true}
  if(loaded.acc&&authUser&&u.uid===authUser.uid){try{if(localStorage.getItem(NOIDLE_KEY)===u.uid)localStorage.removeItem(NOIDLE_KEY)}catch(e){}return false}
  try{return localStorage.getItem(NOIDLE_KEY)===u.uid}catch(e){return false}
}
let wantLogout=false;
function idleLogout(){
  if(!authUser||noIdle())return;
  wantLogout=true;signOut(auth);history.replaceState(null,"",location.pathname+location.search);
  $("#l-err").textContent="Tu as été déconnecté après 10 minutes d'inactivité. Reconnecte-toi.";
}
setInterval(()=>{if(authUser&&Date.now()-lastAct>IDLE_MS)idleLogout()},15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&authUser&&Date.now()-Math.max(lastAct,idleStore.get())>IDLE_MS)idleLogout()});

if(!configured){
  $("#l-btn").textContent="Non configuré";
  $("#l-err").textContent="Le site n'est pas encore configuré : il reste un « COLLE_ICI » dans le bloc CONFIGURATION de js/app.js (config Firebase ou OWNER_UID). Voir LISEZMOI.md, étapes 4 et 5.";
}else if(initError){
  $("#l-btn").textContent="Erreur de configuration";
  $("#l-err").textContent=initError;
}else{
  $("#l-btn").disabled=false;$("#l-btn").textContent="Se connecter";
  onAuthStateChanged(auth,u=>{
    stopListeners();
    if(u&&!authUser&&!noIdle(u)){const last=idleStore.get();if(last&&Date.now()-last>IDLE_MS){idleStore.set(Date.now());authUser=u;idleLogout();authUser=null;return}}
    if(u){lastAct=Date.now();idleStore.set(lastAct)}
    // session fermée sans clic sur « Déconnexion » : pour le propriétaire, c'est le changement automatique de mot de passe
    if(!u&&authUser&&!wantLogout){const err=$("#l-err");if(err&&!err.textContent)err.textContent=authUser.uid===OWNER_UID
      ?"Session fermée : le mot de passe propriétaire vient d'être changé automatiquement. Reconnecte-toi avec le nouveau, envoyé sur Discord."
      :"Session fermée (mot de passe modifié ou session expirée). Reconnecte-toi."}
    wantLogout=false;
    authUser=u;isMainOwner=!!u&&u.uid===OWNER_UID;isOwner=isMainOwner;
    if(u)startListeners();
    renderShell();
  });
}
renderShell();
