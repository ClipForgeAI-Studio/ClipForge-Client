"""Offline release and entitlement signatures; no private key in installed app."""
import base64, hashlib, json, os, re, tempfile, time, zipfile, shutil, uuid, socket, stat
from pathlib import Path
ROOT=Path(__file__).resolve().parent
MAX_ZIP=100*1024*1024
MANAGED={'server.py','index.html','editor.js','pro.js','batch.js','themes.js','presets.js','auto_scan.py','upgrade.py','updater.py','export_engine.py','release_security.py','edition_ui.js','desktop_alpha.py','version.json','codec_policy.py','source_pool.py'}
OWNER_ASSETS={'assets/normal.mp4','assets/newyear.mp4','assets/old.mp4','assets/sponsor_mask.npy','assets/sponsor.webp','assets/tiktok.png','assets/moki.png','assets/social.mp4'}
PORTABLE_APP_FILES=MANAGED|{'ClipForge.exe','owner-env.json','edition_config.py','ПРОЧТИ_ПЕРЕД_ЗАПУСКОМ.txt'}
BUILDER_FILES=PORTABLE_APP_FILES|{'BUILD_PORTABLE.bat','build_portable.py'}
RUNTIME_META={'build-info.json','tailwind.local.js'}
MANIFEST_NAME='runtime-manifest.json'

def hash_file(path):
    with Path(path).open('rb') as f:
        h=hashlib.sha256()
        for part in iter(lambda:f.read(1024*1024),b''):h.update(part)
        return h.hexdigest()

def safe_local(path,allow_missing=False):
    # Check every existing ancestor, including Windows junctions/reparse points.
    p=Path(os.path.abspath(path))
    for item in [*reversed(p.parents),p]:
        try:s=item.lstat()
        except FileNotFoundError:
            if allow_missing:continue
            raise
        if stat.S_ISLNK(s.st_mode) or getattr(s,'st_file_attributes',0)&0x400:
            raise ValueError('Ссылка или точка перенаправления недопустима: '+item.name)
    return p

def checked_file(path):
    p=safe_local(path)
    if not stat.S_ISREG(p.stat().st_mode):raise ValueError('Ожидался обычный файл: '+p.name)
    return p

def portable_inventory(root,edition):
    # Exactly the files Inno Setup will package; user profile and logs never enter.
    root=safe_local(root);files={}
    def add(p):
        p=checked_file(p);name=p.relative_to(root).as_posix()
        files[name]={'size':p.stat().st_size,'sha256':hash_file(p)}
    for name in sorted(PORTABLE_APP_FILES|{'build-info.json'}):add(root/name)
    if (root/'tailwind.local.js').exists():add(root/'tailwind.local.js')
    for directory in ('assets','runtime'):
        folder=safe_local(root/directory)
        if not folder.is_dir():raise ValueError('Нет папки '+directory)
        for base,dirs,names in os.walk(folder,followlinks=False):
            for name in dirs[:]:
                safe_local(Path(base)/name)
                if directory=='runtime' and name=='__pycache__':dirs.remove(name)
            for name in names:
                p=Path(base)/name
                safe_local(p)
                if directory=='runtime' and p.suffix.lower() in ('.pyc','.log'):continue
                add(p)
    assets={n for n in files if n.startswith('assets/')}
    if assets!=(OWNER_ASSETS if edition=='OWNER' else {'assets/README.txt'}):
        raise ValueError('Неверный набор ресурсов редакции')
    if not {'runtime/python.exe','runtime/tools/ffmpeg.exe'}<=files.keys():
        raise ValueError('Неполный runtime')
    return dict(sorted(files.items()))

def write_runtime_manifest(root,edition,ver):
    root=Path(root)
    data={'schema':1,'edition':edition,'version':ver,'files':portable_inventory(root,edition)}
    atomic(root/MANIFEST_NAME,canonical(data))
    return data

def verify_runtime_manifest(root,edition,ver):
    root=safe_local(root)
    recorded=json.loads(checked_file(root/MANIFEST_NAME).read_text('utf8'))
    if recorded.get('schema')!=1 or recorded.get('edition')!=edition or recorded.get('version')!=ver:
        raise ValueError('Не совпадает манифест runtime')
    actual=portable_inventory(root,edition)
    if recorded.get('files')!=actual:
        raise ValueError('Содержимое runtime изменилось после проверки')
    return recorded

