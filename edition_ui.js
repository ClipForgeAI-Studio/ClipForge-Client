function licenseDaysLeft(expires,now=Date.now()/1000){return Number.isFinite(expires)&&expires>0?Math.max(0,Math.ceil((expires-now)/86400)):null;}
function licenseReminderTier(days){return days===null||days>7?null:days===0?0:days<=1?1:days<=3?3:7;}
function formatLicense(l){const d=t=>new Date(t*1000).toLocaleString();if(l.source==='cloud')return l.license_expires?'Лицензия до '+d(l.license_expires)+' · автономно до '+d(l.expires):'Автономное разрешение до '+d(l.expires);return l.expires?'Активна до '+d(l.expires):'Активна';}
(() => {
  const $=id=>document.getElementById(id);
  const local=location.hostname==='127.0.0.1';
  const styles=document.createElement('style');styles.textContent=`
  #cf51Panel{box-sizing:border-box;position:fixed;z-index:92;bottom:calc(var(--cf-footer-height,42px) + 10px);right:14px;width:min(420px,calc(100vw - 28px));max-height:calc(100dvh - var(--cf-footer-height,42px) - 22px);overflow:auto;padding:16px;border:1px solid var(--studio-edge,#343740);border-radius:14px;background:var(--studio-panel,#1a1c22);color:var(--studio-ink,#f1f5f9);box-shadow:0 14px 45px #0007;font-size:13px}
  /* Compact, independently anchored 4.8.8-style updater. */
  #cfUpdateDock[hidden],#cfUpdateBody[hidden],#cfUpdateBody [hidden]{display:none!important}
  #cfUpdateDock{position:relative;margin-inline-start:auto;flex:0 0 auto;max-width:100%;min-width:0}
  #cfUpdateToggle,#cf51Toggle,#cfLicenseBadge{white-space:nowrap;box-sizing:border-box;height:30px;min-height:30px;line-height:18px;font-size:11px;padding:5px 10px;border-radius:7px;border:1px solid var(--studio-edge,#343740);background:var(--studio-track,#252832);color:var(--studio-ink,#e5e7eb)}
  #cfUpdateToggle[data-available="true"]{border-color:var(--studio-accent,#aaa5ff)}
  .cf-update-dock #cfUpdateBody{position:absolute;bottom:calc(100% + 10px);right:0;width:min(340px,calc(100vw - 24px));max-height:calc(100dvh - var(--cf-footer-height,42px) - 24px);overflow:auto;box-sizing:border-box;padding:14px;display:grid;gap:8px;z-index:91;border:1px solid var(--studio-edge,#343740);border-radius:12px;background:var(--studio-panel,#1a1c22);color:var(--studio-ink,#f1f5f9);box-shadow:0 8px 30px #0005;font-size:12px}
  #cfUpdateBody p{margin:0;line-height:1.45;overflow-wrap:anywhere}
  #cfUpdateBody button,#cfUpdateBody select,#cfUpdateBody input{min-height:32px;padding:6px 9px;border:1px solid var(--studio-edge,#343740);border-radius:7px;background:var(--studio-track,#252832);color:var(--studio-ink,#e5e7eb);font-size:12px}
  #cfUpdateBody button:disabled{opacity:.45;cursor:not-allowed}
  #cfUpdateBody #cfSiteInstall:not(:disabled){background:var(--studio-accent,#aaa5ff);color:var(--studio-on-accent,#101114);font-weight:650}
  #cfUpdateBody .cf-up-actions{display:flex;align-items:center;gap:6px}
  #cfUpdateBody .cf-up-backups{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px}
  #cfUpdateBody select,#cfUpdateBody input{min-width:0;width:100%;background:var(--studio-bg,#141519)}
  #cfUpdateBody #cfSiteUpdateMessage{color:var(--studio-muted,#a6a6b4);white-space:normal}
  #cfUpdateBody #cfSiteUpdateMessage[data-error="true"]{color:#f0a36b}
  #cfUpdateBody details{border-top:1px solid var(--studio-edge,#343740);padding-top:8px}
  #cfUpdateBody summary{cursor:pointer;color:var(--studio-muted,#a6a6b4)}
  #cfUpdateBody .cf-up-advanced{display:grid;gap:8px;padding-top:8px}
  #cfUpdateBody label{display:grid;gap:4px;color:var(--studio-muted,#a6a6b4)}
  @media(max-width:640px){#cfUpdateToggle,#cf51Toggle{white-space:normal;height:auto}#cfUpdateBody button,#cfUpdateBody input,#cfUpdateBody select{min-height:40px;font-size:14px}}
  #cf51Panel[hidden],#cf51Panel [hidden]{display:none!important}
  #cf51Panel h3{font-size:15px;font-weight:700;margin-bottom:10px}
  #cf51Panel section{display:grid;gap:8px;padding:12px 0;border-top:1px solid var(--studio-edge,#343740)}
  #cf51Panel label{display:grid;gap:4px;color:var(--studio-muted,#a6a6b4)}
  #cf51Panel input,#cf51Panel select,#cf51Panel button{min-height:36px;padding:7px 10px;border:1px solid var(--studio-edge,#343740);border-radius:8px;background:var(--studio-track,#252832);color:var(--studio-ink,#e5e7eb)}
  #cf51Panel input:not([type=checkbox]),#cf51Panel select{width:100%;min-width:0;background:var(--studio-bg,#141519)}
  #cf51Panel button:disabled{opacity:.5}#cf51Panel .cf51-primary{background:var(--studio-accent,#aaa5ff);color:var(--studio-on-accent,#101114);font-weight:650}
  #cf51Panel .cf51-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  #cf51Panel .cf51-heading-row{position:sticky;top:0;z-index:2;flex-wrap:nowrap;gap:8px;margin:-8px 0 8px;padding:8px 0;background:var(--studio-panel,#1a1c22);border-bottom:1px solid var(--studio-edge,#343740)}
  #cf51Panel #cf51Heading{margin:0;min-width:0;line-height:1.3}
  #cf51Panel #cf51Close{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;box-sizing:border-box;height:30px;min-height:30px;line-height:18px;padding:5px 10px;font-size:11px;font-weight:600;border-radius:7px;white-space:nowrap;cursor:pointer}
  #cf51Panel #cf51Close:focus-visible{outline:2px solid var(--studio-accent,#aaa5ff);outline-offset:2px}

  #cfStoreLink{display:block;text-align:center;border:1px solid var(--border,#38404d);border-radius:8px;padding:10px;text-decoration:none;margin:8px 0}#cfStoreLink[hidden]{display:none}
  #cf51Status,#cf51LicenseInfo,#cf51PhoneInfo,#cf51ReleaseInfo{overflow-wrap:anywhere;line-height:1.4}
  #cf51Panel{box-sizing:border-box;overscroll-behavior:contain}
  #cf51LicenseSection .cf-license-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  #cf51LicenseSection .cf-license-actions>*{min-width:0;white-space:normal;overflow-wrap:anywhere}
  #cf51LicenseSection a{display:inline-flex;align-items:center;justify-content:center;padding:9px 10px;border:1px solid var(--studio-edge,#343740);border-radius:8px;text-align:center;color:var(--studio-ink,#f1f5f9);text-decoration:none;background:var(--studio-track,#252832)}
  #cf51LicenseSection details{border-top:1px solid var(--studio-edge,#343740);padding-top:9px}
  #cf51LicenseSection details[open]{display:grid}#cf51LicenseSection details label{margin:8px 0}#cf51LicenseSection details button{width:100%;margin-top:6px}
  #cfLicenseAction{font-size:12px;overflow-wrap:anywhere;color:var(--studio-accent,#aaa5ff)}#cfLicenseAction[data-error="true"]{color:#f0a36b}#cfLicenseAction:empty{display:none}
  @media(max-width:420px){#cf51LicenseSection .cf-license-actions{grid-template-columns:1fr}}
  #cfLicenseBadge[data-warn="true"],#cfLicenseCountdown[data-warn="true"]{color:#e5a73c}#cfLicenseBadge[hidden]{display:none!important}#cf51LicenseInfo,#cfLicenseCountdown{word-break:normal}
  #cf51Status{color:var(--studio-accent,#aaa5ff)}
  #cf55StorageFields{display:grid;gap:12px}
  #cf55StorageFields .cf55-field{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center}
  #cf55StorageFields label{grid-column:1/-1}
  #cf55StorageFields .cf55-folder-info{grid-column:1/-1;overflow-wrap:anywhere;color:var(--studio-muted,#a6a6b4);font-size:11px}
  .cf51-storage-note,#cf55StorageStatus,#cf56DiagStatus{color:var(--studio-muted,#a6a6b4);font-size:12px;line-height:1.4;overflow-wrap:anywhere}
  #cf57Encoding .cf57-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  #cf57Encoding .cf57-check{display:flex;flex-direction:row;align-items:center;gap:9px}
  #cf57Encoding .cf57-check input{width:18px;height:18px;min-height:0;accent-color:var(--studio-accent,#aaa5ff)}
  #cf57Encoders{display:grid;gap:4px}#cf57Encoders .cf57-codec{display:grid;grid-template-columns:1fr 1fr;gap:6px;border:1px solid var(--studio-edge,#343740);border-radius:8px;padding:7px 9px}
  #cf57Encoders .cf57-codec strong{grid-column:1/-1;font-size:12px}
  #cf57Encoders .cf57-codec small{color:var(--studio-muted,#a6a6b4);overflow-wrap:anywhere}
  #cf57Encoders [data-state="working"]{color:#48c79a}
  #cf57Encoders [data-state="failed"]{color:#f0a36b}
  #cf57Encoders .cf57-result{min-width:0;display:grid;align-content:start;gap:3px}
  #cf57Encoders .cf57-result details{font-size:11px;color:var(--studio-muted,#a6a6b4)}
  #cf57Encoders .cf57-result summary{cursor:pointer;color:var(--studio-accent,#aaa5ff)}
  #cf57Encoders .cf57-result pre{font:inherit;white-space:pre-wrap;word-break:break-word;margin:4px 0;padding:6px;border-radius:5px;background:var(--studio-bg,#141519)}
  #cf57CacheInfo,#cf58SourceInfo,#cf57EncodingStatus{font-size:12px;color:var(--studio-muted,#a6a6b4);overflow-wrap:anywhere}
  @media(max-width:640px){#cf51Panel button,#cf51Panel input{min-height:44px;font-size:16px}}
  `;document.head.append(styles);
  const footer=document.querySelector('.cf-studio-footer')||document.querySelector('header')||document.body;
  const toggle=document.createElement('button');toggle.id='cf51Toggle';toggle.type='button';toggle.textContent='ClipForge 5.1';toggle.setAttribute('aria-expanded','false');footer.append(toggle);const licenseBadge=document.createElement('button');licenseBadge.id='cfLicenseBadge';licenseBadge.type='button';licenseBadge.hidden=true;footer.insertBefore(licenseBadge,toggle);licenseBadge.onclick=()=>{if(panel.hidden)toggle.click();else $('cf51LicenseSection').scrollIntoView({block:'center'});};
  const updateDock=document.createElement('div');updateDock.id='cfUpdateDock';updateDock.className='cf-update-dock';updateDock.hidden=true;
  const updateToggle=document.createElement('button');updateToggle.id='cfUpdateToggle';updateToggle.type='button';updateToggle.textContent='ClipForge · обновления';updateToggle.setAttribute('aria-expanded','false');updateToggle.setAttribute('aria-controls','cfUpdateBody');updateDock.append(updateToggle);
  const updateBody=document.createElement('div');updateBody.id='cfUpdateBody';updateBody.hidden=true;updateBody.setAttribute('aria-label','Обновления ClipForge');
  updateBody.innerHTML=`<p id="cfSiteUpdateCurrent" aria-live="polite">Установлена … · GitHub …</p>
    <div class="cf-up-actions"><button id="cfSiteCheck" type="button">Проверить</button><button id="cfSiteInstall" type="button" disabled>Обновить</button></div>
    <p id="cfSiteUpdateMessage" role="status" aria-live="polite"></p>
    <label for="cfSiteBackup">Резервные копии</label>
    <div class="cf-up-backups"><select id="cfSiteBackup" aria-label="Резервные копии" disabled><option value="">Нет резервных копий</option></select><button id="cfSiteRollback" type="button" disabled>Откат</button></div>
    <details id="cfSiteAdvanced"><summary>Настройки GitHub</summary><div class="cf-up-advanced">
      <label>Репозиторий<input id="cfSiteRepo" type="url" placeholder="https://github.com/имя/репозиторий" autocomplete="off"></label>
      <label>Ветка<input id="cfSiteBranch" placeholder="main" autocomplete="off"></label>
      <label>Токен GitHub (для приватного репозитория)<input id="cfSiteToken" type="password" autocomplete="new-password" placeholder="Новый токен (необязательно)"></label>
      <span id="cfSiteTokenInfo" class="cf51-storage-note"></span>
      <span id="cfSiteConnection" class="cf51-storage-note"></span>
      <div class="cf-up-actions"><button id="cfSiteSave" type="button">Сохранить</button><button id="cfSiteClearToken" type="button">Удалить новый токен</button></div>
    </div></details>`;updateDock.append(updateBody);footer.append(updateDock);
  const panel=document.createElement('aside');panel.id='cf51Panel';panel.hidden=true;panel.setAttribute('aria-label','ClipForge — версия и подключение');
  panel.innerHTML=`<div class="cf51-row cf51-heading-row"><h3 id="cf51Heading">ClipForge</h3><button type="button" id="cf51Close">Закрыть</button></div>
    <section id="cf51LicenseSection" hidden>
      <strong>Лицензия CLIENT</strong><div id="cf51LicenseInfo" role="status"></div><div id="cfLicenseCountdown" role="status"></div>
      <label>Лицензионный ключ CF-…<input id="cfCloudCode" autocomplete="off" spellcheck="false" type="password" placeholder="Вставьте полученный ключ"></label>
      <div class="cf-license-actions"><button id="cfCloudActivate" class="cf51-primary" type="button">Активировать</button><button id="cfCloudRefresh" type="button">Проверить лицензию</button></div>
      <button id="cfStartTrial" class="cf51-primary" type="button" hidden>Начать пробный период</button><div id="cfLicenseAction" role="status" aria-live="polite"></div>
      <div class="cf-license-actions"><a id="cfStoreLink" hidden target="_blank" rel="noopener noreferrer">Получить лицензию</a><a id="cfRenewLink" hidden target="_blank" rel="noopener noreferrer">Продлить лицензию</a></div>
      <button id="cfCopyLicense" hidden type="button">Копировать сохранённый ключ</button><p class="cf51-storage-note">Один ключ · 1 ПК + 1 Android</p>
      <details><summary>Код компьютера и старая JSON-лицензия</summary><label>Код компьютера<input id="cf51Machine" readonly></label><button id="cf51Copy" type="button">Копировать / выделить код</button><label>Файл лицензии (.json)<input id="cf51LicenseFile" type="file" accept=".json,application/json"></label><button id="cf51Activate" type="button">Импортировать JSON</button></details>
    </section>
    <section id="cf51PhoneSection" hidden><strong>Подключение телефона</strong><div id="cf51PhoneInfo"></div><label>IPv4 Tailscale этого ПК<input id="cf51Host" placeholder="100.x.x.x" inputmode="decimal"></label><label>IPv4 Tailscale телефона<input id="cf51Peer" placeholder="100.x.x.x" inputmode="decimal"></label><div class="cf51-row"><button id="cf51Pair" class="cf51-primary" type="button">Сохранить</button><button id="cf51Unpair" type="button">Отключить</button></div></section>
    <section id="cf51UpdateSection" hidden><strong>Обновления</strong><div id="cf51ReleaseInfo"></div><label>Пакет своей редакции (.zip)<input id="cf51UpdateFile" type="file" accept=".zip,application/zip"></label><button id="cf51Stage" type="button">Проверить пакет</button><button id="cf51Apply" class="cf51-primary" type="button" disabled>Установить при следующем запуске</button><label>HTTPS-каталог подписанных релизов (необязательно)<input id="cf51Feed" type="url" placeholder="https://…/releases/latest/download"></label><button id="cf51SaveFeed" type="button">Сохранить канал автообновления</button></section>
    <section id="cf55Storage" hidden><strong>Папки сохранения</strong>
    <div class="cf51-storage-note">Для новых задач. Уже принятые экспорты сохранятся в прежнюю папку.</div>
    <div id="cf55StorageFields"></div>
    <div class="cf51-row"><button type="button" id="cf55StorageReset">По умолчанию</button><button type="button" id="cf55StorageSave" class="cf51-primary">Сохранить папки</button></div>
    <div id="cf55StorageStatus" role="status" aria-live="polite"></div></section>
    <section id="cf57Encoding" hidden><strong>Кодирование и предпросмотр</strong>
      <div class="cf57-fields"><label>Кодировщик<select id="cf57Encoder"><option value="auto">Автоматически</option><option value="nvenc">NVIDIA NVENC</option><option value="qsv">Intel Quick Sync</option><option value="amf">AMD AMF</option><option value="cpu">Только CPU</option></select></label>
      <label>Качество превью<select id="cf57Preview"><option value="fast">Быстрое</option><option value="balanced">Сбалансированное</option><option value="detail">Детальное</option></select></label></div>
      <div class="cf51-storage-note">Выбор относится к новым задачам. При недоступности GPU используется CPU. Качество итогового видео не зависит от качества превью.</div>
      <label class="cf57-check"><input id="cf57CacheEnabled" type="checkbox"> Сохранять предпросмотр в кеше</label>
      <label>Лимит кеша<select id="cf57CacheLimit"><option value="1">1 ГБ</option><option value="2">2 ГБ</option><option value="4">4 ГБ</option><option value="8">8 ГБ</option></select></label>
      <button id="cf57EncodingSave" class="cf51-primary" type="button">Сохранить настройки кодирования</button>
      <div id="cf57CacheInfo"></div><button id="cf57CacheClear" type="button">Очистить кеш предпросмотра</button>
      <div id="cf58SourceInfo"></div><button id="cf58SourceClear" type="button">Очистить временные исходники</button>
      <div id="cf57Encoders" aria-live="polite"></div>
      <button id="cf57Probe" type="button">Проверить кодировщики</button>
      <div id="cf57EncodingStatus" role="status" aria-live="polite"></div>
    </section>
    <section id="cf56Diagnostics" hidden><div class="cf51-row"><strong>Диагностика задач</strong><button type="button" id="cf56DiagRefresh">Обновить</button></div>
    <div id="cf56DiagStatus" role="status" aria-live="polite"></div></section>
    <div id="cf51Status" role="status" aria-live="polite"></div>`;document.body.append(panel);
  let info=null,busy=false,storageInfo=null,encodingInfo=null;
  const folderLabels={exports:'Готовые видео',downloads:'Видео с YouTube',projects:'Файлы проектов (.cfproj)'};
  const folderFields={};
  for(const [kind,label] of Object.entries(folderLabels)){
    const field=document.createElement('div');field.className='cf55-field';
    const title=document.createElement('label');title.textContent=label;title.htmlFor='cf55Folder-'+kind;
    const input=document.createElement('input');input.id='cf55Folder-'+kind;input.type='text';input.spellcheck=false;input.placeholder='Папка по умолчанию';input.autocomplete='off';
    const pick=document.createElement('button');pick.type='button';pick.textContent='Обзор…';pick.setAttribute('aria-label','Выбрать папку: '+label);
    const status=document.createElement('div');status.className='cf55-folder-info';
    field.append(title,input,pick,status);$('cf55StorageFields').append(field);folderFields[kind]={input,pick,status};
    pick.onclick=task(async()=>{const data=await api('/api/desktop/storage/pick',{kind});if(data.path)input.value=data.path;});
  }
  function showStorage(data){
    storageInfo=data;
    for(const [kind,field] of Object.entries(folderFields)){
      const f=data.folders[kind];field.input.value=f.custom?f.path:'';field.input.placeholder=f.path;field.pick.hidden=!data.native_picker;
      field.status.textContent=f.available?(f.custom?'':'По умолчанию: '+f.path+' · ')+('Свободно: '+(f.free_bytes/1073741824).toFixed(1)+' ГБ'):'Недоступно: '+(f.error||f.path);
    }
  }
  function showEncoderRows(rows){
    const states={working:'Работает',failed:'Ошибка проверки',not_listed:'Нет в FFmpeg',not_present:'Нет оборудования',untested:'Не проверен',ffmpeg_missing:'Нет FFmpeg'};
    const families=[['NVIDIA NVENC','h264_nvenc','hevc_nvenc'],['Intel Quick Sync','h264_qsv','hevc_qsv'],['AMD AMF','h264_amf','hevc_amf'],['CPU','libx264','libx265']];
    const map=new Map((rows||[]).map(r=>[r.name,r]));
    $('cf57Encoders').replaceChildren(...families.map(([label,h264,hevc])=>{
      const row=document.createElement('div');row.className='cf57-codec';
      const name=document.createElement('strong');name.textContent=label;row.append(name);
      for(const [codec,id] of [['H.264',h264],['HEVC',hevc]]){
        const status=map.get(id)||{status:'untested'},box=document.createElement('div'),txt=document.createElement('small');
        box.className='cf57-result';txt.dataset.state=status.status;const label=document.createElement('span');
        label.textContent=states[status.status]||states.untested;txt.append(document.createTextNode(codec+': '),label);
        if(status.cooldown_seconds)txt.append(document.createTextNode(' · автоповтор через '+status.cooldown_seconds+' с'));
        box.append(txt);
        if(status.status==='failed'&&(status.detail||status.reason)){
          const details=document.createElement('details'),summary=document.createElement('summary'),reason=document.createElement('pre');
          summary.textContent='Причина';reason.textContent=status.reason==='timeout'?'FFmpeg не завершил тест за 15 секунд.':status.detail||'Кодировщик недоступен. Повторите проверку.';
          details.append(summary,reason);box.append(details);
        }
        if(status.status==='working'&&Number.isFinite(status.elapsed_ms)&&status.source==='probe'){
          const timing=document.createElement('small');timing.textContent='Тест: '+(status.elapsed_ms/1000).toLocaleString('ru-RU',{maximumFractionDigits:2})+' с';box.append(timing);
        }
        row.append(box);
      }return row;
    }));
  }
  function showCache(c){if(!c)return;$('cf57CacheInfo').textContent=c.unavailable?'Кеш недоступен':('Кеш: '+c.entries+' файлов · '+(c.bytes/1073741824).toFixed(2)+' / '+(c.limit_bytes/1073741824)+' ГБ · попаданий: '+c.hits+(c.invalid?' · повреждённых: '+c.invalid:''));}
  function showSourceCache(c){if(!c)return;$('cf58SourceInfo').textContent=c.available?('Исходники: '+c.entries+' / '+c.max_entries+' · '+(c.bytes/1073741824).toFixed(2)+' / '+(c.limit_bytes/1073741824)+' ГБ · без повторной передачи: '+(c.saved_bytes/1048576).toFixed(1)+' МБ · хранение до '+Math.round(c.ttl_seconds/60)+' мин неактивности'):'Кеш исходников недоступен · обычная загрузка';}
  function showEncoding(data){
    encodingInfo=data;const v=data.values;
    $('cf57Encoder').value=v.encoder;$('cf57Preview').value=v.preview_quality;$('cf57CacheEnabled').checked=v.cache_enabled;$('cf57CacheLimit').value=String(v.cache_gib);
    showEncoderRows(data.encoders);showCache(data.cache);showSourceCache(data.source_cache);$('cf57EncodingSave').disabled=false;$('cf57Encoding').hidden=false;
  }
  async function refreshEncoding(){
    $('cf57Encoding').hidden=false;
    try{showEncoding(await api('/api/desktop/encoding'));$('cf57EncodingStatus').textContent='';}
    catch(e){$('cf57EncodingStatus').textContent=e.message;$('cf57EncodingSave').disabled=true;}
  }
  $('cf57EncodingSave').onclick=task(async()=>{if(!encodingInfo)throw Error('Обновите панель');showEncoding(await api('/api/desktop/encoding',{revision:encodingInfo.revision,values:{encoder:$('cf57Encoder').value,preview_quality:$('cf57Preview').value,cache_enabled:$('cf57CacheEnabled').checked,cache_gib:Number($('cf57CacheLimit').value)}}));$('cf57EncodingStatus').textContent='Настройки сохранены';});
  $('cf57CacheClear').onclick=task(async()=>{if(!confirm('Очистить только созданные превью? Исходники, проекты и экспорт останутся.'))return;const d=await api('/api/desktop/encoding/clear',{confirmed:true});showCache(d.cache);$('cf57EncodingStatus').textContent='Удалено: '+d.removed+(d.failed?' · не удалось удалить: '+d.failed:'');});
  $('cf58SourceClear').onclick=task(async()=>{if(!confirm('Удалить только временные исходники? Уже принятые задания, проекты и готовые видео останутся.'))return;const d=await api('/api/desktop/encoding/clear-sources',{confirmed:true});showSourceCache(d.source_cache);$('cf57EncodingStatus').textContent='Удалено исходников: '+d.removed+(d.failed?' · не удалось: '+d.failed:'');});
  $('cf57Probe').onclick=task(async()=>{if(!confirm('Проверить H.264 и HEVC на 30 тестовых кадрах 720p? Закончите активные задачи перед проверкой.'))return;const b=$('cf57Probe');b.disabled=true;$('cf57EncodingStatus').textContent='Проверяем кодировщики…';
    try{const d=await api('/api/desktop/encoding/probe',{confirmed:true});showEncoderRows(d.encoders);$('cf57EncodingStatus').textContent='Проверка завершена. Отсутствующее оборудование пропущено. Это не тест скорости экспорта.';}
    catch(e){$('cf57EncodingStatus').textContent=e.message;}finally{b.disabled=false;}
  });
  async function refreshDiagnostics(){
    $('cf56Diagnostics').hidden=false;
    try{
      const d=await api('/api/desktop/diagnostics'),q=d.youtube;
      const lines=['YouTube: очередь '+q.queued+' · активно '+q.running+' · готово '+q.done+' · ошибки '+q.error,
        'Ожидают сохранения: '+q.retained+' · '+(q.ready_bytes/1073741824).toFixed(2)+' ГБ',
        'Кодирование: '+(d.codec.active?'занято':'свободно')+' · '+d.codec.waiting+' в очереди',
        'Свободно на диске временных файлов: '+(d.free_bytes===null?'—':(d.free_bytes/1073741824).toFixed(1)+' ГБ')];
      if(q.corrupt)lines.push('Не удалось восстановить записей: '+q.corrupt);
      $('cf56DiagStatus').replaceChildren(...lines.map(t=>{const node=document.createElement('div');node.textContent=t;return node;}));
    }catch(e){$('cf56DiagStatus').textContent=e.message;}
  }
  $('cf56DiagRefresh').onclick=task(refreshDiagnostics);
  async function refreshStorage(){
    try{showStorage(await api('/api/desktop/storage'));$('cf55StorageSave').disabled=false;$('cf55Storage').hidden=false;$('cf55StorageStatus').textContent='';}
    catch(e){$('cf55Storage').hidden=false;$('cf55StorageStatus').textContent=e.message;$('cf55StorageSave').disabled=true;}
  }
  $('cf55StorageReset').onclick=()=>{for(const f of Object.values(folderFields))f.input.value='';$('cf55StorageStatus').textContent='Нажмите «Сохранить папки», чтобы применить.';};
  $('cf55StorageSave').onclick=task(async()=>{if(!storageInfo)throw Error('Сначала обновите настройки');const paths=Object.fromEntries(Object.entries(folderFields).map(([key,f])=>[key,f.input.value.trim()]));showStorage(await api('/api/desktop/storage',{revision:storageInfo.revision,paths}));$('cf55StorageStatus').textContent='Папки сохранены';});

  async function api(path,body,raw=false){
    const response=await fetch(path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':raw?'application/zip':'application/json'},body:raw?body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw Error(data.error||('HTTP '+response.status));return data;
  }
  const msg=s=>$('cf51Status').textContent=s;
  let licenseBusy=false,licenseActionBusy=false,noticeMemory={};
  function licenseLinks(){
    const purchase=$('cfStoreLink'),renew=$('cfRenewLink');purchase.hidden=renew.hidden=true;
    try{const u=new URL(info.store_url);if(info.edition==='CLIENT'&&u.protocol==='https:'&&!u.username&&!u.password){purchase.href=u.origin+'/#plans';renew.href=u.origin+'/#renewal';purchase.hidden=renew.hidden=false}}catch{}
  }
  function renderLicense(l){
    if(l?.edition!=='CLIENT'||!local)return;
    const known=l.source==='cloud'?(l.active?l.license_expires:l.last_known_expires):null,days=licenseDaysLeft(known);
    $('cf51Machine').value=l.machine||'';$('cf51LicenseInfo').textContent=l.active?formatLicense(l):(l.error||'Не активирована');
    const countdown=$('cfLicenseCountdown');countdown.dataset.warn=String(days!==null&&days<=7);
    countdown.textContent=days===null?'':l.active?(days===0?'Срок истёк':'Осталось дней: '+days):'Последний подтверждённый срок: '+new Date(known*1000).toLocaleString();
    $('cfCopyLicense').hidden=!l.has_cloud_code;$('cfStartTrial').hidden=!!l.active;
    licenseBadge.hidden=false;licenseBadge.dataset.warn=String(!l.active||days!==null&&days<=7);
    licenseBadge.textContent=l.active?(days===null?'Лицензия активна':'Лицензия · '+days+' дн.'):days===0?'Лицензия · срок истёк':'Лицензия · проверить';
    const tier=licenseReminderTier(days);
    if(tier!==null&&(l.active||days===0)&&l.license_id&&window.cf44Notify){
      const key=l.license_id+':'+known;let state=noticeMemory;
      try{state=JSON.parse(localStorage.getItem('cf642-license-reminders')||'{}')||{}}catch{}
      if(state.key!==key||typeof state.tier!=='number'||tier<state.tier){
        window.cf44Notify(tier===0?'Последний подтверждённый срок лицензии истёк. Откройте настройки для продления.':'Лицензия CLIENT: осталось '+days+' дн. Продлите её в настройках.','info');
        noticeMemory={key,tier};try{localStorage.setItem('cf642-license-reminders',JSON.stringify(noticeMemory))}catch{}
      }
    }
  }
  async function pollLicense(){if(!local||info?.edition!=='CLIENT'||licenseBusy||licenseActionBusy)return;licenseBusy=true;try{licenseLinks();renderLicense(await api('/api/license/status'));}catch{}finally{licenseBusy=false;}}
  setInterval(pollLicense,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollLicense()});
  async function refresh(){
    info=await api('/api/edition');licenseLinks();
    toggle.textContent='ClipForge '+info.edition+' '+info.version;$('cf51Heading').textContent=toggle.textContent;
    if(!local){msg(info.licensed===false?'Активируйте CLIENT на компьютере.':'Подключено к компьютеру');return;}
    if(info.site){
      toggle.textContent='Настройки · '+info.version;$('cf51Heading').textContent='Настройки студии';
      $('cf51PhoneSection').hidden=false;$('cf51UpdateSection').hidden=true;
      $('cf51LicenseSection').hidden=info.edition!=='CLIENT';
      if(info.edition==='CLIENT'){try{renderLicense(await api('/api/license/status'));}catch(e){$('cf51LicenseInfo').textContent='Не удалось получить статус: '+e.message;}}
      await Promise.all([refreshStorage(),refreshDiagnostics(),refreshEncoding()]);
      const phone=await api('/api/connection/status');
      $('cf51Host').value=phone.host;$('cf51Peer').value=phone.peer;
      $('cf51PhoneInfo').textContent=phone.active?'● Tailscale подключён':(phone.host?'Нужен перезапуск':'Телефон в локальной сети подключается как раньше');
      msg('Настройки студии');
      return;
    }
    $('cf51PhoneSection').hidden=$('cf51UpdateSection').hidden=false;
    await Promise.all([refreshStorage(),refreshDiagnostics(),refreshEncoding()]);
    $('cf51LicenseSection').hidden=info.edition!=='CLIENT';
    const [phone,release,license]=await Promise.all([api('/api/connection/status'),api('/api/release/status'),api('/api/license/status')]);
    $('cf51Host').value=phone.host;$('cf51Peer').value=phone.peer;
    $('cf51PhoneInfo').textContent=(phone.active?'● Подключение разрешено: ':phone.host?'○ Нужен перезапуск: ':'○ Не подключено')+(phone.host?'http://'+phone.host+':'+phone.port:'')+(phone.error?' · '+phone.error:'');
    $('cf51ReleaseInfo').textContent=release.pending?'Проверен пакет '+release.pending+(release.busy?' · Есть активные задачи':''): 'Установлена версия '+release.version;
    $('cf51Apply').disabled=!release.pending||release.busy;$('cf51Feed').value=release.feed||'';
    renderLicense(license);
  }
  function task(fn){return async()=>{if(busy)return;busy=true;try{await fn();}catch(e){msg(e.message||String(e));}finally{busy=false;}}}
  let siteCandidate=null,siteStatus=null,sitePolling=false,siteBusy=false,siteTouched=false;
  const siteMsg=(text,error=false)=>{const el=$('cfSiteUpdateMessage');el.textContent=text;el.dataset.error=String(error);};
  function renderSiteState(){
    const localVersion=siteStatus?.local||info?.version||'…';
    const remote=siteCandidate?.version||'…';
    $('cfSiteUpdateCurrent').textContent='Установлена '+localVersion+' · GitHub '+remote+(siteStatus?.busy&&!sitePolling?' · Есть активные задачи':'');
    updateToggle.textContent='ClipForge v'+localVersion+' · обновления';
    updateToggle.dataset.available=String(!!siteCandidate?.available);
  }
  function siteTask(fn){return async(...args)=>{
    if(siteBusy||sitePolling)return;
    siteBusy=true;updateSiteButtons();
    try{return await fn(...args);}catch(e){siteMsg(e.message||String(e),true);}
    finally{siteBusy=false;updateSiteButtons();}
  };}
  function openUpdater(){
    closePanel();updateBody.hidden=false;updateToggle.setAttribute('aria-expanded','true');
  }
  function closeUpdater(){updateBody.hidden=true;updateToggle.setAttribute('aria-expanded','false');}
  async function siteAction(body){
    const status=await api('/api/update/status');
    const response=await fetch('/api/update/action',{method:'POST',headers:{'Content-Type':'application/json','X-CF-Nonce':status.nonce},body:JSON.stringify(body)});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||('HTTP '+response.status));
    return {result,nonce:status.nonce};
  }
  function updateSiteButtons(){
    const working=siteBusy||sitePolling||['working','restart'].includes(siteStatus?.state);
    $('cfSiteSave').disabled=working;$('cfSiteClearToken').disabled=working;$('cfSiteCheck').disabled=working;
    $('cfSiteInstall').disabled=working||!!siteStatus?.busy||!siteCandidate?.available;
    $('cfSiteBackup').disabled=working||!(siteStatus?.backups||[]).length;
    $('cfSiteRollback').disabled=working||!!siteStatus?.busy||!$('cfSiteBackup').value;
    for(const id of ['cfSiteRepo','cfSiteBranch','cfSiteToken'])$(id).disabled=working;
  }
  function backupLabel(b){
    const m=String(b.id).match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
    return b.version+(m?' · '+m[3]+'.'+m[2]+'.'+m[1]+' '+m[4]+':'+m[5]:'');
  }
  async function refreshSiteUpdate(loadInputs=false){
    const r=await api('/api/update/status');siteStatus=r;
    if(loadInputs){$('cfSiteRepo').value=r.repo?.repo||'';$('cfSiteBranch').value=r.repo?.branch||'';}
    $('cfSiteTokenInfo').textContent=r.token_saved?'Подключение сохранено. Новый токен не нужен.':'Для приватного репозитория нужен токен с правом Contents: Read-only.';
    $('cfSiteConnection').textContent=r.credential_source==='legacy'?'Прежнее подключение GitHub найдено':r.token_saved?'Подключение GitHub сохранено':'Токен GitHub не сохранён';
    const sel=$('cfSiteBackup'),selected=sel.value,backups=r.backups||[];
    sel.replaceChildren(...(backups.length?backups.map(b=>new Option(backupLabel(b),b.id)):[new Option('Нет резервных копий','')]));
    sel.value=backups.some(b=>b.id===selected)?selected:(backups[0]?.id||'');
    if(r.state==='error')siteMsg(r.message||'Ошибка обновления',true);
    else if(['working','restart'].includes(r.state))siteMsg(r.message||'Выполняется обновление');
    renderSiteState();updateSiteButtons();return r;
  }
  async function checkSite(automatic=false){
    siteCandidate=null;renderSiteState();updateSiteButtons();siteMsg('Проверяем GitHub…');
    await refreshSiteUpdate(automatic);
    const r=await api('/api/update/check');siteCandidate=r;renderSiteState();
    await refreshSiteUpdate();
    siteMsg(r.available?'Доступно обновление':'Обновлений нет');
    if(automatic&&r.available&&!siteTouched&&panel.hidden)openUpdater();
  }
  async function saveSite(clear=false){
    await siteAction({action:'configure',repo:$('cfSiteRepo').value.trim(),branch:$('cfSiteBranch').value.trim(),token:clear?'':$('cfSiteToken').value.trim(),clear_token:clear});
    $('cfSiteToken').value='';siteCandidate=null;await refreshSiteUpdate(true);
    siteMsg(clear?'Токен удалён':'Репозиторий сохранён. Нажмите «Проверить».');
  }
  $('cfSiteSave').onclick=siteTask(()=>saveSite(false));
  $('cfSiteClearToken').onclick=siteTask(()=>saveSite(true));
  $('cfSiteBackup').onchange=updateSiteButtons;
  for(const id of ['cfSiteRepo','cfSiteBranch'])$(id).oninput=()=>{siteCandidate=null;renderSiteState();updateSiteButtons();};
  $('cfSiteCheck').onclick=siteTask(()=>checkSite(false));
  updateToggle.onclick=()=>{
    siteTouched=true;
    if(!updateBody.hidden){closeUpdater();return;}
    openUpdater();
    if(!siteBusy&&!sitePolling)siteTask(async()=>{await refreshSiteUpdate(true);})();
  };
  async function waitSite(oldNonce){
    sitePolling=true;updateSiteButtons();
    const start=Date.now();
    try{
      while(Date.now()-start<240000){
        await new Promise(r=>setTimeout(r,1500));
        try{
          const r=await refreshSiteUpdate();
          if(['working','restart'].includes(r.state)){siteMsg(r.message);continue;}
          if(r.nonce&&r.nonce!==oldNonce){
            siteMsg(r.last?.message||'Сервер перезапущен. Обновляем страницу…');
            setTimeout(()=>location.reload(),1400);return;
          }
          if(r.state==='error'){siteMsg(r.message||'Ошибка обновления',true);return;}
        }catch(_){siteMsg('Сервер перезапускается, ждём подключения…');}
      }
      siteMsg('Проверка ещё не завершена. Откройте сайт заново через минуту.',true);
    }finally{sitePolling=false;updateSiteButtons();}
  }
  $('cfSiteInstall').onclick=siteTask(async()=>{
    if(!siteCandidate?.available)return;
    if(!confirm('Установить '+siteCandidate.version+' из '+siteCandidate.repo+'? Сайт перезапустится. Перед этим сохраните монтаж.'))return;
    const action=await siteAction({action:'install',version:siteCandidate.version,commit:siteCandidate.commit,confirmed:true});
    siteCandidate=null;siteMsg('Загрузка проверенного пакета…');await waitSite(action.nonce);
  });
  $('cfSiteRollback').onclick=siteTask(async()=>{
    const name=$('cfSiteBackup').value;if(!name||!confirm('Восстановить выбранную резервную версию сайта?'))return;
    const action=await siteAction({action:'rollback',name,confirmed:true});siteCandidate=null;siteMsg('Восстановление…');await waitSite(action.nonce);
  });
  function closePanel(){panel.hidden=true;toggle.setAttribute('aria-expanded','false');}
  toggle.onclick=task(async()=>{
    if(!panel.hidden){closePanel();return;}
    closeUpdater();panel.hidden=false;for(const section of panel.querySelectorAll(':scope > section'))section.hidden=true;
    toggle.setAttribute('aria-expanded','true');panel.scrollTop=0;msg('');await refresh();
  });
  document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!updateBody.hidden){siteTouched=true;closeUpdater();updateToggle.focus();}else if(!panel.hidden){closePanel();toggle.focus();}});
  $('cf51Close').onclick=()=>{closePanel();toggle.focus();};
  function licenseAction(fn){return async()=>{
    if(licenseActionBusy)return;licenseActionBusy=true;
    const result=$('cfLicenseAction');result.textContent='Проверяем…';result.dataset.error='false';
    const buttons=['cfCloudActivate','cfCloudRefresh','cfCopyLicense','cf51Activate','cfStartTrial'].map($);buttons.forEach(b=>b.disabled=true);
    try{result.textContent=await fn();}catch(e){result.textContent=e.message||'Не удалось выполнить действие';result.dataset.error='true';}
    finally{buttons.forEach(b=>b.disabled=false);licenseActionBusy=false;}
  };}
  $('cf51Copy').onclick=()=>{$('cf51Machine').focus();$('cf51Machine').select();try{document.execCommand('copy');}catch(_){}};
  $('cf51Activate').onclick=licenseAction(async()=>{const f=$('cf51LicenseFile').files[0];if(!f||f.size>65536)throw Error('Выберите файл лицензии');const result=await api('/api/license/activate',JSON.parse(await f.text()));renderLicense(result);if(!result.active)throw Error(result.error||'Лицензия не активирована');await refresh().catch(()=>{});return 'Лицензия принята';});
  $('cfCloudActivate').onclick=licenseAction(async()=>{const code=$('cfCloudCode').value.trim();if(!/^CF-[0-9a-f]{64}$/i.test(code))throw Error('Вставьте полный ключ CF-… (64 символа после CF-)');const result=await api('/api/license/cloud/activate',{code});renderLicense(result);if(!result.active)throw Error(result.error||'Лицензия не активирована');$('cfCloudCode').value='';await refresh().catch(()=>{});return 'Лицензия активирована';});
  $('cfStartTrial').onclick=licenseAction(async()=>{if(!confirm('Начать бесплатный пробный период? Срок начнётся сейчас.'))return '';const result=await api('/api/license/cloud/trial',{});renderLicense(result);await refresh().catch(()=>{});return 'Пробный период активирован';});
  $('cfCloudRefresh').onclick=licenseAction(async()=>{try{const result=await api('/api/license/cloud/refresh',{});renderLicense(result);if(!result.active)throw Error(result.error||'Лицензия не активирована');await refresh().catch(()=>{});return 'Лицензия проверена';}catch(e){try{renderLicense(await api('/api/license/status'));}catch(_){}throw e;}});
  $('cfCopyLicense').onclick=licenseAction(async()=>{if(!confirm('Скопировать личный ключ в буфер обмена Windows? Не передавайте его другим.'))return '';await api('/api/license/cloud/copy',{confirm:true});return 'Ключ скопирован. Вставьте его на странице продления.';});
  $('cfCloudCode').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('cfCloudActivate').click();}});
  const setPhone=async clear=>{await api('/api/connection/config',{host:clear?'':$('cf51Host').value,peer:clear?'':$('cf51Peer').value});await refresh();msg('Сохранено. Перезапустите ClipForge через трей.');};
  $('cf51Pair').onclick=task(()=>setPhone(false));$('cf51Unpair').onclick=task(()=>setPhone(true));
  $('cf51Stage').onclick=task(async()=>{const f=$('cf51UpdateFile').files[0];if(!f||f.size>100*1024*1024)throw Error('Выберите пакет до 100 МБ');msg('Проверяется подпись…');await api('/api/release/stage',f,true);await refresh();msg('Подпись и файлы проверены');});
  $('cf51Apply').onclick=task(async()=>{if(!confirm('ClipForge остановится. Откройте ClipForge.exe снова для установки. Продолжить?'))return;await api('/api/release/apply',{});msg('Сервер остановлен. Откройте ClipForge.exe.');});
  $('cf51SaveFeed').onclick=task(async()=>{await api('/api/release/feed',{url:$('cf51Feed').value});msg('Канал сохранён. Проверка при следующем запуске.');});
  setInterval(async()=>{
    if(!local)return;
    try{
      if(info?.site){
        if(!updateBody.hidden&&!siteBusy&&!sitePolling)await refreshSiteUpdate();
        return;
      }
      if(panel.hidden||busy||!info)return;
      const r=await api('/api/release/status');$('cf51Apply').disabled=!r.pending||r.busy;$('cf51ReleaseInfo').textContent=r.pending?'Проверен пакет '+r.pending+(r.busy?' · Есть активные задачи':''):'Установлена версия '+r.version;
    }catch(_){}
  },2500);
  // Just like 4.8.8, check once on entry and open the small dock only when an update exists.
  api('/api/edition').then(x=>{
    info=x;toggle.textContent=x.site?'Настройки · '+x.version:'ClipForge '+x.edition+' '+x.version;
    if(x.site&&local){updateDock.hidden=false;renderSiteState();siteTask(()=>checkSite(true))();}
    if(x.edition==='CLIENT'&&local){pollLicense();}
    if(x.edition==='CLIENT'&&!x.licensed&&local){panel.hidden=false;toggle.setAttribute('aria-expanded','true');refresh().catch(e=>msg(e.message));}
  }).catch(()=>{});

})();
