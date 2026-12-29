(()=>{
const $=id=>document.getElementById(id), clone=x=>JSON.parse(JSON.stringify(x));
// Keep the internal timeline in seconds; format only the displayed/edited values.
function peClock(seconds,digits=2){
 const factor=10**digits, units=Math.max(0,Math.round((Number(seconds)||0)*factor));
 const whole=Math.floor(units/factor), mins=Math.floor(whole/60), sec=whole%60;
 const base=String(mins).padStart(2,'0')+':'+String(sec).padStart(2,'0');
 return digits?base+'.'+String(units%factor).padStart(digits,'0'):base;
}
function peParseTime(value){
 const raw=String(value).trim().replace(',','.');
 if(!raw)return NaN;
 if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);
 const m=/^(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/.exec(raw);
 if(!m)return NaN;
 return Number(m[1])*60+Number(m[2])+(m[3]?Number('0.'+m[3]):0);
}
const style=document.createElement('style');style.textContent=`#proStudio{position:fixed;inset:0;z-index:100;background:#080e18;color:#e2e8f0;padding:10px;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:8px;font:14px system-ui}#proStudio[hidden]{display:none}#proStudio button{background:#233247;border:1px solid #40536b;border-radius:6px;padding:7px 12px}#proStudio button:hover{background:#155e75}#proStudio input[type=number]{background:#111827;border:1px solid #475569;width:110px;padding:6px}#proStudio .toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#proStudio .segment{position:absolute;top:22px;height:46px;border:2px solid #22d3ee;background:#164e63;overflow:hidden;cursor:pointer}#proStudio .segment.active{border-color:#fbbf24}#proStudio .edge{position:absolute;top:0;bottom:0;width:7px;background:#fbbf24;cursor:ew-resize;touch-action:none}#proStudio #peFormat .grid{grid-template-columns:minmax(0,1fr)!important}#proStudio #peFormat .studio-card{padding:10px}#proStudio #peFormat input[type=number]{width:65px}#proStudio #peFormat select{background:#111827;color:white}#proStudio video{max-width:100%;max-height:100%;object-fit:contain;background:black} `;document.head.append(style);
const ui=document.createElement('section');ui.id='proStudio';ui.hidden=true;ui.innerHTML=`<div class="toolbar"><strong style="color:#22d3ee;font-size:19px">ClipForge • Монтаж</strong><span id="peName"></span><span style="flex:1"></span><button id="peSettingsToggle" aria-expanded="true" aria-controls="peFormatTop">Оформление видео</button><button id="peSave">Сохранить монтаж</button><button id="peClose">Закрыть</button></div><div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(290px,440px);gap:12px;min-height:0"><div style="display:flex;justify-content:center;min-height:0;background:#020617"><video id="peVideo" playsinline style="display:none"></video><canvas id="pePreview" style="max-width:100%;max-height:100%;object-fit:contain;align-self:center;width:auto;height:100%"></canvas></div><aside style="background:#111c2c;padding:14px;overflow:auto"><div id="peFormatTop" class="cf-edit-panel" style="margin-bottom:16px" aria-labelledby="peSettingsTitle"><div class="cf-edit-panel-head"><h2 id="peSettingsTitle">Оформление видео</h2><button id="peSettingsClose" type="button">Закрыть</button></div><div id="peFormat" class="cf-edit-panel-body cf-frame-controls"><div class="cf-edit-panel-tabs" role="group" aria-label="Раздел оформления"><button type="button" data-pe-tab="format" aria-pressed="true">Формат</button><button type="button" data-pe-tab="canvas" aria-pressed="false">Холст</button><button type="button" data-pe-tab="layers" aria-pressed="false">Наложения</button></div><section id="peTab-format" class="cf-frame-controls"><div id="peFrameFields" class="cf-frame-controls"></div><button type="button" id="peResetFrame">Сбросить подгонку</button></section><section id="peTab-canvas" class="cf-frame-controls" hidden><label>Фон холста<select id="peBackground"><option value="blur">Размытие</option><option value="black">Чёрный фон</option></select></label><label for="blurAmountRange">Сила размытия</label><div id="peCanvasFields" class="cf-frame-controls"></div></section><section id="peTab-layers" class="cf-frame-controls" hidden><div id="peLayerFields" class="cf-frame-controls"></div></section></div><div class="cf-edit-panel-footer"><button type="button" id="peSettingsDone" class="cf-edit-panel-primary">Готово</button></div></div><section id="peSegmentCard" class="cf-edit-panel" aria-labelledby="peSegmentTitle"><div class="cf-edit-panel-head"><h2 id="peSegmentTitle">Выбранный участок</h2><span id="peSegmentIndex" class="pe-segment-index">1 / 1</span></div><div class="cf-edit-panel-body"><div class="pe-time-fields"><label class="cf-field-label">Начало (мм:сс.мс)<input id="peStart" class="cf-control" type="text" inputmode="text" autocomplete="off" placeholder="00:00.000" title="Минуты:секунды или число секунд"></label><label class="cf-field-label">Конец (мм:сс.мс)<input id="peEnd" class="cf-control" type="text" inputmode="text" autocomplete="off" placeholder="00:00.000" title="Минуты:секунды или число секунд"></label></div><div class="pe-boundary-actions"><button type="button" id="peSetStart">Начало по указателю</button><button type="button" id="peSetEnd">Конец по указателю</button></div><div id="peInfo" class="pe-segment-info" aria-live="polite"></div><div class="pe-wave-row"><span class="pe-wave-dot"></span><span id="peWaveStatus" role="status"></span></div><details class="pe-help"><summary>Управление монтажом</summary><p>Перетаскивайте указатель для просмотра, края участка — для обрезки.</p><div class="pe-keys"><span>Воспроизведение</span><kbd>Пробел</kbd><span>Разрез</span><kbd>S</kbd><span>Удалить</span><kbd>Delete</kbd><span>Отмена</span><kbd>Ctrl+Z</kbd></div></details></div></section></aside></div><div class="pe-timeline-panel"><div class="pe-timeline-tools"><div class="toolbar pe-transport"><button id="pePlay">▶</button><button id="pePrev">− кадр*</button><button id="peNext">+ кадр*</button><button id="peSplit">✂ Разрез</button><button id="peDelete">Удалить</button><button id="peUndo">↶</button><button id="peRedo">↷</button><button id="peLeft">← Участок</button><button id="peRight">Участок →</button></div><div class="pe-precision"><button type="button" id="peFit">Уместить</button><button type="button" id="peMagnet" aria-pressed="true">Магнит</button><button type="button" id="peLoop" aria-pressed="false">Повтор участка</button><label class="pe-jump"><input id="peJump" aria-label="Перейти к времени" title="Перейти к времени" class="cf-control" placeholder="00:00.000" inputmode="text" autocomplete="off"><button type="button" id="peGo">Перейти</button></label></div><div class="pe-timeline-view"><label class="pe-zoom">Масштаб <input id="peZoom" type="range" min="1" max="20" value="1"></label><div class="pe-time-status"><span id="peTime"></span></div></div></div><div class="pe-timeline-tracks"><div class="pe-lane-labels"><span>Видео</span><span>Звук</span></div><div id="peScroll" style="overflow-x:auto"><div id="peTrack" style="position:relative;height:104px;background:#080e18;min-width:100%;touch-action:none"></div></div></div><small class="pe-timeline-hint" title="Верхняя шкала — обрезка исходных участков; нижняя — итоговое видео с учётом переходов. Пустые промежутки не экспортируются.">* Шаг 1/60 с. Пустые промежутки не экспортируются.</small></div>`;document.body.append(ui);
const moved=[];
function selectSettingsTab(name){
 for(const b of ui.querySelectorAll('[data-pe-tab]')){
  const active=b.dataset.peTab===name;
  b.setAttribute('aria-pressed',String(active));$('peTab-'+b.dataset.peTab).hidden=!active;
 }
}
function showSettings(visible){
 $('peFormatTop').hidden=!visible;$('peSettingsToggle').setAttribute('aria-expanded',String(visible));
}
function syncPanel(){ $('peBackground').value=state.blurEnabled?'blur':'black'; }
function updateFrame(){
 syncUiFromState();saveSettings();renderCanvasFrame();syncPanel();
}
function mountSettings(){
 if(moved.length)return;
 const groups={
  peFrameFields:[$('aspectRatioSelect').closest('label'),$('cfFit').closest('label'),$('cfCrop').closest('label'),$('mainScaleRange').closest('.rounded-xl')],
  peCanvasFields:[$('blurEnabledInput').closest('.rounded-xl')],
  peLayerFields:[$('cfManualWM').closest('.cf-field-grid'),$('wm1FileLabel').closest('.studio-card'),$('ov1FileLabel').closest('.studio-card')]
 };
 for(const [target,nodes] of Object.entries(groups))for(const node of nodes){
  if(!node)continue;const marker=document.createComment('pro settings');
  node.before(marker);moved.push([node,marker]);$(target).append(node);
 }
 selectSettingsTab('format');showSettings(true);syncPanel();
}
function unmountSettings(){
 for(const [node,marker] of moved.splice(0))marker.replaceWith(node);
 saveSettings();
}
for(const b of ui.querySelectorAll('[data-pe-tab]'))b.onclick=()=>selectSettingsTab(b.dataset.peTab);
$('peSettingsToggle').onclick=()=>showSettings($('peFormatTop').hidden);
$('peSettingsDone').onclick=$('peSettingsClose').onclick=()=>{saveSettings();showSettings(false);$('peSettingsToggle').focus();};
$('peResetFrame').onclick=()=>{state.frameFit='contain';state.cropBars=true;state.mainScale=100;updateFrame();};
$('peBackground').onchange=e=>{state.blurEnabled=e.target.value==='blur';if(state.blurEnabled&&!state.blurAmount)state.blurAmount=24;updateFrame();};
for(const id of ['blurEnabledInput','blurAmountRange','mainScaleRange']){
 $(id).addEventListener('change',()=>{if(!ui.hidden){syncPanel();saveSettings();}});
}
$('blurEnabledInput').closest('.rounded-xl').addEventListener('click',()=>queueMicrotask(syncPanel));
let magnetEnabled=true,loopEnabled=false;try{magnetEnabled=localStorage.getItem("cf-pe-magnet")!=="0"}catch(_){}
let parts=[],tracks=[],trackSelected=-1,undo=[],redo=[],selected=0,target=null,src='',mode='',thumbs=[],wave=null,generation=0,playing=false;
const v=$('peVideo'),track=$('peTrack'),scroll=$('peScroll'),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const rate=p=>Number.isFinite(Number(p.speed))&&Number(p.speed)>=.25&&Number(p.speed)<=4?Number(p.speed):1;
const len=p=>(p.end-p.start)/rate(p);
const transitionOf=i=>i>0&&parts[i]?clamp(Number(parts[i]?.transition)||0,0,Math.min(5,len(parts[i-1])/2,len(parts[i])/2)):0;
const total=()=>parts.reduce((s,p,i)=>s+len(p)-transitionOf(i),0);
const outputAt=i=>parts.slice(0,i).reduce((s,p,j)=>s+len(p)-transitionOf(j),0)-transitionOf(i);
const offset=i=>parts[i]?.at??parts.slice(0,i).reduce((s,p)=>s+len(p),0);
let baseSpan=1,cursorTime=0,drag=null,raf=0,seekTimer=0,wanted=null,inflight=null,lastSeek=0,thumbVideo=null,lastFull=0,mediaDirty=false,waveCanvas=null,segments=[],audioAbort=null;
const span=()=>Math.max(baseSpan,...parts.map((p,i)=>offset(i)+len(p)),.04);
let timelineTimer=0,timelineNext=0,thumbState='loading',waveState='loading',sampleStep=0;
let proxyXHR=null,proxyToken='',cachedProxy=null,pendingProxy=null,proxyReady=false,proxyRetry=false,proxySuspended=false,seekWatch=0,lastPointerActivity=0;
function compact(){let t=0;for(const p of parts){p.at=t;t+=len(p);}}
const formatLabel=document.createElement('span');formatLabel.id='pePreviewStatus';formatLabel.setAttribute('role','status');
$('pePreview').parentElement.style.position='relative';$('pePreview').parentElement.append(formatLabel);
const proxyLabel=document.createElement('span');proxyLabel.id='peProxyStatus';proxyLabel.setAttribute('role','status');$('peTime').parentElement.append(proxyLabel);
const css=document.createElement('style');css.textContent=`
 #proStudio #peTrack .segment{box-sizing:border-box;border-radius:5px;min-width:2px;touch-action:none}
 #proStudio #peTrack .edge{width:min(18px,40%);z-index:4;background:#fbbf24;display:grid;place-items:center}
 #proStudio #peTrack .edge:after{content:'';width:3px;height:23px;border:1px solid #784e0a;border-top:0;border-bottom:0}
 #proStudio #peTrack .segment:not(.active) .edge{background:#8794a5;opacity:.85}
 #proStudio #peTrack .pe-strip{position:absolute;inset:0;display:flex;overflow:hidden;pointer-events:none}
 #proStudio #peTrack .pe-strip img{height:100%;object-fit:cover;flex:none;pointer-events:none}
 #proStudio #peTrack .pe-thumb-wait{height:100%;flex:none;background:repeating-linear-gradient(115deg,#1b3c50 0,#1b3c50 12px,#214658 12px,#214658 24px)}
 #proStudio #peTrack .pe-track-status{position:absolute;left:22px;z-index:4;font-size:11px;color:#f1f5f9;background:#101827db;padding:4px 7px;border-radius:5px;pointer-events:none;white-space:nowrap;max-width:90%;overflow:hidden;text-overflow:ellipsis}
 #proStudio #peTrack .pe-track-status:empty{display:none}
 #proStudio #pePreviewStatus{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);max-width:95%;white-space:nowrap;padding:5px 9px;border-radius:6px;background:#141824dd;color:#e2e8f0;font-size:11px;pointer-events:none}
 #proStudio #pePreviewStatus:empty{display:none}
 #proStudio #peProxyStatus{font-size:11px;color:var(--studio-muted,#a6a6b4);max-width:100%;overflow-wrap:anywhere}
 #proStudio #peTrimChip.snapped{outline:2px solid #22d3ee;color:#233044;background:#fef3c7}
 #proStudio #peTrimChip{position:absolute;top:2px;z-index:8;background:#fbbf24;color:#251a06;border-radius:4px;padding:3px 6px;white-space:nowrap;font-size:11px;pointer-events:none;transform:translateX(-50%)}
 #proStudio #peCursor{pointer-events:none}
 #proStudio #peCursor>span:first-child{touch-action:none}
 @media(pointer:coarse){#proStudio #peTrack .edge{width:min(24px,40%)}}
 #proStudio .pe-audio-panel{display:grid;gap:9px;padding:12px;margin-top:12px;border:1px solid var(--studio-edge);border-radius:10px;background:var(--studio-panel);font-size:12px}
 #proStudio .pe-audio-panel [hidden]{display:none!important}
 #proStudio .pe-audio-panel label{display:grid;gap:5px;min-width:0;color:var(--studio-muted);white-space:normal}
 #proStudio .pe-audio-panel input{min-width:0;width:100%;accent-color:var(--studio-accent);color:var(--studio-ink);background:var(--studio-bg)}
 #proStudio .pe-audio-panel input[type=number]{border:1px solid var(--studio-edge);border-radius:7px;padding:7px;box-sizing:border-box}
 #proStudio .pe-audio-fades{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 #proStudio .pe-audio-panel button{border:1px solid var(--studio-edge);background:var(--studio-track);border-radius:8px;min-height:34px;padding:6px;color:var(--studio-ink)}
 #proStudio .pe-timeline-panel{min-width:0;min-height:0;max-height:min(43vh,300px);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:7px;display:flex;flex-direction:column;gap:5px;font-size:12px;border-radius:8px}
 #proStudio .pe-timeline-tools{display:flex;flex-wrap:wrap;align-items:center;gap:5px 9px}
 #proStudio .pe-timeline-tools>div{min-width:0}
 #proStudio .pe-timeline-tools .toolbar,#proStudio .pe-precision,#proStudio .pe-timeline-view{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin:0;padding:0;border:0}
 #proStudio .pe-timeline-tools button{min-height:28px!important;height:28px;padding:3px 7px!important;font-size:11.5px!important;line-height:1.15!important;border-radius:6px;white-space:nowrap}
 #proStudio .pe-transport,#proStudio .pe-clip-actions{padding-right:7px!important;border-right:1px solid var(--studio-edge)!important}
 #proStudio .pe-timeline-view{flex:1 1 auto;justify-content:space-between}
 #proStudio .pe-zoom{display:flex;align-items:center;gap:5px;white-space:nowrap}
 #proStudio #peZoom{width:93px;min-width:0;accent-color:var(--studio-accent)}
 #proStudio .pe-time-status{display:flex;align-items:center;flex-wrap:wrap;gap:3px 7px;min-width:0}
 #proStudio .pe-timeline-tracks{display:grid;grid-template-columns:50px minmax(0,1fr);min-width:0;flex:none}
 #proStudio .pe-lane-labels{position:relative;font-size:11px;color:var(--studio-muted)}
 #proStudio .pe-lane-labels span{position:absolute;left:0;display:flex;align-items:center;white-space:nowrap}
 #proStudio .pe-lane-labels span:first-child{top:22px;height:46px}
 #proStudio .pe-lane-labels span:last-child{top:72px;height:30px}
 #proStudio #peScroll{scrollbar-width:thin}
 #proStudio .pe-output-lane{margin:0;border:1px solid var(--studio-edge);padding:3px 5px;border-radius:6px;max-height:66px;min-height:39px;overflow:auto;flex:none;font-size:11px}
 #proStudio .pe-timeline-hint{color:var(--studio-muted);font-size:10px;line-height:1.2}
 #proStudio .pe-timeline-tools .pe-jump{gap:3px;flex-wrap:nowrap}
 #proStudio .pe-timeline-tools .pe-jump input{width:84px;min-width:0;min-height:28px!important;height:28px;padding:3px 5px!important;font-size:11.5px!important}
 #proStudio .pe-precision button,#proStudio .pe-boundary-actions button{min-height:34px;border-radius:8px;border:1px solid var(--studio-edge);background:var(--studio-track);color:var(--studio-ink);font-size:12px}
 #proStudio .pe-precision button[aria-pressed=true]{border-color:var(--studio-accent);background:color-mix(in srgb,var(--studio-accent) 20%,var(--studio-panel));color:var(--studio-ink)}
 #proStudio .pe-jump{display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:var(--studio-muted);font-size:11px}
 #proStudio .pe-jump input{width:112px;min-height:34px;background:var(--studio-bg);color:var(--studio-ink);border:1px solid var(--studio-edge);border-radius:8px;padding:6px;font-size:13px;font-variant-numeric:tabular-nums}
 #proStudio .pe-boundary-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:9px}
 #proStudio .pe-boundary-actions button{padding:8px;white-space:normal;line-height:1.3}
 #proStudio:not([hidden]){background:var(--studio-bg)!important;color:var(--studio-ink)!important}
 #proStudio>div:last-child,#proStudio aside{background:var(--studio-panel)!important;border:1px solid var(--studio-edge);border-radius:12px}
 #proStudio #peTime{font-variant-numeric:tabular-nums;font-weight:600}
 @media(max-width:650px){#proStudio .pe-timeline-panel{max-height:46vh}#proStudio .pe-timeline-tools button{height:38px;min-height:38px!important;font-size:12px!important}#proStudio .pe-timeline-tools .pe-jump input{height:38px;min-height:38px!important;font-size:16px!important;width:105px}#proStudio .pe-boundary-actions button{min-height:40px}#proStudio .pe-timeline-tools>div{flex-wrap:wrap}#proStudio .pe-timeline-tracks{grid-template-columns:42px minmax(0,1fr)}}
 `;document.head.append(css);
function snapshot(){return clone({parts,tracks});}
function snap(){undo.push(snapshot());redo=[];}
function locate(t){
 for(let i=0;i<parts.length;i++){const p=parts[i],x=t-offset(i);if(x>=-.000001&&x<len(p)-.000001)return {i,source:p.start+Math.max(0,x)*rate(p)};}return null;
}
// The ruler is independent of the output duration, including trimmed-away ranges.
function previewAt(t){
 const hit=locate(t);if(hit)return hit;
 let best=null,dist=Infinity;
 for(let i=0;i<parts.length;i++){const p=parts[i],raw=p.start+(t-offset(i))*rate(p),source=clamp(raw,p.lo,Math.max(p.lo,p.hi-.001)),d=Math.abs(raw-source);if(d<dist){best={i,source};dist=d;}}
 return best;
}
function outputCursor(){
 let elapsed=0;for(let i=0;i<parts.length;i++){const t=cursorTime-offset(i);if(t<0)return elapsed;if(t<len(parts[i]))return outputAt(i)+Math.max(0,t);elapsed=outputAt(i)+len(parts[i]);}return elapsed;
}
function editTimeFromOutput(t){t=clamp(t,0,total());for(let i=0;i<parts.length;i++){const local=t-outputAt(i);if(local>=0&&local<len(parts[i]))return offset(i)+local;}return offset(parts.length-1)+len(parts.at(-1));}
function transitionAt(t){const hit=locate(t);if(!hit)return null;const i=hit.i,local=t-offset(i),incoming=transitionOf(i),outgoing=transitionOf(i+1);
 if(incoming&&local<incoming)return {other:i-1,otherTime:parts[i-1].end-(incoming-local)*rate(parts[i-1]),alpha:1-local/incoming};
 if(outgoing&&local>=len(parts[i])-outgoing){const q=local-len(parts[i])+outgoing;return {other:i+1,otherTime:parts[i+1].start+q*rate(parts[i+1]),alpha:q/outgoing};}return null;
}
function cursor(){return cursorTime;}
function pause(){playing=false;v.pause();if(typeof pauseExtraMedia==='function')pauseExtraMedia();$('pePlay').textContent='▶';}
function tick(){if(typeof updateOutputCursor==='function')updateOutputCursor();const c=$('peCursor');if(c){c.style.left=100*cursorTime/span()+'%';$('peCursorTime').textContent=peClock(cursorTime);}
 $('peTime').textContent=peClock(cursorTime)+' · Выход '+peClock(outputCursor())+' / '+peClock(total());}
function audioSettings(p){const limit=Math.min(10,len(p)/2);return {gain:clamp(Number.isFinite(Number(p.gain))?Number(p.gain):1,0,1),fadeIn:clamp(Number(p.fadeIn)||0,0,limit),fadeOut:clamp(Number(p.fadeOut)||0,0,limit)};}
function partColor(p){const c=p?.color||{},num=(k,d,a,b)=>Number.isFinite(Number(c[k]))?clamp(Number(c[k]),a,b):d;return {brightness:num('brightness',0,-.4,.4),contrast:num('contrast',1,.5,2),saturation:num('saturation',1,0,2)};}
function partGain(p,t){const a=audioSettings(p),elapsed=clamp((t-p.start)/rate(p),0,len(p));return a.gain*Math.min(1,a.fadeIn?elapsed/a.fadeIn:1,a.fadeOut?(len(p)-elapsed)/a.fadeOut:1);}
function applyAudio(){const hit=locate(cursorTime);v.volume=hit?partGain(parts[hit.i],hit.source):1;v.playbackRate=hit?rate(parts[hit.i]):1;}
function fields(){const p=parts[selected];$('peStart').value=p?peClock(p.start,3):'';$('peEnd').value=p?peClock(p.end,3):'';$('peSegmentIndex').textContent=parts.length?(selected+1)+' / '+parts.length:'0 / 0';$('peInfo').textContent='Длительность участка: '+peClock(p?len(p):0,3)+' · Монтаж: '+peClock(total(),2);if(p){$('peSpeed').value=rate(p);$('peTransition').disabled=!selected;$('peTransition').max=selected?Math.min(5,len(parts[selected-1])/2,len(p)/2):0;$('peTransition').value=Number(transitionOf(selected).toFixed(3));const color=partColor(p);for(const key of ['brightness','contrast','saturation'])$('peColor'+key).value=color[key];const a=audioSettings(p);$('peAudioGain').value=Math.round(a.gain*100);$('peAudioGainLabel').textContent=Math.round(a.gain*100)+'%';for(const [id,key] of [['peFadeIn','fadeIn'],['peFadeOut','fadeOut']]){$(id).max=Math.min(10,len(p)/2);$(id).value=Number(a[key].toFixed(2));}}applyAudio();}
function active(){segments.forEach((el,i)=>el.classList.toggle('active',i===selected));}
function closestThumb(t){return thumbs.length?thumbs.reduce((a,b)=>Math.abs(a.t-t)<=Math.abs(b.t-t)?a:b):null;}
function addThumb(t,url){
 if(!Number.isFinite(t)||typeof url!=='string'||!url.startsWith('data:image/jpeg;base64,')||url.length>280000||thumbs.some(x=>Math.abs(x.t-t)<.03)||thumbs.length>=160)return false;
 const image=new Image();image.src=url;thumbs.push({t,url,image});return true;
}
function captureThumb(video){
 if(video.readyState<2||video.seeking||!video.videoWidth||thumbs.length>2)return;
 try{const c=document.createElement('canvas'),ratio=Math.min(1,224/Math.max(video.videoWidth,video.videoHeight));c.width=Math.max(2,Math.round(video.videoWidth*ratio));c.height=Math.max(2,Math.round(video.videoHeight*ratio));c.getContext('2d').drawImage(video,0,0,c.width,c.height);if(addThumb(video.currentTime,c.toDataURL('image/jpeg',.67)))refreshMedia();}catch(_){}
}
function setWave(data,status){
 wave=Array.isArray(data)?data:null;waveState=status;
 const el=$('peWaveStatus');el.textContent=status==='ready'?'Звуковая волна готова':status==='empty'?'Нет аудиодорожки':status==='error'?'Не удалось построить звуковую волну':'Загрузка звуковой волны…';el.parentElement.dataset.status=status;
}
function decodeWave(value){if(typeof value!=='string')return null;try{return Array.from(atob(value),x=>x.charCodeAt(0)/255);}catch(_){return null;}}
function refreshMedia(){
 if(drag){mediaDirty=true;return;}
 segments.forEach((el,i)=>strip(el,parts[i],len(parts[i])/span()*track.clientWidth));drawWave();paintTrackStatus();
}
function paintTrackStatus(){
 const a=$('peThumbTrackStatus'),b=$('peWaveTrackStatus');
 if(a){a.textContent=thumbState==='ready'?'':thumbState==='partial'?'Часть миниатюр недоступна':thumbState==='error'?'Не удалось получить кадры':thumbs.length?'Кадры загружаются · '+thumbs.length:'Получение кадров…';}
 if(b){b.textContent=waveState==='ready'?'':waveState==='empty'?'Нет аудиодорожки':waveState==='error'?'Ошибка чтения звука':'Получение звуковой волны…';}
 if(a&&segments[0]&&Number.isFinite(segments[0].offsetTop))a.style.top=(segments[0].offsetTop+Math.max(2,(segments[0].clientHeight-21)/2))+'px';
 if(b&&waveCanvas&&Number.isFinite(waveCanvas.offsetTop))b.style.top=(waveCanvas.offsetTop+Math.max(2,(waveCanvas.clientHeight-21)/2))+'px';
}
function quickPaint(image,approx=false){
 if(!image||('readyState' in image&&image.readyState<2))return;const vw=image.videoWidth||image.naturalWidth||image.width,vh=image.videoHeight||image.naturalHeight||image.height;if(!vw||!vh)return;
 const c=$('pePreview'),ratio=previewCanvas.width/previewCanvas.height,scale=Math.min(1,640/Math.max(previewCanvas.width,previewCanvas.height)),w=Math.max(2,Math.round(previewCanvas.width*scale)),h=Math.max(2,Math.round(w/ratio));
 if(c.width!==w||c.height!==h){c.width=w;c.height=h;}const ctx=c.getContext('2d');
 try{const base=state.cropBars?cfFrame.crop(sourceVideoEl):null;const sw=sourceVideoEl.videoWidth||vw,sh=sourceVideoEl.videoHeight||vh;
 const crop=window.cfTrackCrop?.(target?.reframe,v.currentTime,vw,vh,w,h)||(base?{x:base.x*vw/sw,y:base.y*vh/sh,w:base.w*vw/sw,h:base.h*vh/sh}:{x:0,y:0,w:vw,h:vh});
 cfFrame.paint(ctx,image,crop,w,h,{scale:Math.max(.2,Number(state.mainScale)||100)/100,fit:state.frameFit,blur:state.blurEnabled?(Number(state.blurAmount)||0):0});
 if(state.wmMasterEnabled)for(const wm of [state.wm1,state.wm2,...(state.extraWm||[])]){if(!wm.enabled||!wm.img?.complete||!wm.img.naturalWidth)continue;const ww=w*(Number(wm.scale)||25)/100,wh=ww*wm.img.naturalHeight/wm.img.naturalWidth;ctx.drawImage(wm.img,w*(Number.isFinite(Number(wm.x))?Number(wm.x):50)/100-ww/2,h*(Number.isFinite(Number(wm.y))?Number(wm.y):90)/100-wh/2,ww,wh);}
 formatLabel.textContent=approx?'Быстрый предпросмотр · точный кадр после отпускания':'Предпросмотр · наложения после отпускания';
 }catch(_){}
}
function fullPaint(){if(ui.hidden||drag||v.readyState<2||v.seeking)return;lastFull=performance.now();if(typeof syncProMedia==='function')syncProMedia();renderCanvasFrame();formatLabel.textContent=transitionAt(cursorTime)&&(!companion||companion.readyState<2||companion.seeking)?'Подготовка кадра перехода…':parts.some((p,i)=>cursorTime>=offset(i)&&cursorTime<=offset(i)+len(p)+.000001)?'':'За пределами сохранённого участка';}
function renderDue(now){if(playing&&!drag&&!v.seeking&&parts[selected])v.volume=partGain(parts[selected],v.currentTime);if(pendingProxy&&!drag&&!playing){maybeProxy();return false;}if(drag||wanted||inflight||v.seeking)return false;if(playing){const p=parts[selected];if(p&&v.currentTime<p.end)cursorTime=offset(selected)+clamp((v.currentTime-p.start)/rate(p),0,len(p));tick();}if(typeof syncProMedia==='function')syncProMedia();if(playing)return true;if(now-lastFull<200)return false;lastFull=now;return true;}
function scheduleSeek(){
 if(ui.hidden||!wanted||inflight||v.seeking||v.readyState<1)return;
 clearTimeout(seekTimer);
 const wait=wanted.exact?0:Math.max(0,65-(performance.now()-lastSeek));
 if(wait){seekTimer=setTimeout(scheduleSeek,wait);return;}
 const job=wanted;wanted=null;const t=clamp(job.source,0,Math.max(0,(Number.isFinite(v.duration)?v.duration:job.source+.001)-.001));
 if(Math.abs(v.currentTime-t)<.002&&v.readyState>=2){if(drag?.type==='scrub')quickPaint(v);else fullPaint();if(playing&&v.paused)v.play().catch(()=>pause());return;}
 inflight=job;lastSeek=performance.now();
 try{v.currentTime=t;clearTimeout(seekWatch);seekWatch=setTimeout(()=>{if(!inflight||ui.hidden)return;formatLabel.textContent='Ожидание кадра…';if(wanted&&Math.abs(wanted.source-t)>.04){const next=wanted;inflight=null;wanted=null;try{v.currentTime=clamp(next.source,0,Math.max(0,v.duration-.001));inflight=next;lastSeek=performance.now();}catch(_){inflight=null;}}},1500);}catch(_){inflight=null;formatLabel.textContent='Не удалось загрузить кадр';}
}
function seek(t,exact=true,select=true){
 if(!parts.length)return;cursorTime=clamp(t,0,span());const actual=locate(cursorTime),pos=actual||previewAt(cursorTime);if(!pos)return;
 if(select&&actual&&selected!==pos.i){selected=pos.i;active();fields();}applyAudio();tick();
 wanted={source:pos.source,exact};
 if(drag?.type==='scrub'){const th=closestThumb(pos.source);if(th?.image?.complete&&Math.abs(th.t-pos.source)<2&&Math.abs(v.currentTime-pos.source)>.15){quickPaint(th.image,true);}else formatLabel.textContent='Загрузка кадра…';}
 scheduleSeek();
}
v.onseeked=()=>{clearTimeout(seekWatch);inflight=null;if(drag?.type==='scrub'){if(!wanted||Math.abs(v.currentTime-wanted.source)<1)quickPaint(v);}else if(!wanted&&!drag){fullPaint();if(playing&&v.paused)v.play().catch(()=>pause());}scheduleSeek();};
v.onloadeddata=()=>{captureThumb(v);if(!drag&&!wanted&&!inflight)fullPaint();scheduleSeek();};
v.onplay=()=>{$('pePlay').textContent='Ⅱ';};
v.onpause=()=>{if(!playing)$('pePlay').textContent='▶';};
v.ontimeupdate=()=>{if(!playing||drag||wanted||inflight||v.seeking)return;const p=parts[selected];if(!p)return;if(v.currentTime>=p.end-.02){if(loopEnabled){seek(offset(selected),true,false);}else if(selected+1<parts.length){v.pause();seek(offset(selected+1)+transitionOf(selected+1));}else{pause();cursorTime=offset(selected)+len(p);tick();}}else{cursorTime=offset(selected)+clamp((v.currentTime-p.start)/rate(p),0,len(p));tick();}};
v.onended=()=>{if(playing&&loopEnabled){seek(offset(selected),true,false);}else if(playing&&selected+1<parts.length){seek(offset(selected+1)+transitionOf(selected+1));}else{pause();cursorTime=offset(selected)+len(parts[selected]||{start:0,end:0});tick();}};
v.onerror=()=>{inflight=null;wanted=null;pause();formatLabel.textContent='Не удалось загрузить видео';};
function visualLeft(i){return offset(i);}
function strip(el,p,px){
 const box=el.querySelector('.pe-strip');box.replaceChildren();const available=p.hi-p.lo,fullPx=available/rate(p)/span()*track.clientWidth;box.style.width=fullPx+'px';box.style.right='auto';box.style.left=-(p.start-p.lo)/rate(p)/span()*track.clientWidth+'px';
 const cells=Math.max(1,Math.min(120,Math.ceil(fullPx/90)));
 for(let k=0;k<cells;k++){const t=p.lo+available*(k+.5)/cells,th=closestThumb(t);const tolerance=Math.max(2,available/cells*.8,sampleStep*.66);const valid=th&&(thumbState==='ready'||Math.abs(th.t-t)<=tolerance);
  const im=valid?new Image():document.createElement('span');if(valid){im.src=th.url;im.alt='';}else im.className='pe-thumb-wait';im.style.width=100/cells+'%';box.append(im);
 }
}
function updateGeometry(restrip=false){
 const d=span(),w=track.clientWidth||800;segments.forEach((el,i)=>{const p=parts[i];el.style.left=visualLeft(i)/d*100+'%';el.style.width=len(p)/d*100+'%';if(restrip)strip(el,p,len(p)/d*w);else el.querySelector('.pe-strip').style.left=-(p.start-p.lo)/rate(p)/d*w+'px';});active();fields();tick();
}
function drawWave(){
 if(!waveCanvas)return;const c=waveCanvas,w=Math.min(5000,Math.max(1,track.clientWidth||800)),d=span();if(c.width!==w)c.width=w;
 const ctx=c.getContext('2d');ctx.clearRect(0,0,w,48);
 for(let i=0;i<parts.length;i++){const p=parts[i],left=visualLeft(i)/d*w,right=(visualLeft(i)+len(p))/d*w;ctx.fillStyle='#12352e';ctx.fillRect(left,0,right-left,48);if(!wave?.length)continue;ctx.strokeStyle='#34d399';ctx.beginPath();for(let x=Math.ceil(left);x<right;x++){const t=p.start+(x-left)/w*d*rate(p);const a=wave[clamp(Math.floor(t/(sourceVideoEl.duration||v.duration||baseSpan)*wave.length),0,wave.length-1)]||0;const h=Math.max(.55,a*23*partGain(p,t));ctx.moveTo(x,24-h);ctx.lineTo(x,24+h);}ctx.stroke();}
}
function draw(){
 if(drag){mediaDirty=true;return;}mediaDirty=false;track.style.width=Number($('peZoom').value)*100+'%';track.replaceChildren();segments=[];
 const d=span(),w=track.clientWidth||800,step=[.1,.2,.5,1,2,5,10,15,30,60,120,300,600,1800,3600].find(s=>s/d*w>=65)||3600;
 for(let s=0;s<=d+.0001;s+=step){const m=document.createElement('span');m.style.cssText='position:absolute;top:4px;font-size:11px;border-left:1px solid #64748b;padding-left:3px;white-space:nowrap;pointer-events:none';m.style.left=s/d*100+'%';m.textContent=peClock(s,step<1?1:0);track.append(m);}
 parts.forEach((p,i)=>{const el=document.createElement('div');el.className='segment';el.dataset.index=i;const film=document.createElement('div');film.className='pe-strip';el.append(film);for(const k of ['start','end']){const h=document.createElement('div');h.className='edge';h.dataset.side=k;h.style[k==='start'?'left':'right']='0';h.title=k==='start'?'Обрезать начало':'Обрезать конец';el.append(h);}segments.push(el);track.append(el);});
 waveCanvas=document.createElement('canvas');waveCanvas.height=48;waveCanvas.style.cssText='position:absolute;top:72px;width:100%;height:30px;pointer-events:none';track.append(waveCanvas);
 for(const [id,top] of [['peThumbTrackStatus',33],['peWaveTrackStatus',75]]){const status=document.createElement('span');status.id=id;status.className='pe-track-status';status.style.top=top+'px';track.append(status);}
 const line=document.createElement('div');line.id='peCursor';line.style.cssText='position:absolute;top:0;bottom:0;width:44px;transform:translateX(-50%);background:linear-gradient(to right,transparent 20px,#22d3ee 20px,#22d3ee 24px,transparent 24px);z-index:5;touch-action:none;pointer-events:none';line.innerHTML='<span style="position:absolute;top:0;left:0;width:44px;height:20px;background:#22d3ee;clip-path:polygon(0 0,100% 0,100% 55%,50% 100%,0 55%);pointer-events:auto;cursor:grab"></span><span id="peCursorTime" style="position:absolute;top:21px;left:26px;background:#164e63;color:white;padding:2px 5px;border-radius:4px;font-size:11px;white-space:nowrap;pointer-events:none"></span>';track.append(line);
 const chip=document.createElement('span');chip.id='peTrimChip';chip.hidden=true;track.append(chip);
 updateGeometry(true);drawWave();paintTrackStatus();if(typeof drawExtraTracks==='function')drawExtraTracks();
}
function trimAt(d,x){
 const p=parts[d.index],delta=(x-d.x0+scroll.scrollLeft-d.scroll0)*d.scale,initialAt=d.at??offset(d.index),min=Math.min(.04,p.hi-p.lo);
 const boundary0=d.side==='start'?initialAt:initialAt+d.duration;
 let n=d.initial+delta*rate(p);
 // Snap in screen pixels, not seconds. Crossing the attraction zone releases the edge.
 const snapDist=(matchMedia('(pointer:coarse)').matches?16:10)*d.scale;
 const snapSource=d.initial+(cursorTime-boundary0)*rate(p);
 const low=d.side==='start'?Math.max(p.lo,d.initial+((d.index?offset(d.index-1)+len(parts[d.index-1]):0)-initialAt)*rate(p)):p.start+min;
 const high=d.side==='start'?p.end-min:Math.min(p.hi,d.initial+((d.index+1<parts.length?offset(d.index+1):span())-boundary0)*rate(p));
 const magnet=magnetEnabled&&Math.abs(delta)>.5*d.scale&&Math.abs(n-snapSource)<=snapDist*rate(p)&&snapSource>=low&&snapSource<=high;
 if(magnet)n=snapSource;
 p[d.side]=clamp(n,low,high);
 if(d.side==='start')p.at=initialAt+(p.start-d.initial)/rate(p);
 updateGeometry(false);
 const chip=$('peTrimChip');chip.hidden=false;chip.classList.toggle('snapped',magnet);chip.style.left=(visualLeft(d.index)+(d.side==='end'?len(p):0))/span()*100+'%';chip.textContent=(magnet?'● ':'')+peClock(p[d.side])+' · '+peClock(len(p));
 if(performance.now()-d.lastStrip>60){d.lastStrip=performance.now();drawWave();}
 // Never seek or move the blue cursor while changing either yellow edge.
}
function dragFrame(){if(!drag)return;const d=drag,r=scroll.getBoundingClientRect();if(d.x<r.left+20)scroll.scrollLeft-=Math.min(20,(r.left+20-d.x)/2);else if(d.x>r.right-20)scroll.scrollLeft+=Math.min(20,(d.x-r.right+20)/2);
 const rect=track.getBoundingClientRect();const pos=d.type==='trim'?d.x+scroll.scrollLeft:(d.x-d.grab-rect.left)/rect.width*span();if(Math.abs(pos-d.last)>(d.type==='trim'?.1:.008)){d.last=pos;if(d.type==='trim')trimAt(d,d.x);else seek(pos,false);}raf=requestAnimationFrame(dragFrame);}
track.addEventListener('pointerdown',e=>{if(drag||e.button!==0||!parts.length)return;e.preventDefault();e.stopPropagation();lastPointerActivity=performance.now();pause();const edge=e.target.closest('.edge'),handle=e.target.closest('#peCursor');
 if(edge){const index=Number(edge.closest('.segment').dataset.index),side=edge.dataset.side;selected=index;drag={type:'trim',id:e.pointerId,index,side,x:e.clientX,x0:e.clientX,scroll0:scroll.scrollLeft,scale:span()/track.clientWidth,initial:parts[index][side],at:offset(index),duration:len(parts[index]),before:snapshot(),gap:0,last:Infinity,lastStrip:-Infinity};}
 else{const c=$('peCursor').getBoundingClientRect();drag={type:'scrub',id:e.pointerId,x:e.clientX,grab:handle?e.clientX-c.left-c.width/2:0,last:Infinity};}
 try{track.setPointerCapture(e.pointerId);}catch(_){}dragFrame();
},true);
track.addEventListener('pointermove',e=>{if(drag&&drag.id===e.pointerId){drag.x=e.clientX;lastPointerActivity=performance.now();e.preventDefault();}});
function finish(e){if(!drag||drag.id!==e.pointerId)return;const d=drag;cancelAnimationFrame(raf);
 if(e.type==='pointerup'){d.x=e.clientX;if(d.type==='trim')trimAt(d,d.x);else{const r=track.getBoundingClientRect();seek((d.x-d.grab-r.left)/r.width*span(),false);}}
 else if(d.type==='trim'){parts=d.before.parts;tracks=d.before.tracks;}
 if(d.type==='trim'&&e.type==='pointerup'&&Math.abs(parts[d.index][d.side]-d.initial)>.0001){undo.push(d.before);redo=[];}
 drag=null;try{if(track.hasPointerCapture(d.id))track.releasePointerCapture(d.id);}catch(_){}
 draw();if(d.type==='scrub')seek(cursorTime,true);else if(!wanted&&!inflight&&!v.seeking)fullPaint();maybeProxy();
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])track.addEventListener(event,finish);
async function media(g,mediaSrc){
 if(thumbVideo){thumbVideo.removeAttribute('src');thumbVideo.load();thumbVideo=null;}
 const tv=document.createElement('video');thumbVideo=tv;tv.muted=true;tv.preload='auto';tv.src=mediaSrc;
 const current=()=>g===generation&&thumbVideo===tv&&!ui.hidden;
 const waitFor=(event,timeout=8000)=>new Promise((resolve,reject)=>{const clear=()=>{clearTimeout(timer);tv.removeEventListener(event,ok);tv.removeEventListener('error',fail);};const ok=()=>{clear();resolve();},fail=()=>{clear();reject(Error('thumbnail'));};const timer=setTimeout(fail,timeout);tv.addEventListener(event,ok,{once:true});tv.addEventListener('error',fail,{once:true});});
 try{if(tv.readyState<2)await waitFor('loadeddata');if(!current()||!Number.isFinite(tv.duration)||!tv.videoWidth)throw Error('Видео недоступно');
  const c=document.createElement('canvas'),s=Math.min(1,224/Math.max(tv.videoWidth,tv.videoHeight));c.width=Math.max(2,Math.round(tv.videoWidth*s));c.height=Math.max(2,Math.round(tv.videoHeight*s));const count=Math.min(80,Math.max(24,Math.ceil(tv.duration/2))),step=tv.duration/count;
  const order=[];for(let stride=8;stride>=1;stride/=2)for(let i=(stride>1?Math.floor(stride/2):0);i<count;i+=stride)if(!order.includes(i))order.push(i);
  let failures=0;
  for(const i of order){
   while(current()&&(drag||playing||wanted||inflight||performance.now()-lastPointerActivity<600))await new Promise(r=>setTimeout(r,120));
   if(!current())return;
   const t=(i+.5)*step,near=closestThumb(t);if(near&&Math.abs(near.t-t)<step*.3)continue;
   try{if(Math.abs(tv.currentTime-t)>.002||tv.seeking){const ready=waitFor('seeked');tv.currentTime=t;await ready;}
    if(!current())return;c.getContext('2d').drawImage(tv,0,0,c.width,c.height);if(addThumb(t,c.toDataURL('image/jpeg',.67))){failures=0;if(thumbs.length%3===0||thumbs.length<4)refreshMedia();}
   }catch(_){if(++failures>=3)break;}
  }
  if(current()){const first=Math.min(...thumbs.map(x=>x.t)),last=Math.max(...thumbs.map(x=>x.t));thumbState=thumbState==='ready'||(thumbs.length>=Math.min(8,count)&&last-first>=tv.duration*.7)?'ready':thumbs.length?'partial':'error';if(cachedProxy?.file===aiFile){cachedProxy.thumbs=thumbs.slice();cachedProxy.thumbState=thumbState;}refreshMedia();}
 }catch(_){if(current()){thumbState=thumbs.length?'partial':'error';refreshMedia();}}
 finally{tv.removeAttribute('src');tv.load();if(thumbVideo===tv)thumbVideo=null;}
}
async function audio(g,file){
 if(waveState==='ready'||waveState==='empty')return;
 setWave(null,'loading');refreshMedia();const controller=new AbortController();audioAbort=controller;
 try{const r=await fetch('/api/waveform',{method:'POST',body:file,signal:controller.signal});const j=await r.json();if(!r.ok)throw Error(j.error);
  if(g===generation){const peaks=Array.isArray(j.peaks)?j.peaks:[];setWave(peaks,peaks.length?'ready':'empty');if(cachedProxy?.file===file){cachedProxy.peaks=peaks;cachedProxy.waveState=waveState;}refreshMedia();}
 }catch(e){if(g===generation){setWave(null,'error');refreshMedia();}}
}
async function readTimeline(g,token){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
 try{
  const r=await fetch('/api/editor/proxy/status?id='+encodeURIComponent(token)+'&after='+timelineNext,{cache:'no-store',signal:controller.signal});
  if(!r.ok)return null;
  const j=await r.json();if(g!==generation||token!==proxyToken)return null;
  if(j.stage==='queued')proxyLabel.textContent='Превью в очереди · ожидает другой задачи';
  else if(j.stage==='encoding')proxyLabel.textContent=(j.encoder==='h264_nvenc'?'Превью · GPU NVENC':j.encoder==='libx264'?'Превью · CPU (резерв)':'Подготовка кадров')+' '+(Number(j.percent)||0)+'%'+(Number(j.fps)>0?' · '+Math.round(j.fps)+' FPS':'');
  else if(j.stage==='cancelled')proxyLabel.textContent='Подготовка превью отменена';
  else if(j.cache_hit)proxyLabel.textContent='Используется сохранённое превью';
  timelineNext=Math.max(timelineNext,Number(j.next)||0);sampleStep=Math.max(sampleStep,Number(j.sampleStep)||0);
  let changed=false;for(const x of j.thumbs||[])changed=addThumb(Number(x.t),x.url)||changed;
  if(j.thumbState==='ready'&&thumbState!=='ready'){thumbState='ready';changed=true;}
  if(j.waveState==='ready'&&waveState!=='ready'){const peaks=decodeWave(j.wave);if(peaks?.length){setWave(peaks,'ready');changed=true;}}
  if(j.waveState==='empty'&&waveState!=='ready'&&waveState!=='empty'){setWave([],'empty');changed=true;}
  if(changed)refreshMedia();return j;
 }catch(_){return null;}finally{clearTimeout(timer);}
}
function pollTimeline(g,token){
 clearTimeout(timelineTimer);
 const poll=async()=>{if(g!==generation||token!==proxyToken)return;await readTimeline(g,token);if(g===generation&&token===proxyToken)timelineTimer=setTimeout(poll,500);};
 timelineTimer=setTimeout(poll,200);
}
function cancelProxy(){
 clearTimeout(timelineTimer);const token=proxyToken;proxyToken='';if(proxyXHR){proxyXHR.abort();proxyXHR=null;}if(token)fetch('/api/editor/proxy/cancel?id='+token,{method:'POST',keepalive:true}).catch(()=>{});
}
function maybeProxy(){
 if(!pendingProxy||drag||playing||ui.hidden||proxySuspended)return;
 const item=pendingProxy;pendingProxy=null;if(item.g!==generation)return;
 clearTimeout(seekTimer);clearTimeout(seekWatch);wanted=null;inflight=null;
 const g=generation;proxyReady=true;for(const x of item.thumbs||[])addThumb(x.t,x.url);if(item.peaks?.length)setWave(item.peaks,'ready');else if(item.waveState==='empty'&&waveState!=='ready')setWave([],'empty');
 proxyLabel.textContent=item.cacheHit?'Предпросмотр из кеша':'Быстрый предпросмотр готов';
 v.onloadedmetadata=()=>{if(g!==generation)return;draw();seek(cursorTime);};
 // If the platform cannot decode the proxy, return to original instead of freezing.
 v.onerror=()=>{if(g!==generation)return;proxyReady=false;if(cachedProxy?.url===item.url){URL.revokeObjectURL(cachedProxy.url);cachedProxy=null;}if(thumbVideo){thumbVideo.removeAttribute('src');thumbVideo.load();thumbVideo=null;}proxyLabel.textContent='Быстрый режим недоступен · оригинал';v.onerror=()=>{inflight=null;wanted=null;pause();formatLabel.textContent='Не удалось загрузить видео';};v.src=src;};
 v.src=item.url;draw();media(g,item.url);if(waveState!=='ready'&&waveState!=='empty'){setWave(null,'error');refreshMedia();}
}
window.addEventListener('pagehide',()=>cancelProxy());
// Android's WebView is retained across native screens; pagehide does not fire there.
window.cfSuspendManualPreview=()=>{if(ui.hidden)return;proxySuspended=true;pause();cancelProxy();audioAbort?.abort();if(thumbVideo){thumbVideo.removeAttribute('src');thumbVideo.load();thumbVideo=null;}if(!proxyReady)proxyLabel.textContent='Подготовка приостановлена';};
window.cfResumeManualPreview=()=>{if(ui.hidden||!proxySuspended)return;proxySuspended=false;if(!proxyReady&&aiFile){if(pendingProxy)maybeProxy();else prepareProxy(generation,aiFile);}else if(proxyReady&&cachedProxy)media(generation,cachedProxy.url);};
function prepareProxy(g,file,forceUpload=false){
 if(g!==generation||proxySuspended||ui.hidden)return;
 if(cachedProxy&&cachedProxy.file!==file){URL.revokeObjectURL(cachedProxy.url);cachedProxy=null;}
 if(cachedProxy){for(const x of cachedProxy.thumbs||[])addThumb(x.t,x.url);thumbState=cachedProxy.thumbState||'loading';sampleStep=cachedProxy.sampleStep||0;if(cachedProxy.waveState==='ready')setWave(cachedProxy.peaks,'ready');else if(cachedProxy.waveState==='empty')setWave([],'empty');refreshMedia();pendingProxy={...cachedProxy,g};maybeProxy();return;}
 const reuse=window.cfSourceReuse,sourceToken=forceUpload?null:reuse?.get(file);
 const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 proxyToken=token;timelineNext=0;proxyLabel.textContent='Подготовка быстрого предпросмотра…';setWave(null,'loading');refreshMedia();
 const duration=Number(sourceVideoEl.duration)||Number(state.duration)||0;
 const xhr=new XMLHttpRequest();proxyXHR=xhr;xhr.open('POST','/api/editor/proxy?id='+token+'&duration='+encodeURIComponent(duration));xhr.responseType='blob';xhr.timeout=7200000;for(const [k,v] of Object.entries(reuse?.headers(sourceToken)||{}))xhr.setRequestHeader(k,v);try{xhr.setRequestHeader('X-CF-Name',encodeURIComponent(file.name||'Видео'));}catch(_){}
 xhr.upload.onprogress=e=>{if(g===generation&&e.lengthComputable)proxyLabel.textContent='Подготовка: передача '+Math.round(e.loaded/e.total*100)+'%';};
 xhr.upload.onload=()=>{if(g===generation)proxyLabel.textContent='Создание лёгкой копии видео…';};
 xhr.onprogress=e=>{if(g===generation&&e.lengthComputable)proxyLabel.textContent='Получение предпросмотра '+Math.round(e.loaded/e.total*100)+'%';};
 const failed=async()=>{if(g!==generation||proxyToken!==token)return;clearTimeout(timelineTimer);const j=await readTimeline(g,token);if(g!==generation||proxyToken!==token)return;cancelProxy();if(proxySuspended||ui.hidden)return;proxyLabel.textContent=j?.cancelled||j?.stage==='cancelled'?'Предпросмотр отменён · оригинал':'Быстрый режим недоступен · оригинал';if(waveState!=='ready'&&waveState!=='empty')setWave(null,'error');media(g,src);};
 xhr.onerror=xhr.ontimeout=failed;
 xhr.onload=async()=>{if(g!==generation||proxyToken!==token)return;clearTimeout(timelineTimer);
  if(sourceToken&&xhr.status===409&&xhr.getResponseHeader('X-CF-Source-Miss')==='1'){reuse.forget(file,sourceToken);proxyXHR=null;proxyToken='';prepareProxy(g,file,true);return;}
  if(xhr.status===429&&!proxyRetry){proxyRetry=true;proxyXHR=null;proxyToken='';proxyLabel.textContent='Ожидание предыдущего предпросмотра…';setTimeout(()=>{if(g===generation&&!proxySuspended&&!ui.hidden)prepareProxy(g,file);},1400);return;}
  if(xhr.status!==200||!xhr.response?.size){failed();return;}
  reuse?.remember(file,xhr.getResponseHeader('X-CF-Source-Token'));
  await readTimeline(g,token);if(g!==generation||proxyToken!==token)return;
  clearTimeout(timelineTimer);proxyXHR=null;proxyToken='';
  const peaks=decodeWave(xhr.getResponseHeader('X-CF-Wave'));if(peaks?.length&&waveState!=='ready')setWave(peaks,'ready');
  // An empty header alone cannot distinguish silence from an extraction error; the status endpoint can.
  const url=URL.createObjectURL(xhr.response);cachedProxy={file,url,peaks:wave||[],waveState,thumbs:thumbs.slice(),thumbState,sampleStep,cacheHit:xhr.getResponseHeader('X-CF-Preview-Cache')==='hit'};pendingProxy={...cachedProxy,g};refreshMedia();proxyLabel.textContent='Лёгкая копия готова';maybeProxy();
 };
 try{xhr.send(sourceToken?null:file);pollTimeline(g,token);}catch(_){failed();}
}
function open(whole=false){if(!state.hasCustomVideo||!aiFile)return showToast('Загрузите видео');target=whole?(getActiveClip()?.id==='manual-pro'?getActiveClip():null):getActiveClip();if(!whole&&!target)return showToast('Выберите клип');src=sourceVideoEl.src;mode=state.mode;parts=(target?(target.parts||[target]):[{start:0,end:state.duration}]).map(p=>({start:p.start,end:p.end,lo:p.start,hi:p.end,...audioSettings(p),speed:rate(p),transition:Number(p.transition)||0,color:partColor(p)}));tracks=clone(target?.tracks||[]);trackSelected=tracks.length?0:-1;if(!parts.length)return;compact();undo=[];redo=[];selected=0;loopEnabled=false;updatePrecision();$('peJump').value='';thumbs=[];wave=null;thumbState='loading';waveState='loading';sampleStep=0;baseSpan=total();cursorTime=0;playing=false;wanted=null;inflight=null;lastSeek=0;sourceVideoEl.pause();state.isPlaying=false;ui.hidden=false;mountSettings();window.clipForgeProPreview={video:v,canvas:$('pePreview'),time:outputCursor,interacting:()=>!!drag,renderDue,paintExtra:paintExtraMedia,partColor:()=>partColor(parts[locate(cursorTime)?.i])};$('peName').textContent=aiFile.name;formatLabel.textContent='Загрузка видео…';$('peZoom').value=1;scroll.scrollLeft=0;const g=++generation;proxyReady=false;proxyRetry=false;proxySuspended=false;lastPointerActivity=performance.now();v.onerror=()=>{inflight=null;wanted=null;pause();formatLabel.textContent='Не удалось загрузить видео';};v.preload='auto';v.onloadedmetadata=()=>{if(g===generation){draw();seek(cursorTime);}};quickPaint(sourceVideoEl);v.src=src;draw();captureThumb(sourceVideoEl);prepareProxy(g,aiFile);}
function close(){releaseExtraMedia();generation++;cancelAnimationFrame(raf);clearTimeout(seekTimer);clearTimeout(seekWatch);drag=null;wanted=null;inflight=null;cancelProxy();pendingProxy=null;audioAbort?.abort();if(thumbVideo){thumbVideo.removeAttribute('src');thumbVideo.load();thumbVideo=null;}delete window.clipForgeProPreview;unmountSettings();pause();v.onloadedmetadata=null;v.removeAttribute('src');v.load();ui.hidden=true;}
function split(){const pos=locate(cursorTime);if(!pos)return;const p=parts[pos.i],t=pos.source;if(t<=p.start+.04||t>=p.end-.04)return;if(transitionAt(cursorTime))return showToast('Разрез внутри перехода недоступен');pause();snap();parts.splice(pos.i,1,{...p,end:t,hi:t,fadeOut:0},{...p,start:t,lo:t,fadeIn:0,transition:0,at:offset(pos.i)+(t-p.start)/rate(p)});selected=pos.i+1;draw();seek(offset(selected));}
function del(){if(parts.length<=1)return;pause();snap();parts.splice(selected,1);selected=Math.min(selected,parts.length-1);draw();seek(offset(selected));}
function restore(a,b){if(a.length){pause();b.push(snapshot());const saved=a.pop();parts=saved.parts;tracks=saved.tracks;trackSelected=tracks.length?Math.max(0,Math.min(trackSelected,tracks.length-1)):-1;selected=Math.min(selected,parts.length-1);draw();seek(offset(selected));}}
function move(n){const j=selected+n;if(j<0||j>=parts.length)return;pause();snap();[parts[j],parts[selected]]=[parts[selected],parts[j]];compact();selected=j;draw();seek(offset(selected));}
// Editing operations use the same parts array and undo stack as the exporter.
function duplicateSelected(){
 if(!parts[selected]||drag)return;pause();snap();const source=clone(parts[selected]),at=offset(selected)+len(source);
 for(let i=selected+1;i<parts.length;i++)parts[i].at=offset(i)+len(source);
 parts.splice(selected+1,0,{...source,transition:0,at});selected++;draw();seek(at,true,false);
}
function rippleDelete(){
 if(parts.length<=1||drag||!parts[selected])return;
 pause();snap();const at=offset(selected),duration=len(parts[selected]);
 for(let i=selected+1;i<parts.length;i++)parts[i].at=offset(i)-duration;
 parts.splice(selected,1);selected=Math.min(selected,parts.length-1);
 draw();seek(Math.min(at,span()),true,false);
}
function cutJump(direction){
 if(drag||!parts.length)return;
 const cuts=[...new Set(parts.flatMap((p,i)=>[offset(i),offset(i)+len(p)]))].sort((a,b)=>a-b);
 const t=direction<0?[...cuts].reverse().find(x=>x<cursorTime-.001):cuts.find(x=>x>cursorTime+.001);
 if(t===undefined)return;pause();seek(t,true,true);
 scroll.scrollLeft=clamp(t/span()*track.clientWidth-scroll.clientWidth/2,0,Math.max(0,track.clientWidth-scroll.clientWidth));
}
function setPartSpeed(value){
 const p=parts[selected];if(!p||drag||!Number.isFinite(value)||value<.25||value>4){fields();return false;}
 if(rate(p)===value)return false;
 pause();snap();const at=offset(selected),old=len(p),source=locate(cursorTime),positions=parts.map((_,i)=>offset(i));
 p.speed=value;const delta=len(p)-old;
 for(let i=selected+1;i<parts.length;i++)parts[i].at=positions[i]+delta;
 if(source?.i===selected)cursorTime=at+(source.source-p.start)/value;
 else if(cursorTime>=at+old)cursorTime+=delta;
 draw();seek(cursorTime,true,false);return true;
}
const newActions=document.createElement('div');newActions.className='pe-precision pe-clip-actions';newActions.setAttribute('aria-label','Монтаж участков');
for(const [id,label,fn] of [['peCutPrev','← Стык',()=>cutJump(-1)],['peCutNext','Стык →',()=>cutJump(1)],['peDuplicate','Дублировать',duplicateSelected],['peRipple','Удалить со сдвигом',rippleDelete]]){
 const button=document.createElement('button');button.type='button';button.id=id;button.textContent=label;button.onclick=fn;newActions.append(button);
}
($('peGo').closest('.pe-precision')||$('peGo').parentElement).after(newActions);
const audioPanel=document.createElement('div');audioPanel.className='pe-audio-panel';
audioPanel.innerHTML=`<label>Скорость участка (×)<input id="peSpeed" type="number" min="0.25" max="4" step="0.05" value="1"></label><label>Плавный переход из предыдущего, с<input id="peTransition" type="number" min="0" max="5" step="0.1" value="0"></label><details><summary>Цвет участка</summary><label>Яркость<input id="peColorbrightness" type="range" min="-.4" max=".4" step=".02"></label><label>Контраст<input id="peColorcontrast" type="range" min=".5" max="2" step=".05"></label><label>Насыщенность<input id="peColorsaturation" type="range" min="0" max="2" step=".05"></label></details><strong>Звук выбранного участка</strong><label>Громкость <span id="peAudioGainLabel">100%</span><input id="peAudioGain" type="range" min="0" max="100" step="1" value="100"></label><div class="pe-audio-fades"><label>Плавное появление, с<input id="peFadeIn" type="number" min="0" max="10" step="0.1" value="0"></label><label>Плавное затухание, с<input id="peFadeOut" type="number" min="0" max="10" step="0.1" value="0"></label></div><button id="peAudioReset" type="button">Сбросить звук участка</button>`;
$('peInfo').parentElement.append(audioPanel);
function setPartAudio(key,value){const p=parts[selected];if(!p||drag||!Number.isFinite(value))return;const before=audioSettings(p),after=audioSettings({...p,[key]:value});if(before[key]===after[key]){fields();return;}snap();Object.assign(p,after);fields();drawWave();}
$('peTransition').onchange=()=>{const p=parts[selected],n=Number($('peTransition').value);if(!p||!selected||!Number.isFinite(n)||n<0||n>Math.min(5,len(parts[selected-1])/2,len(p)/2)){fields();return;}pause();snap();p.transition=n;draw();seek(cursorTime,true,false);};
for(const key of ['brightness','contrast','saturation'])$('peColor'+key).onchange=()=>{const p=parts[selected];if(!p)return;pause();snap();p.color={...partColor(p),[key]:Number($('peColor'+key).value)};fields();fullPaint();};
$('peSpeed').onchange=()=>setPartSpeed(Number($('peSpeed').value));
$('peAudioGain').oninput=()=>{$('peAudioGainLabel').textContent=$('peAudioGain').value+'%';};
$('peAudioGain').onchange=()=>setPartAudio('gain',Number($('peAudioGain').value)/100);
$('peFadeIn').onchange=()=>setPartAudio('fadeIn',Number($('peFadeIn').value));
$('peFadeOut').onchange=()=>setPartAudio('fadeOut',Number($('peFadeOut').value));
$('peAudioReset').onclick=()=>{const p=parts[selected];if(!p)return;snap();Object.assign(p,{gain:1,fadeIn:0,fadeOut:0});fields();drawWave();};

// Independent output tracks. File bytes stay local and are passed through the existing private export queue.
const trackFiles=window.cfProTrackFiles||(window.cfProTrackFiles=new Map());
const mediaPool=new Map();let companion=null,companionState=null,companionCanvas=null,trackImportBusy=false;
const trackPanel=document.createElement('section');trackPanel.className='cf-edit-panel pe-audio-panel';
trackPanel.innerHTML=`<h3>Дополнительные дорожки</h3><div class="pe-boundary-actions"><button id="peAddVideo" type="button">+ Видео</button><button id="peAddAudio" type="button">+ Аудио</button></div><input id="peTrackFile" type="file" hidden><div id="peTrackList"></div><div id="peTrackControls" hidden><div id="peTrackStatus" role="status"></div><button id="peReattachTrack" type="button">Выбрать файл заново</button><div class="pe-audio-fades"><label>Начало на выходе, с<input id="peTrStart" type="number" min="0" step=".1"></label><label>Начало в источнике, с<input id="peTrIn" type="number" min="0" step=".1"></label><label>Длительность, с<input id="peTrDuration" type="number" min=".04" step=".1"></label><label>Громкость, %<input id="peTrGain" type="number" min="0" max="100" step="1"></label></div><div id="peTrVideoFields"><div class="pe-audio-fades"><label>Положение X, %<input id="peTrX" type="number" min="0" max="100" step="1"></label><label>Положение Y, %<input id="peTrY" type="number" min="0" max="100" step="1"></label><label>Размер, %<input id="peTrScale" type="number" min="1" max="200" step="1"></label></div></div><strong>Ключевые кадры</strong><p class="text-xs">Установите X, Y и громкость, затем добавьте ключ в текущем времени дорожки. Между ключами значения меняются плавно.</p><div class="pe-audio-fades"><label id="peKeyXField">X, %<input id="peKeyX" type="number" min="0" max="100" step="1"></label><label id="peKeyYField">Y, %<input id="peKeyY" type="number" min="0" max="100" step="1"></label><label>Громкость ключа, %<input id="peKeyGain" type="number" min="0" max="100" step="1"></label></div><button id="peKeyAdd" type="button">Добавить ключ по указателю</button><div id="peKeyList"></div><button id="peTrDelete" type="button">Удалить дорожку</button></div>`;
$('peSegmentCard').after(trackPanel);
const outputLane=document.createElement('div');outputLane.id='peOutputLane';outputLane.className='pe-output-lane';
outputLane.innerHTML='<div style="display:flex;justify-content:space-between"><strong>Итоговая шкала</strong><span id="peOutputTime"></span></div><div id="peOutputRows" style="position:relative"></div>';
$('peScroll').parentElement.after(outputLane);
function validTrack(t){
 return !!trackFiles.get(t.fileId)&&Number.isFinite(t.start)&&Number.isFinite(t.sourceIn)&&Number.isFinite(t.duration)&&t.start>=0&&t.start<total()&&t.sourceIn>=0&&t.duration>=.04&&t.sourceIn+t.duration<=t.mediaDuration+.02;
}
function updateOutputCursor(){const x=$('peOutputCursor');if(x)x.style.left=100*outputCursor()/Math.max(.001,total())+'%';const time=$('peOutputTime');if(time)time.textContent=peClock(outputCursor())+' / '+peClock(total());}
function drawExtraTracks(){
 if(!parts.length)return;
 const rows=$('peOutputRows');rows.replaceChildren();const d=Math.max(.001,total());
 function lane(name){const row=document.createElement('div');row.style.cssText='height:18px;position:relative;margin:2px 0;background:var(--studio-track);cursor:pointer;overflow:hidden;border-radius:3px';row.title=name;row.onclick=e=>{pause();if(e.target.dataset.track!==undefined){trackSelected=Number(e.target.dataset.track);renderTrackFields();}const r=row.getBoundingClientRect();seek(editTimeFromOutput(clamp((e.clientX-r.left)/r.width,0,1)*d));};rows.append(row);return row;}
 function bar(row,start,end,label,color,trackIndex){const el=document.createElement('span');el.style.cssText='position:absolute;inset-block:1px;padding:0 5px;line-height:16px;overflow:hidden;white-space:nowrap;border-radius:3px;color:white;background:'+color+';left:'+100*start/d+'%;width:'+100*Math.max(0,end-start)/d+'%';el.textContent=label;if(trackIndex!==undefined)el.dataset.track=trackIndex;row.append(el);}
 const main=lane('Основное видео');parts.forEach((p,i)=>{bar(main,outputAt(i),outputAt(i)+len(p),'#'+(i+1),i%2?'#256c6d':'#285b99');if(transitionOf(i))bar(main,outputAt(i),outputAt(i)+transitionOf(i),'↔','#8051a6');});
 tracks.forEach((t,i)=>{const row=lane(t.name);bar(row,Math.min(d,t.start),Math.min(d,t.start+t.duration),t.name+(i===trackSelected?' •':''),t.kind==='track-audio'?'#287b51':'#5b4894',i);for(const k of t.keyframes||[]){const a=t.start+k.t;if(a>d)continue;const e=document.createElement('span');e.style.cssText='position:absolute;top:6px;width:8px;height:8px;transform:rotate(45deg);pointer-events:none;background:#ffd966;left:'+100*a/d+'%';row.append(e);}});
 const cursor=document.createElement('span');cursor.id='peOutputCursor';cursor.style.cssText='position:absolute;top:0;bottom:0;width:2px;background:#22d3ee;pointer-events:none';rows.append(cursor);updateOutputCursor();renderTrackFields();
}
function renderTrackFields(){
 const list=$('peTrackList');list.replaceChildren();
 tracks.forEach((t,i)=>{const b=document.createElement('button');b.type='button';b.style.cssText='text-align:left;width:100%';b.textContent=(i===trackSelected?'▸ ':'')+(t.kind==='track-audio'?'♫ ':'▣ ')+t.name;b.onclick=()=>{trackSelected=i;renderTrackFields();};list.append(b);});
 const t=tracks[trackSelected],controls=$('peTrackControls');controls.hidden=!t;if(!t)return;
 $('peTrVideoFields').hidden=t.kind!=='track-video';
 $('peTrackStatus').textContent=validTrack(t)?'':!trackFiles.has(t.fileId)?'Нужно повторно выбрать файл':'Проверьте границы дорожки';
 $('peReattachTrack').hidden=trackFiles.has(t.fileId);
 for(const [id,value] of Object.entries({peTrStart:t.start,peTrIn:t.sourceIn,peTrDuration:t.duration,peTrGain:Math.round(t.gain*100),peTrX:t.x,peTrY:t.y,peTrScale:t.scale}))$(id).value=Number(value.toFixed(3));
 const sample=animatedTrack(t,clamp(outputCursor()-t.start,0,t.duration));$('peKeyXField').hidden=$('peKeyYField').hidden=t.kind==='track-audio';$('peKeyX').value=Number(sample.x.toFixed(2));$('peKeyY').value=Number(sample.y.toFixed(2));$('peKeyGain').value=Math.round(sample.gain*100);const keys=$('peKeyList');keys.replaceChildren();
 (t.keyframes||[]).forEach((k,i)=>{const row=document.createElement('div');row.style.cssText='display:flex;gap:5px;align-items:center';const go=document.createElement('button');go.type='button';go.textContent=peClock(k.t)+' · '+Math.round(k.gain*100)+'%'+(t.kind==='track-video'?' · '+k.x+'/'+k.y:'');go.onclick=()=>{pause();seek(editTimeFromOutput(t.start+k.t));$('peKeyX').value=k.x;$('peKeyY').value=k.y;$('peKeyGain').value=k.gain*100;};const del=document.createElement('button');del.type='button';del.textContent='×';del.title='Удалить ключ';del.onclick=()=>{snap();t.keyframes.splice(i,1);drawExtraTracks();};row.append(go,del);keys.append(row);});
}
function metadata(file,kind){return new Promise((resolve,reject)=>{const el=document.createElement(kind==='track-audio'?'audio':'video'),url=URL.createObjectURL(file);const done=(value,err)=>{clearTimeout(timer);el.removeAttribute('src');el.load();URL.revokeObjectURL(url);err?reject(err):resolve(value);};const timer=setTimeout(()=>done(null,Error('Не удалось прочитать файл')),15000);el.onloadedmetadata=()=>{const d=el.duration;el.onloadedmetadata=null;el.onerror=null;done(d,Number.isFinite(d)&&d>=.04&&(kind==='track-audio'||el.videoWidth>0)?null:Error('Неверный тип или длительность файла'));};el.onerror=()=>{el.onerror=null;done(null,Error('Формат не поддерживается предпросмотром'));};el.preload='metadata';el.src=url;});}
let importKind='track-video',reattach=false;
function chooseTrack(kind,replace=false){if(trackImportBusy)return;importKind=kind;reattach=replace;$('peTrackFile').accept=kind==='track-video'?'video/*':'audio/*,video/*';$('peTrackFile').click();}
$('peAddVideo').onclick=()=>chooseTrack('track-video');$('peAddAudio').onclick=()=>chooseTrack('track-audio');$('peReattachTrack').onclick=()=>chooseTrack(tracks[trackSelected].kind,true);
$('peTrackFile').onchange=async e=>{
 const file=e.target.files[0],g=generation,kind=importKind,replace=reattach,old=tracks[trackSelected];e.target.value='';if(!file)return;trackImportBusy=true;
 try{const d=await metadata(file,kind);if(g!==generation||ui.hidden)return;if(replace){if(!old||old.name!==file.name||old.fileSize!==file.size||Math.abs(old.mediaDuration-d)>.1)throw Error('Выберите исходный файл дорожки');trackFiles.set(old.fileId,file);}else{
 if(tracks.length>=16)throw Error('Максимум 16 дополнительных дорожек');const start=Math.min(outputCursor(),Math.max(0,total()-.04)),duration=Math.min(d,total()-start);if(duration<.04)throw Error('Слишком короткий участок');const fileId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');trackFiles.set(fileId,file);pause();snap();tracks.push({kind,fileId,name:file.name,fileSize:file.size,mediaDuration:d,start,sourceIn:0,duration,gain:kind==='track-audio'?1:0,x:50,y:50,scale:35,keyframes:[]});trackSelected=tracks.length-1;}
 drawExtraTracks();
 }catch(err){showToast(err.message);}finally{trackImportBusy=false;}
};
for(const [id,key,min,max] of [['peTrStart','start',0,Infinity],['peTrIn','sourceIn',0,Infinity],['peTrDuration','duration',.04,Infinity],['peTrGain','gain',0,100],['peTrX','x',0,100],['peTrY','y',0,100],['peTrScale','scale',1,200]])$(id).onchange=()=>{
 const t=tracks[trackSelected],n=Number($(id).value);if(!t||!Number.isFinite(n)||n<min||n>max){renderTrackFields();return;}
 const next={...t,[key]:key==='gain'?n/100:n};if(next.start>=total()||next.sourceIn+next.duration>t.mediaDuration+.02){showToast('Проверьте границы дорожки');renderTrackFields();return;}
 pause();snap();t[key]=next[key];if(key==='duration')t.keyframes=t.keyframes.filter(k=>k.t<=t.duration);drawExtraTracks();fullPaint();
};
$('peTrDelete').onclick=()=>{if(trackSelected<0)return;pause();snap();tracks.splice(trackSelected,1);trackSelected=Math.min(trackSelected,tracks.length-1);drawExtraTracks();fullPaint();};
$('peKeyAdd').onclick=()=>{
 const t=tracks[trackSelected];if(!t)return;const time=outputCursor()-t.start;if(time<-.001||time>t.duration+.001)return showToast('Указатель должен быть внутри дорожки');const at=Math.round(clamp(time,0,t.duration)*1000)/1000,k={t:Math.min(at,t.duration),x:clamp(Number($('peKeyX').value)||0,0,100),y:clamp(Number($('peKeyY').value)||0,0,100),gain:clamp(Number($('peKeyGain').value)||0,0,100)/100};
 if(t.keyframes.length>=32&&!t.keyframes.some(x=>Math.abs(x.t-k.t)<.001))return showToast('Максимум 32 ключевых кадра');pause();snap();t.keyframes=t.keyframes.filter(x=>Math.abs(x.t-k.t)>=.001);t.keyframes.push(k);t.keyframes.sort((a,b)=>a.t-b.t);drawExtraTracks();fullPaint();
};
function animatedTrack(t,time){
 const keys=t.keyframes||[];if(!keys.length)return t;const a=keys.findLast(k=>k.t<=time)||keys[0],b=keys.find(k=>k.t>=time)||keys.at(-1),mix=a.t===b.t?0:clamp((time-a.t)/(b.t-a.t),0,1);
 return {...t,x:a.x+(b.x-a.x)*mix,y:a.y+(b.y-a.y)*mix,gain:a.gain+(b.gain-a.gain)*mix};
}
function mediaFor(t){const file=trackFiles.get(t.fileId);if(!file)return null;let e=mediaPool.get(t.fileId);if(!e){const el=document.createElement(t.kind==='track-audio'?'audio':'video'),url=URL.createObjectURL(file);el.preload='auto';el.playsInline=true;el.src=url;e={el,url};mediaPool.set(t.fileId,e);}return e.el;}
function syncMedia(el,time,rate,gain,active){if(!el)return;el.volume=clamp(gain,0,1);el.playbackRate=rate;if(!active){if(!el.paused)el.pause();return;}if(el.readyState>=1&&!el.seeking&&Math.abs(el.currentTime-time)>(playing?.18:.04)){try{el.currentTime=clamp(time,0,Math.max(0,el.duration-.001));}catch(_){}}
 if(playing&&el.paused&&el.readyState>=2&&!el.seeking)el.play().catch(()=>{});else if(!playing&&!el.paused)el.pause();
}
function pauseExtraMedia(){if(companion)companion.pause();for(const {el} of mediaPool.values())el.pause();}
function releaseExtraMedia(){pauseExtraMedia();if(companion){companion.removeAttribute('src');companion.load();companion=null;}companionState=null;for(const {el,url} of mediaPool.values()){el.removeAttribute('src');el.load();URL.revokeObjectURL(url);}mediaPool.clear();}
function syncProMedia(){
 const blend=transitionAt(cursorTime),hit=locate(cursorTime);companionState=null;
 if(blend&&hit){
 if(!companion){companion=document.createElement('video');companion.preload='auto';companion.playsInline=true;}if(companion.src!==v.src){companion.src=v.src;}
 const other=parts[blend.other];syncMedia(companion,blend.otherTime,rate(other),partGain(other,blend.otherTime)*blend.alpha,true);v.volume=partGain(parts[hit.i],hit.source)*(1-blend.alpha);companionState=blend;
 }else if(companion){companion.pause();}
 const tNow=outputCursor(),active=new Set();
 for(const t of tracks){const local=tNow-t.start;if(local>=0&&local<t.duration&&trackFiles.has(t.fileId)){const el=mediaFor(t);if(!el)continue;active.add(t.fileId);syncMedia(el,t.sourceIn+local,1,animatedTrack(t,local).gain,true);}}
 for(const [id,{el}] of mediaPool)if(!active.has(id)&&!el.paused)el.pause();
}
function paintExtraMedia(ctx,w,h){
 if(companionState&&companion?.readyState>=2&&!companion.seeking){
 const c=companionCanvas||(companionCanvas=document.createElement('canvas'));if(c.width!==w||c.height!==h){c.width=w;c.height=h;}const g=c.getContext('2d'),sw=companion.videoWidth,sh=companion.videoHeight;if(sw&&sh){const crop=state.cropBars?cfFrame.crop(sourceVideoEl):null;const sourceW=sourceVideoEl.videoWidth||sw,sourceH=sourceVideoEl.videoHeight||sh;cfFrame.paint(g,companion,window.cfTrackCrop?.(target?.reframe,companion.currentTime,sw,sh,w,h)||(crop?{x:crop.x*sw/sourceW,y:crop.y*sh/sourceH,w:crop.w*sw/sourceW,h:crop.h*sh/sourceH}:{x:0,y:0,w:sw,h:sh}),w,h,{scale:Math.max(.2,Number(state.mainScale)||100)/100,fit:state.frameFit,blur:state.blurEnabled?Number(state.blurAmount)||0:0});ctx.save();ctx.globalAlpha=companionState.alpha;ctx.drawImage(c,0,0);ctx.restore();}
 }
 const now=outputCursor();for(const t of tracks){const local=now-t.start;if(t.kind!=='track-video'||local<0||local>=t.duration)continue;const el=mediaPool.get(t.fileId)?.el;if(!el||el.readyState<2||el.seeking||!el.videoWidth)continue;const a=animatedTrack(t,local),ww=w*t.scale/100,hh=ww*el.videoHeight/el.videoWidth;ctx.drawImage(el,w*a.x/100-ww/2,h*a.y/100-hh/2,ww,hh);}
}
// Queue captures bytes and descriptors together. Missing imported media blocks export rather than quietly disappearing.
window.cfTrackMediaSnapshot=clips=>[...new Set(clips.flatMap(c=>(c.tracks||[]).map(t=>t.fileId)))].flatMap(id=>trackFiles.has(id)?[[id,trackFiles.get(id)]]:[]);
window.cfTrackRestoreMedia=entries=>{for(const item of entries||[]){if(Array.isArray(item)&&typeof item[0]==='string'&&item[1] instanceof Blob)trackFiles.set(item[0],item[1]);}};
window.cfTrackStyle=(clip,style)=>{
 const items=clip.tracks||[];if(!items.length)return style;
 const files=[],layers=[];for(const t of items){const f=trackFiles.get(t.fileId);if(!f)throw Error('Выберите заново файл дорожки: '+t.name);files.push(f);const {kind,start,sourceIn,duration,gain,x,y,scale,keyframes}=t;layers.push({kind,start,sourceIn,duration,gain,x,y,scale,keyframes});}
 return {...style,files:[...files,...style.files],layers:[...layers,...style.layers]};
};

function updatePrecision(){
 $('peMagnet').setAttribute('aria-pressed',String(magnetEnabled));$('peLoop').setAttribute('aria-pressed',String(loopEnabled));
}
function trimToCursor(side){
 const p=parts[selected];if(!p||drag)return false;
 const at=offset(selected),n=p.start+(cursorTime-at)*rate(p),min=Math.min(.04,p.hi-p.lo);
 if(n<=p.start+1e-6||n>=p.end-1e-6||(side==='start'?p.end-n<min:n-p.start<min)){
  showToast('Указатель должен быть внутри выбранного участка');return false;
 }
 pause();snap();if(side==='start')p.at=cursorTime;p[side]=n;
 draw();seek(cursorTime,true,false);return true;
}
function jumpTime(){
 const n=peParseTime($('peJump').value);if(!Number.isFinite(n)||n<0||n>span()){showToast('Введите время в пределах шкалы');return;}
 pause();seek(n);const pos=n/span()*track.clientWidth;scroll.scrollLeft=clamp(pos-scroll.clientWidth/2,0,Math.max(0,track.clientWidth-scroll.clientWidth));
}
$('peSetStart').onclick=()=>trimToCursor('start');$('peSetEnd').onclick=()=>trimToCursor('end');
$('peFit').onclick=()=>{$('peZoom').value=1;scroll.scrollLeft=0;draw()};
$('peMagnet').onclick=()=>{magnetEnabled=!magnetEnabled;updatePrecision();try{localStorage.setItem('cf-pe-magnet',magnetEnabled?'1':'0')}catch(_){}};
$('peLoop').onclick=()=>{loopEnabled=!loopEnabled;updatePrecision();if(loopEnabled&&playing){const hit=locate(cursorTime);if(!hit||hit.i!==selected)seek(offset(selected),true,false)}};
$('peGo').onclick=jumpTime;$('peJump').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();jumpTime()}});updatePrecision();
for(const [id,fn] of Object.entries({peClose:close,peSplit:split,peDelete:del,peUndo:()=>restore(undo,redo),peRedo:()=>restore(redo,undo),peLeft:()=>move(-1),peRight:()=>move(1),pePlay:()=>{if(playing){pause();maybeProxy();return;}playing=true;$('pePlay').textContent='Ⅱ';const hit=locate(cursorTime);if(!hit){const next=parts.findIndex((p,i)=>offset(i)>cursorTime);seek(offset(next<0?0:next));}else{selected=hit.i;if(!wanted&&!inflight&&!v.seeking)v.play().catch(()=>pause());}},pePrev:()=>{pause();seek(cursorTime-1/60);},peNext:()=>{pause();seek(cursorTime+1/60);},peSave:()=>{if(src!==sourceVideoEl.src||mode!==state.mode)return showToast('Источник изменился');if(tracks.some(t=>!validTrack(t)))return showToast('Проверьте границы и файлы дополнительных дорожек');const clean=parts.map((p,i)=>({start:p.start,end:p.end,...audioSettings(p),speed:rate(p),transition:transitionOf(i),color:partColor(p)}));const data={parts:clean,tracks:clone(tracks),start:Math.min(...clean.map(p=>p.start)),end:Math.max(...clean.map(p=>p.end)),length:total()};if(target)Object.assign(target,data);else{state.clips=[{...data,id:'manual-pro',title:'Ручной монтаж'}];state.activeClipId='manual-pro';}if(mode==='manual'){window.cfSaveManualClip?.(aiFile,target||state.clips[0],target);window.cfRestoreManualProject?.(state.clips,state.activeClipId);}renderClipCards();updateActiveClipLabel();close();}}))$(id).onclick=fn;
for(const [id,k] of [['peStart','start'],['peEnd','end']]){$(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur();}});$(id).onchange=()=>{const p=parts[selected],n=peParseTime($(id).value);if(p&&Number.isFinite(n)&&n>=p.lo&&n<=p.hi&&(k==='start'?n<=p.end-.04&&offset(selected)+(n-p.start)/rate(p)>=(selected?offset(selected-1)+len(parts[selected-1]):0)-.000001:n>=p.start+.04&&offset(selected)+(n-p.start)/rate(p)<=(selected+1<parts.length?offset(selected+1):span())+.000001)){pause();snap();if(k==='start')p.at=offset(selected)+(n-p.start)/rate(p);p[k]=n;draw();seek(cursorTime);}else{showToast('Граница вне доступного участка. Введите мм:сс.мс');fields();}};}
$('peZoom').oninput=draw;document.addEventListener('keydown',e=>{if(ui.hidden)return;if(e.key==='Escape'&&!$('peFormatTop').hidden){e.preventDefault();$('peSettingsClose').click();return;}if(/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName))return;const id=e.ctrlKey&&e.key==='z'?'peUndo':e.ctrlKey&&e.key==='y'?'peRedo':({ ' ':'pePlay',s:'peSplit',Delete:'peDelete',ArrowLeft:'pePrev',ArrowRight:'peNext',Escape:'peClose'})[e.key];if(id){e.preventDefault();$(id).click();}});const b=document.createElement('button');b.className='rounded-xl bg-cyan-400 text-slate-950 font-bold px-4 py-3';b.id='peOpenManual';b.type='button';b.textContent='Открыть редактор';b.title='Открыть полноэкранный редактор';b.setAttribute('aria-label',b.title);$('manualModePanel').prepend(b);b.onclick=()=>open(true);const edit=document.createElement('button');edit.className='rounded-xl bg-cyan-950 text-cyan-200 px-4 py-2';edit.id='peOpenClip';edit.type='button';edit.textContent='Редактировать клип';edit.title='Редактировать выбранный клип';edit.setAttribute('aria-label',edit.title);$('clipsContainer').after(edit);edit.onclick=()=>open(false);
})();