def canonical(data):return json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode('utf-8')
def signed(claims,key):return {'claims':claims,'signature':base64.b64encode(key.sign(canonical(claims))).decode('ascii')}
def verify(envelope,public):
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    if not isinstance(envelope,dict) or set(envelope)!={'claims','signature'} or not isinstance(envelope['claims'],dict):raise ValueError('Некорректная подпись')
    try:Ed25519PublicKey.from_public_bytes(bytes.fromhex(public)).verify(base64.b64decode(envelope['signature'],validate=True),canonical(envelope['claims']))
    except Exception as e:raise ValueError('Цифровая подпись недействительна') from e
    return envelope['claims']
def version(v):
    if not isinstance(v,str) or not re.fullmatch(r'\d{1,4}\.\d{1,4}\.\d{1,4}',v):raise ValueError('Некорректная версия')
    return tuple(map(int,v.split('.')))
def identity():
    from edition_config import EDITION, PUBLIC_KEY
    return EDITION,PUBLIC_KEY,json.loads((ROOT/'version.json').read_text(encoding='utf8'))['version']
def machine_id():
    if os.name=='nt':
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,r'SOFTWARE\Microsoft\Cryptography',0,winreg.KEY_READ|winreg.KEY_WOW64_64KEY) as k:
            raw=winreg.QueryValueEx(k,'MachineGuid')[0]
    else:
        p=Path('/etc/machine-id');raw=p.read_text().strip() if p.is_file() else str(uuid.getnode())
    return hashlib.sha256(('ClipForge-5.1:'+raw).encode()).hexdigest()[:32]
def atomic(path,data):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        tmp=Path(f.name);f.write(data);f.flush();os.fsync(f.fileno())
    try:os.replace(tmp,path)
    finally:tmp.unlink(missing_ok=True)
def check_license(doc,public,machine,now=None):
    c=verify(doc,public);now=int(time.time()) if now is None else now
    if c.get('type')!='license' or c.get('edition')!='CLIENT' or c.get('schema')!=1:raise ValueError('Лицензия не для CLIENT')
    if c.get('machine')!=machine:raise ValueError('Лицензия выдана для другого ПК')
    if type(c.get('issued')) is not int or type(c.get('expires')) is not int or not c['issued']<=now<c['expires']:raise ValueError('Лицензия просрочена или ещё не действует')
    if not isinstance(c.get('customer'),str) or not isinstance(c.get('id'),str):raise ValueError('Некорректная лицензия')
    return c
def license_status(profile):
    edition,public,_=identity()
    if edition=='OWNER':return {'edition':edition,'active':True}
    machine=''
    try:
        c=_cloud_claims(profile)
        return {'edition':edition,'active':True,'machine':machine_id(),'customer':c['customer'],'expires':c['expires'],'license_expires':c.get('license_expires'),'license_id':c['id'],'has_cloud_code':_cloud_code_path(profile).is_file(),'source':'cloud'}
    except Exception:pass
    if _cloud_code_path(profile).is_file():
        status={'edition':edition,'active':False,'source':'cloud','has_cloud_code':True,'error':'Требуется онлайн-проверка лицензии CLIENT'}
        try:status['machine']=machine_id()
        except Exception:status['machine']=''
        last=_last_cloud_term(profile)
        if last:
            status.update(last_known_expires=last['license_expires'],license_id=last['id'])
            if last['license_expires']<=int(time.time()):status['error']='Последний подтверждённый срок лицензии истёк. Продлите или проверьте ключ.'
        return status
    try:
        machine=machine_id()
        c=check_license(json.loads((profile/'license.json').read_text('utf8')),public,machine)
        return {'edition':edition,'active':True,'machine':machine,'customer':c['customer'],'expires':c['expires']}
    except Exception as e:
        return {'edition':edition,'active':False,'machine':machine,'error':'Лицензия не активирована. Введите ключ CF-…' if isinstance(e,OSError) else str(e)}
def activate(profile,doc):
    edition,public,_=identity()
    if edition!='CLIENT':raise ValueError('OWNER не требует лицензии')
    check_license(doc,public,machine_id())
    atomic(profile/'license.json',canonical(doc))
    return license_status(profile)
def allowed(name,edition):
    return name in MANAGED or (edition=='OWNER' and name in OWNER_ASSETS)
