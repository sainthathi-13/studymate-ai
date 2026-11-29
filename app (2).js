const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const DB_NAME = "studymate-local-db", STORE = "videos";
let db, currentVideo = null, taskFilter = "all", quizIndex = 0, quizScore = 0, selectedAnswer = null;

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2600)}
let dbReady;
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"id",autoIncrement:true})};req.onsuccess=()=>{db=req.result;resolve(db)};req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error("Close other StudyMate tabs and reload."))})}
async function dbRequest(mode,action){const database=await dbReady;return new Promise((resolve,reject)=>{const tx=database.transaction(STORE,mode),req=action(tx.objectStore(STORE));tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error||req.error||new Error("Storage transaction aborted"));tx.onerror=()=>reject(tx.error||req.error)})}
const getVideos=()=>dbRequest("readonly",s=>s.getAll());
const saveVideo=v=>dbRequest("readwrite",s=>s.add(v));
const getVideo=id=>dbRequest("readonly",s=>s.get(Number(id)));
const deleteVideo=id=>dbRequest("readwrite",s=>s.delete(Number(id)));
const getTasks=()=>{try{return JSON.parse(localStorage.getItem("sm_tasks")||"[]")}catch{return []}};
const saveTasks=items=>localStorage.setItem("sm_tasks",JSON.stringify(items));
const getNotes=()=>{try{return JSON.parse(localStorage.getItem("sm_notes")||"[]")}catch{return []}};