def inspect_update(path,edition,public,current):
    with zipfile.ZipFile(path) as z:
        names=z.namelist()
        if len(names)!=len(set(x.casefold() for x in names)) or len(names)>128 or sum(x.file_size for x in z.infolist())>MAX_ZIP:raise ValueError('Недопустимый размер или структура пакета')
        if 'manifest.json' not in names:raise ValueError('Нет манифеста')
        c=verify(json.loads(z.read('manifest.json')),public)
        if c.get('type')!='update' or c.get('schema')!=1 or c.get('edition')!=edition:raise ValueError('Пакет другой редакции')
        if version(c['version'])<=version(current):raise ValueError('Пакет не новее установленной версии')
        files=c.get('files')
        if not isinstance(files,dict) or not MANAGED.issubset(files) or set(names)!={'manifest.json',*('payload/'+x for x in files)}:raise ValueError('Неполный пакет')
        for name,digest in files.items():
            if not allowed(name,edition):raise ValueError('Файл не разрешён: '+name)
            raw=z.read('payload/'+name)
            if hashlib.sha256(raw).hexdigest()!=digest:raise ValueError('Файл не прошёл проверку: '+name)
            if name.endswith('.py'):
                try:compile(raw,name,'exec')
                except SyntaxError as e:raise ValueError('Несовместимый Python-код в пакете: '+name) from e
        v=json.loads(z.read('payload/version.json'))
        if v.get('version')!=c['version'] or v.get('edition')!=edition or v.get('engine')!='4.9.4':
            raise ValueError('Версия или редакция файла не совпадает')
        return c
def stage(profile,path):
    ed,pub,ver=identity(); c=inspect_update(path,ed,pub,ver)
    atomic(profile/'updates'/'pending.zip',Path(path).read_bytes())
    return {'version':c['version'],'edition':ed}
def recover(root,profile):
    """Interrupted commit: restore original files before any new launch."""
    folder=profile/'updates';journal=folder/'transaction.json';backup=folder/'rollback'
    if not journal.exists():return
    from edition_config import EDITION
    info=json.loads(checked_file(journal).read_text('utf8'))
    if not isinstance(info,dict) or not info or any(not allowed(name,EDITION) or type(existed)!=bool for name,existed in info.items()):
        raise ValueError('Некорректный журнал восстановления')
    # Validate all paths and backup presence before restoring any file.
    for name,existed in info.items():
        safe_local(root/name,allow_missing=True)
        if existed:checked_file(backup/name)
    for name,existed in info.items():
        target=root/name
        if existed:atomic(target,(backup/name).read_bytes())
        else:target.unlink(missing_ok=True)
    shutil.rmtree(root/'__pycache__',ignore_errors=True)
    journal.unlink()
def apply_pending(root,profile):
    folder=profile/'updates';pending=folder/'pending.zip';backup=folder/'rollback';journal=folder/'transaction.json'
    recover(root,profile)
    if not pending.exists():return None
    ed,pub,ver=identity()
    # A crash immediately after commit may leave the already-applied archive.
    with zipfile.ZipFile(pending) as z:
        m=verify(json.loads(z.read('manifest.json')),pub)
    if m.get('edition')==ed and version(m['version'])==version(ver):
        pending.unlink();return None
    c=inspect_update(pending,ed,pub,ver)
    # Reject redirected application paths before altering backups or originals.
    for name in c['files']:
        target=safe_local(root/name,allow_missing=True)
        if target.exists():checked_file(target)
    safe_local(backup,allow_missing=True)
    if backup.exists():shutil.rmtree(backup)
    # Save every original before writing the transaction marker.
    info={}
    for name in c['files']:
        target=root/name;info[name]=target.is_file()
        if info[name]:
            dest=backup/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(target,dest)
    atomic(journal,canonical(info))
    try:
        with zipfile.ZipFile(pending) as z:
            for name in sorted(c['files'],key=lambda x:x=='version.json'):
                atomic(root/name,z.read('payload/'+name))
        shutil.rmtree(root/'__pycache__',ignore_errors=True)
    except Exception:
        recover(root,profile);raise
    # Keep the transaction open until the updated server has answered its identity probe.
    return c['version']

def complete_pending(profile):
    folder=profile/'updates'
    (folder/'transaction.json').unlink(missing_ok=True)
    (folder/'pending.zip').unlink(missing_ok=True)

def pending_status(profile):
    path=profile/'updates'/'pending.zip'
    if not path.is_file():return None
    try:
        ed,pub,ver=identity();return inspect_update(path,ed,pub,ver)['version']
    except Exception:return None

def download_feed(profile,base):
    """Explicitly configured HTTPS release feed, signed manifest and exact payload digest."""
    import urllib.request
    from urllib.parse import urlsplit
    base=base.strip().rstrip('/')
    u=urlsplit(base)
    if u.scheme!='https' or not u.hostname or u.username or u.password or u.query or u.fragment:raise ValueError('Нужен HTTPS-адрес каталога релизов')
    class HTTPSOnly(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,req,fp,code,msg,headers,newurl):
            if urlsplit(newurl).scheme!='https':raise ValueError('Небезопасное перенаправление')
            return super().redirect_request(req,fp,code,msg,headers,newurl)
    opener=urllib.request.build_opener(HTTPSOnly())
    deadline=time.monotonic()+90
    def get(name,limit):
        with opener.open(base+'/'+name,timeout=12) as response:
            chunks=[];size=0
            while True:
                if time.monotonic()>deadline:raise TimeoutError('Таймаут загрузки обновления')
                chunk=response.read(65536)
                if not chunk:break
                size+=len(chunk)
                if size>limit:raise ValueError('Слишком большой файл обновления')
                chunks.append(chunk)
            return b''.join(chunks)
    ed,pub,ver=identity()
    c=verify(json.loads(get(ed+'-latest.json',65536)),pub)
    if c.get('type')!='feed' or c.get('schema')!=1 or c.get('edition')!=ed:raise ValueError('Неверный канал обновлений')
    if version(c['version'])<=version(ver):return None
    name=f"ClipForge_{ed}_{c['version']}_update.zip"
    if c['file']!=name:raise ValueError('Неверное имя пакета')
    data=get(name,MAX_ZIP)
    if hashlib.sha256(data).hexdigest()!=c['sha256']:raise ValueError('Контрольная сумма не совпадает')
    folder=profile/'updates';folder.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=folder,delete=False) as f:
        tmp=Path(f.name);f.write(data)
    try:return stage(profile,tmp)
    finally:tmp.unlink(missing_ok=True)

# Cloud licensing is strictly separate from legacy offline signed files.
# The CLIENT build pins the HTTPS origin and Ed25519 public key; clients get no signing secret.
import threading as _threading
_cloud_lock=_threading.RLock()
def cloud_config():
    import edition_config as c
    from urllib.parse import urlsplit
    url=getattr(c,'CLOUD_URL','').rstrip('/')
    key=getattr(c,'CLOUD_PUBLIC_KEY','')
    u=urlsplit(url)
    if c.EDITION!='CLIENT' or u.scheme!='https' or not u.hostname or u.path or u.query or u.fragment or u.username or u.password or not re.fullmatch(r'[0-9a-f]{64}',key):
        raise ValueError('Облачное лицензирование ещё не настроено в этой сборке CLIENT')
    return url,key
def _cloud_code_path(profile):
    return profile/('cloud-code.dpapi' if os.name=='nt' else 'cloud-code.local')
def _write_cloud_code(profile,code):
    data=code.encode('ascii')
    if os.name=='nt':
        from updater import _dpapi
        data=_dpapi(data,True)
    atomic(_cloud_code_path(profile),data)
def _read_cloud_code(profile):
    data=_cloud_code_path(profile).read_bytes()
    if os.name=='nt':
        from updater import _dpapi
        data=_dpapi(data,False)
    return data.decode('ascii')
def _cloud_claims(profile):
    _,key=cloud_config()
    return check_license(json.loads((profile/'cloud-lease.json').read_text('utf8')),key,machine_id())
def _last_cloud_term(profile):
    """Display-only signed metadata; never used by authorization."""
    try:
        _,key=cloud_config();machine=machine_id()
        for name in ('cloud-lease.json','cloud-last-lease.json'):
            try:
                c=verify(json.loads((profile/name).read_text('utf8')),key)
                if (c.get('type')=='license' and c.get('edition')=='CLIENT' and c.get('schema')==1
                    and c.get('machine')==machine and isinstance(c.get('id'),str)
                    and all(type(c.get(k)) is int for k in ('issued','expires','license_expires'))
                    and c['issued']<c['expires']<=c['license_expires'] and c['expires']-c['issued']<=86400):
                    return c
            except Exception:pass
    except Exception:pass
    return None