function showPage(name){
  $$(".page").forEach(p=>p.classList.remove("active-page"));
  $(`#${name}Page`).classList.add("active-page");
  $$(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  $("#currentSection").textContent=({dashboard:"Dashboard",library:"Video library",assistant:"AI study buddy",planner:"Study planner",tests:"Practice tests"})[name];
  setMenu(false);
  if(name==="dashboard")renderDashboard();
  if(name==="library")renderVideos();
  if(name==="planner")renderTasks();
}
$$(".nav-item").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
$$("[data-go]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.go)));
function setMenu(open){$("#sidebar").classList.toggle("open",open);$("#menuOverlay").hidden=!open;$("#menuBtn").setAttribute("aria-expanded",String(open))}
$("#menuBtn").addEventListener("click",()=>setMenu(!$("#sidebar").classList.contains("open")));
$("#menuOverlay").addEventListener("click",()=>setMenu(false));
document.addEventListener("keydown",e=>{if(e.key==="Escape")setMenu(false)});
window.matchMedia("(max-width:720px)").addEventListener("change",()=>setMenu(false));

function renderDashboard(){
  const tasks=getTasks(),done=tasks.filter(t=>t.completed).length;
  $("#completedCount").textContent=done;$("#pendingCount").textContent=tasks.length-done;
  $("#focusPercent").textContent=tasks.length?Math.round(done/tasks.length*100)+"%":"0%";
  $("#focusBar").style.width=tasks.length?(done/tasks.length*100)+"%":"0%";
  getVideos().then(videos=>{
    $("#videoCount").textContent=videos.length;
    const recent=videos.slice(-3).reverse();
    $("#recentVideos").innerHTML=recent.length?recent.map(v=>`<div class="recent-item"><div class="recent-thumb">▶</div><div><strong>${escapeHTML(v.title)}</strong><small>${escapeHTML(v.exam)} · ${escapeHTML(v.subject)}</small></div></div>`).join(""):'<div class="empty-state compact">Your saved lessons will appear here.</div>';
  }).catch(()=>{$("#recentVideos").textContent="Video storage unavailable."});
}
function escapeHTML(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

function openDialog(d){if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","")}
function closeDialog(d){if(typeof d.close==="function")d.close();else{d.removeAttribute("open");d.dispatchEvent(new Event("close"))}}
$("#uploadBtn").addEventListener("click",()=>{setMenu(false);openDialog($("#uploadDialog"))});
$("#closeUpload").addEventListener("click",()=>closeDialog($("#uploadDialog")));
$("#uploadForm").addEventListener("submit",async e=>{
  e.preventDefault();const form=e.currentTarget,fd=new FormData(form),file=fd.get("video");
  if(!file||!file.size){toast("Please choose a video file.");return}
  const lesson={title:fd.get("title").trim(),exam:fd.get("exam"),subject:fd.get("subject").trim(),description:fd.get("description").trim(),notes:fd.get("notes").trim(),fileName:file.name,mime:file.type||"video/mp4",blob:file.slice(0,file.size,file.type||(/\.mov$/i.test(file.name)?"video/quicktime":/\.webm$/i.test(file.name)?"video/webm":"video/mp4")),createdAt:Date.now()};
  const status=$("#uploadStatus"),button=form.querySelector('button.primary-btn');button.disabled=true;status.textContent="Saving video… please keep this page open.";
  try{await saveVideo(lesson);status.textContent="";form.reset();closeDialog($("#uploadDialog"));toast("Lesson saved on this device!");renderVideos();renderDashboard()}
  catch(err){console.error(err);status.textContent=err.name==="QuotaExceededError"?"Storage is full. Try a smaller video or remove an unwanted lesson.":"Could not save video. Try a small MP4 in regular Chrome. "+(err.name||"");}finally{button.disabled=false}
});
async function renderVideos(){
  let videos;try{videos=await getVideos()}catch(e){$("#videoGrid").textContent="Video storage unavailable. Try regular Chrome and reload.";return}const query=$("#videoSearch").value.toLowerCase(),exam=$("#examFilter").value;
  const filtered=videos.filter(v=>(exam==="all"||v.exam===exam)&&[v.title,v.subject,v.description,v.exam].join(" ").toLowerCase().includes(query));
  $("#videoGrid").innerHTML=filtered.length?filtered.slice().reverse().map(v=>`<article class="video-card"><div class="video-cover"><span class="exam-tag">${escapeHTML(v.exam)}</span><span class="play-circle">▶</span></div><div class="video-info"><h3>${escapeHTML(v.title)}</h3><p>${escapeHTML(v.subject)} · ${escapeHTML(v.description||"Study lesson")}</p><div class="video-actions"><button data-play="${v.id}">▶ Watch</button><button data-remove="${v.id}">Remove</button></div></div></article>`).join(""):'<div class="empty-state">No matching lessons. Add a video to build your library.</div>';
  $$("[data-play]").forEach(b=>b.addEventListener("click",()=>playVideo(b.dataset.play)));
  $$("[data-remove]").forEach(b=>b.addEventListener("click",()=>removeVideo(b.dataset.remove)));
}
$("#videoSearch").addEventListener("input",renderVideos);$("#examFilter").addEventListener("change",renderVideos);
async function playVideo(id){
  let v;try{v=await getVideo(id)}catch(e){toast("Could not open saved video.");return}if(!v)return;currentVideo=v;
  $("#playerTitle").textContent=v.title;$("#playerDescription").textContent=v.description||`${v.exam} · ${v.subject}`;
  const player=$("#videoPlayer");if(player.src.startsWith("blob:"))URL.revokeObjectURL(player.src);player.src=URL.createObjectURL(v.blob);
  $("#playerStatus").textContent="Tap play to start. MP4 (H.264/AAC) is recommended.";openDialog($("#videoDialog"));player.load();
}
$("#videoPlayer").addEventListener("error",()=>{$("#playerStatus").textContent="Cannot play this file. Try an MP4 encoded with H.264 video and AAC audio."});
$("#videoPlayer").addEventListener("playing",()=>{$("#playerStatus").textContent=""});
async function removeVideo(id){if(!confirm("Remove this saved lesson from this browser?"))return;await deleteVideo(id);renderVideos();renderDashboard();toast("Lesson removed.")}
$("#closePlayer").addEventListener("click",()=>{$("#videoPlayer").pause();closeDialog($("#videoDialog"))});
$("#videoDialog").addEventListener("close",()=>{const p=$("#videoPlayer");if(p.src.startsWith("blob:"))URL.revokeObjectURL(p.src);p.removeAttribute("src");p.load()});
$("#downloadVideo").addEventListener("click",()=>{if(!currentVideo)return;const url=URL.createObjectURL(currentVideo.blob),a=document.createElement("a");a.href=url;a.download=currentVideo.fileName||"study-video.mp4";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
$("#askAboutVideo").addEventListener("click",()=>{if(!currentVideo)return;closeDialog($("#videoDialog"));showPage("assistant");$("#chatInput").value=`Help me revise this lesson: ${currentVideo.title}. ${currentVideo.notes||currentVideo.description||""}`;$("#chatInput").focus()});

function renderTasks(){
 const tasks=getTasks(),shown=tasks.filter(t=>taskFilter==="all"||(taskFilter==="active"&&!t.completed)||(taskFilter==="done"&&t.completed));
 $("#taskCount").textContent=`${tasks.length} task${tasks.length===1?"":"s"}`;
 $("#taskSubtitle").textContent=`${tasks.filter(t=>t.completed).length} completed · ${tasks.filter(t=>!t.completed).length} remaining`;
 $("#taskList").innerHTML=shown.length?shown.map(t=>`<div class="task-row ${t.completed?"done":""}"><input class="task-check" type="checkbox" data-toggle="${t.id}" ${t.completed?"checked":""}><span class="task-text">${escapeHTML(t.title)}</span><span class="task-date">${t.due?escapeHTML(t.due):""}</span><button class="delete-task" data-delete="${t.id}" aria-label="Delete task">×</button></div>`).join(""):'<div class="empty-state compact">Nothing here yet. Add a study task above.</div>';
 $$("[data-toggle]").forEach(el=>el.addEventListener("change",()=>{const all=getTasks();const t=all.find(x=>x.id===Number(el.dataset.toggle));if(t)t.completed=el.checked;saveTasks(all);renderTasks();renderDashboard()}));
 $$("[data-delete]").forEach(el=>el.addEventListener("click",()=>{saveTasks(getTasks().filter(t=>t.id!==Number(el.dataset.delete)));renderTasks();renderDashboard()}));
}
$("#taskForm").addEventListener("submit",e=>{e.preventDefault();const title=$("#taskInput").value.trim();if(!title)return;const tasks=getTasks();tasks.push({id:Date.now(),title,due:$("#taskDate").value,completed:false});saveTasks(tasks);e.target.reset();renderTasks();renderDashboard();toast("Study task added!")});
$$(".filter-btn").forEach(b=>b.addEventListener("click",()=>{taskFilter=b.dataset.filter;$$(".filter-btn").forEach(x=>x.classList.toggle("active",x===b));renderTasks()}));

function addMessage(text,type="assistant"){
 const wrap=document.createElement("div");wrap.className=`message ${type}`;
 const avatar=document.createElement("div");avatar.className="message-avatar";avatar.textContent=type==="assistant"?"✧":"S";
 const bubble=document.createElement("div");bubble.className="bubble";bubble.textContent=text;
 if(type==="assistant"){wrap.append(avatar,bubble)}else{wrap.append(bubble)}
 $("#chatMessages").append(wrap);$("#chatMessages").scrollTop=$("#chatMessages").scrollHeight;
}
function localStudyAnswer(q){
 const lower=q.toLowerCase();
 const notes=getNotes();
 const known=[];
 return getVideos().then(videos=>{
   videos.forEach(v=>{const content=[v.title,v.subject,v.description,v.notes].filter(Boolean).join(" ");const words=lower.split(/\W+/).filter(w=>w.length>3);const score=words.filter(w=>content.toLowerCase().includes(w)).length;if(score>0)known.push({score,v})});
   known.sort((a,b)=>b.score-a.score);
   if(known.length){const v=known[0].v;return `I found a related lesson: "${v.title}" (${v.exam} – ${v.subject}).\n\nLesson notes: ${v.notes||v.description||"No notes have been added yet."}\n\nRevision tip: Read the key points once, close your notes, and try explaining them in your own words. You can add a fuller transcript in the lesson notes to make this more useful.`}
   if(/study plan|schedule|timetable/.test(lower))return "Here is a simple 3-step study plan:\n1. Spend 40 minutes learning one topic.\n2. Take a 10-minute break, then revise for 20 minutes.\n3. Answer 10 practice questions and note your mistakes.\n\nAdd each step to your Study Planner so you can track it.";
   if(/question|quiz|mcq|revision/.test(lower))return "Try these revision prompts:\n1. What is the main idea of the topic?\n2. Can you define its three key terms?\n3. What are two important facts or dates?\n4. How could this topic appear in an exam MCQ?\n5. Can you explain it without looking at your notes?\n\nFor accurate topic-specific questions, add the lesson notes or transcript to your library.";
   if(/constitution|fundamental rights/.test(lower))return "The Indian Constitution is the supreme law of India. It sets out how the government works and protects citizens' rights. Fundamental Rights are in Part III (Articles 12–35). The six broad categories currently include equality, freedom, protection against exploitation, freedom of religion, cultural and educational rights, and constitutional remedies.\n\nRevision tip: Remember that Article 32 allows people to approach the Supreme Court to enforce Fundamental Rights. Verify details with your current exam syllabus and official sources.";
   if(/tnpsc|upsc|ssc|banking|railway/.test(lower))return "A useful preparation approach is to divide your syllabus into small topics, study from reliable sources, revise regularly and practise previous-year questions. Start by identifying the official syllabus and exam pattern for your chosen exam. Which subject are you working on today?";
   if(/hello|hi|hey/.test(lower))return "Hi there! 😊 What are you studying today? Tell me your exam and topic, and I'll help you organise your revision.";
   return "Let's work through that together. Try breaking your doubt into three parts: what the concept means, why it matters, and one example. If you add the relevant lesson's notes or transcript to your Video Library, I can search those notes and show the related content here.\n\nNote: This prototype uses built-in study guidance and your saved lesson notes. It is not connected to a live generative AI service yet.";
 });
}
$("#chatForm").addEventListener("submit",async e=>{e.preventDefault();const q=$("#chatInput").value.trim();if(!q)return;addMessage(q,"user");$("#chatInput").value="";const answer=await localStudyAnswer(q);setTimeout(()=>addMessage(answer,"assistant"),250)});
$$(".suggestion").forEach(b=>b.addEventListener("click",()=>{$("#chatInput").value=b.textContent;$("#chatForm").requestSubmit()}));
$("#clearChat").addEventListener("click",()=>{$("#chatMessages").innerHTML="";addMessage("Chat cleared. What would you like to study now?")});

const questions=[
 {q:"Which part of the Indian Constitution contains Fundamental Rights?",o:["Part I","Part III","Part IV","Part V"],a:1,e:"Fundamental Rights are included in Part III, Articles 12–35."},
 {q:"Who is known as the Father of the Indian Constitution?",o:["Mahatma Gandhi","Jawaharlal Nehru","Dr. B. R. Ambedkar","Sardar Patel"],a:2,e:"Dr. B. R. Ambedkar chaired the Drafting Committee."},
 {q:"What is the capital of Tamil Nadu?",o:["Madurai","Chennai","Coimbatore","Tiruchirappalli"],a:1,e:"Chennai is the capital of Tamil Nadu."},
 {q:"Which planet is known as the Red Planet?",o:["Venus","Jupiter","Mars","Saturn"],a:2,e:"Mars appears reddish due to iron oxide on its surface."},
 {q:"How many houses are there in the Indian Parliament?",o:["One","Two","Three","Four"],a:1,e:"The Parliament consists of the President and two Houses: Lok Sabha and Rajya Sabha."}
];
function renderQuestion(){
 const q=questions[quizIndex];$("#quizWrap").innerHTML=`<div class="quiz-question"><div class="quiz-progress">QUESTION ${quizIndex+1} OF ${questions.length} · ${quizScore} CORRECT</div><div class="progress-track"><div class="progress-fill" style="width:${(quizIndex/questions.length)*100}%"></div></div><h2>${escapeHTML(q.q)}</h2><div class="quiz-options">${q.o.map((o,i)=>`<button class="quiz-option" data-option="${i}">${String.fromCharCode(65+i)}. ${escapeHTML(o)}</button>`).join("")}</div><p id="quizExplain" class="muted"></p><button id="nextQuestion" class="primary-btn" disabled>${quizIndex===questions.length-1?"See result":"Next question →"}</button></div>`;
 $$("[data-option]").forEach(b=>b.addEventListener("click",()=>{if(selectedAnswer!==null)return;selectedAnswer=Number(b.dataset.option);const correct=selectedAnswer===q.a;if(correct)quizScore++;$$("[data-option]").forEach(x=>{x.disabled=true;if(Number(x.dataset.option)===q.a)x.classList.add("correct")});if(!correct)b.classList.add("wrong");$("#quizExplain").textContent=q.e;$("#nextQuestion").disabled=false}));
 $("#nextQuestion").addEventListener("click",()=>{quizIndex++;selectedAnswer=null;if(quizIndex<questions.length)renderQuestion();else renderQuizResult()});
}
function renderQuizResult(){$("#quizWrap").innerHTML=`<div class="quiz-result"><div class="quiz-icon">🏆</div><h2>Practice complete!</h2><strong>${quizScore}/${questions.length}</strong><p class="muted">You got ${quizScore} out of ${questions.length} questions correct. Keep practising and revising.</p><button class="primary-btn" id="retryQuiz">Try again</button></div>`;$("#retryQuiz").addEventListener("click",startQuiz)}
function startQuiz(){quizIndex=0;quizScore=0;selectedAnswer=null;renderQuestion()}
$("#startQuiz").addEventListener("click",startQuiz);

const now=new Date();$("#todayLabel").textContent=now.toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});$("#plannerDate").textContent=now.toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"});
$("#taskDate").min=now.toISOString().slice(0,10);
dbReady=openDB();
(async()=>{try{renderTasks();await dbReady;renderDashboard();renderVideos()}catch(e){console.error(e);toast("Your browser storage is unavailable. Try a recent version of Chrome.")}})();