def copy_cloud_key(profile):
    """Explicit local Windows clipboard action; never return the bearer key to HTTP."""
    if os.name!='nt':raise ValueError('Копирование ключа поддерживается на Windows')
    import subprocess
    with _cloud_lock:
        code=_read_cloud_code(profile)
        if not re.fullmatch(r'CF-[0-9a-f]{64}',code):raise ValueError('Сохранённый ключ недоступен')
        try:subprocess.run(['clip.exe'],input=code.encode('ascii'),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=5,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        except Exception:raise ValueError('Не удалось скопировать ключ') from None
    return {'ok':True}
def _cloud_request(profile,code):
    from urllib.request import Request,build_opener,HTTPRedirectHandler
    from urllib.error import HTTPError,URLError
    if not re.fullmatch(r'CF-[0-9a-f]{64}',code):raise ValueError('Некорректный код лицензии')
    url,key=cloud_config()
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):raise ValueError('Сервер лицензий изменил адрес')
    req=Request(url+'/api/license/activate',data=canonical({'code':code,'machine':machine_id()}),headers={'Content-Type':'application/json','User-Agent':'ClipForge-CLIENT/6.2'},method='POST')
    try:
        with build_opener(NoRedirect()).open(req,timeout=12) as response:
            raw=response.read(65537)
    except HTTPError as e:
        # CDN, proxy and rate-limit errors are not a license revocation.
        # Only an explicit JSON denial from the license endpoint clears the lease.
        denied=False
        try:
            if e.code in (403,410) and e.headers.get_content_type()=='application/json':
                raw=e.read(4097)
                if len(raw)<=4096:
                    result=json.loads(raw)
                    denied=isinstance(result,dict) and result.get('error_code')=='license_rejected'
        except (OSError,ValueError,AttributeError):pass
        finally:e.close()
        if denied:raise PermissionError('Лицензия недействительна, истекла или привязана к другому устройству') from None
        raise ValueError('Сервер лицензий временно недоступен') from None
    except (URLError,OSError):raise ValueError('Нет связи с сервером лицензий; действующая локальная лицензия сохраняется') from None
    if len(raw)>65536:raise ValueError('Некорректный ответ сервера лицензий')
    doc=json.loads(raw)
    claims=check_license(doc,key,machine_id())
    if 'license_expires' in claims and (type(claims['license_expires']) is not int or claims['license_expires']<claims['expires']):raise ValueError('Неверный полный срок лицензии')
    if claims['expires']-claims['issued']>86400:raise ValueError('Неверный срок облачной лицензии')
    return doc
def cloud_activate(profile,code):
    code=code.strip()
    if not re.fullmatch(r'CF-[0-9a-f]{64}',code,re.I):raise ValueError('Введите полный код CF-')
    code='CF-'+code[3:].lower()
    with _cloud_lock:
        doc=_cloud_request(profile,code)
        _write_cloud_code(profile,code)
        atomic(profile/'cloud-lease.json',canonical(doc))
        (profile/'cloud-last-lease.json').unlink(missing_ok=True)
        return license_status(profile)
def cloud_trial(profile):
    from urllib.request import Request,build_opener,HTTPRedirectHandler
    from urllib.error import HTTPError,URLError
    with _cloud_lock:
        if license_status(profile).get('active'):raise ValueError('Уже есть действующая лицензия')
        url,_=cloud_config()
        class NoRedirect(HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs):raise ValueError('Сервер лицензий изменил адрес')
        req=Request(url+'/api/trial/start',data=canonical({'product':'clipforge','platform':'windows','machine':machine_id()}),headers={'Content-Type':'application/json','User-Agent':'ClipForge-CLIENT'},method='POST')
        try:
            with build_opener(NoRedirect()).open(req,timeout=12) as response:raw=response.read(4097)
        except HTTPError as e:
            code=e.code;e.close()
            if code==409:raise ValueError('Пробный период уже использован') from None
            if code==429:raise ValueError('Слишком много запросов, повторите позднее') from None
            raise ValueError('Пробный период недоступен') from None
        except (URLError,OSError):raise ValueError('Нет связи с сервером лицензий') from None
        if len(raw)>4096:raise ValueError('Некорректный ответ сервера')
        data=json.loads(raw)
        if data.get('product')!='clipforge' or not re.fullmatch(r'CF-[0-9a-f]{64}',str(data.get('code',''))):raise ValueError('Некорректный ответ сервера')
        return cloud_activate(profile,data['code'])
def cloud_refresh(profile):
    with _cloud_lock:
        try:code=_read_cloud_code(profile)
        except OSError:raise ValueError('Вначале введите код облачной лицензии') from None
        try:doc=_cloud_request(profile,code)
        except PermissionError:
            lease=profile/'cloud-lease.json'
            if lease.is_file():
                try:atomic(profile/'cloud-last-lease.json',lease.read_bytes())
                except OSError:pass
            lease.unlink(missing_ok=True)
            raise ValueError('Облачная лицензия больше не действует') from None
        atomic(profile/'cloud-lease.json',canonical(doc))
        (profile/'cloud-last-lease.json').unlink(missing_ok=True)
        return license_status(profile)
def cloud_renew_loop(profile,stop):
    while not stop.is_set():
        if _cloud_code_path(profile).is_file():
            try:cloud_refresh(profile)
            except Exception:pass
        if stop.wait(1800):break
