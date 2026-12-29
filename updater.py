"""SITE-only GitHub updater. Explicitly configured public/private source, immutable commit,
complete hash manifest, separate apply process, backup and health-checked restart.
Private repositories use a local Windows DPAPI-protected read-only token.
No automatic installation without local confirmation.
"""
import ast, contextlib, hashlib, json, os, re, shutil, socket, subprocess, sys, tempfile, time, uuid
from pathlib import Path
from urllib.parse import quote, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError

ROOT=Path(__file__).resolve().parent
FILES=('auto_scan.py','batch.js','codec_policy.py','edition_config.py','edition_ui.js','editor.js',
       'export_engine.py','index.html','pro.js','release_security.py','server.py','source_pool.py',
       'themes.js','upgrade.py','updater.py')
ORDER=FILES+('version.json',)
VERSION_RE=re.compile(r'^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$')
SHA_RE=re.compile(r'^[0-9a-f]{64}$')
COMMIT_RE=re.compile(r'^[0-9a-f]{40}$')
MAX_FILE=16*1024*1024
MAX_TOTAL=32*1024*1024
def edition_at(root):
    return read_json(root/'version.json')['edition']
def port_at(root):
    if edition_at(root)!='CLIENT':return 8765
    try:
        p=read_json(root/'_cf61_client_profile/active-port.json')['port']
        if type(p) is int and (p==8766 or 18766<=p<=18775):return p
    except (OSError,ValueError,KeyError,TypeError):pass
    return 8766

LEGACY_REPO='https://github.com/aleksejmitelev1488-ops/ClipForge'
LEGACY_BRANCH='main'
BRAND_REPO='https://github.com/ClipForgeAI-Studio/ClipForge'
LEGACY_CLIENT_REPO='https://github.com/aleksejmitelev1488-ops/ClipForge-Client'
BRAND_CLIENT_REPO='https://github.com/ClipForgeAI-Studio/ClipForge-Client'
OWNER_REPOS=(LEGACY_REPO.lower(),BRAND_REPO.lower())

def migration_repos(cfg,edition):
    # Only a known legacy repository on the normal release branch is eligible.
    # Never change a user's custom source or branch, or follow arbitrary API redirects.
    previous,new=(LEGACY_CLIENT_REPO,BRAND_CLIENT_REPO) if edition=='CLIENT' else (LEGACY_REPO,BRAND_REPO)
    if cfg['repo'].lower()==previous.lower() and cfg['branch'] in ('',LEGACY_BRANCH):
        return [new,cfg['repo']]
    return [cfg['repo']]


def state(root=ROOT):return root/('_cf61_client_profile/site-updates' if edition_at(root)=='CLIENT' else '_cf6_profile/site-updates')
def read_json(path):return json.loads(path.read_text(encoding='utf-8'))
def atomic(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(prefix='.cf-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data);f.flush();os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:Path(tmp).unlink(missing_ok=True)
def write_json(path,value):atomic(path,json.dumps(value,ensure_ascii=False,indent=2).encode('utf-8'))
def digest(data):return hashlib.sha256(data).hexdigest()
def version(value):
    if not isinstance(value,str) or not VERSION_RE.fullmatch(value):raise ValueError('Некорректная версия')
    return tuple(map(int,value.split('.')))
def local(root=ROOT):return read_json(root/'version.json')['version']
def safe_path(root,name):
    p=root/name
    if p.is_symlink() or (p.exists() and not p.is_file()):raise ValueError('Недопустимый файл: '+name)
    return p
def parse_repo(value,branch=''):
    u=urlsplit(value.strip())
    if u.scheme!='https' or u.netloc!='github.com' or u.query or u.fragment:
        raise ValueError('Укажите ссылку https://github.com/OWNER/REPOSITORY')
    parts=u.path.strip('/').split('/')
    if len(parts)!=2:raise ValueError('Нужна ссылка на корень репозитория, без /tree/ или /releases/')
    owner,repo=parts
    if repo.endswith('.git'):repo=repo[:-4]
    if not re.fullmatch(r'[A-Za-z0-9-]{1,100}',owner) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',repo) or repo in ('.','..'):
        raise ValueError('Некорректный репозиторий')
    if branch and (not re.fullmatch(r'[A-Za-z0-9_.\-/]{1,150}',branch) or '..' in branch or any(not x or x in ('.','..') for x in branch.split('/'))):
        raise ValueError('Некорректное имя ветки')
    return {'repo':f'https://github.com/{owner}/{repo}','branch':branch}
def config(root=ROOT):
    p=state(root)/'config.json'
    if not p.exists():
        if edition_at(root)=='SITE':return {'repo':LEGACY_REPO,'branch':LEGACY_BRANCH}
        values={}
        for node in ast.parse((root/'edition_config.py').read_text('utf-8')).body:
            if isinstance(node,ast.Assign) and len(node.targets)==1 and isinstance(node.targets[0],ast.Name) and node.targets[0].id in ('CLIENT_UPDATE_REPO','CLIENT_UPDATE_BRANCH'):
                values[node.targets[0].id]=ast.literal_eval(node.value)
        repo=values.get('CLIENT_UPDATE_REPO','')
        if not repo:return {'repo':'','branch':''}
        result=parse_repo(repo,values.get('CLIENT_UPDATE_BRANCH',''))
        if result['repo'].lower() in OWNER_REPOS:raise ValueError('CLIENT requires a separate repository')
        return result
    obj=read_json(p)
    result=parse_repo(obj['repo'],obj.get('branch',''))
    if edition_at(root)=='CLIENT' and result['repo'].lower() in OWNER_REPOS:raise ValueError('CLIENT требует отдельный репозиторий')
    return result
def _dpapi(data,protect):
    if os.name!='nt':raise ValueError('Хранение токена поддерживается на Windows')
    import ctypes
    from ctypes import wintypes
    class Blob(ctypes.Structure):
        _fields_=[('cbData',wintypes.DWORD),('pbData',ctypes.POINTER(ctypes.c_ubyte))]
    crypt=ctypes.WinDLL('crypt32',use_last_error=True)
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    fn=crypt.CryptProtectData if protect else crypt.CryptUnprotectData
    fn.argtypes=[ctypes.POINTER(Blob),wintypes.LPCWSTR if protect else ctypes.c_void_p,ctypes.POINTER(Blob),ctypes.c_void_p,ctypes.c_void_p,wintypes.DWORD,ctypes.POINTER(Blob)]
    fn.restype=wintypes.BOOL
    kernel.LocalFree.argtypes=[ctypes.c_void_p];kernel.LocalFree.restype=ctypes.c_void_p
    buf=(ctypes.c_ubyte*len(data)).from_buffer_copy(data)
    inp=Blob(len(data),ctypes.cast(buf,ctypes.POINTER(ctypes.c_ubyte)));out=Blob()
    try:
        if not fn(ctypes.byref(inp),None,None,None,None,1,ctypes.byref(out)):raise OSError('Windows не смог защитить/прочитать токен GitHub')
        return ctypes.string_at(out.pbData,out.cbData)
    finally:
        ctypes.memset(buf,0,len(data))
        if out.pbData:
            ctypes.memset(out.pbData,0,out.cbData)
            kernel.LocalFree(out.pbData)
def token_path(root=ROOT):return state(root)/'github-token.dpapi'
def legacy_token_path():
    return Path(os.environ.get('LOCALAPPDATA',str(Path.home())))/'ClipForge'/'github-token.dpapi'
def credential_status(root=ROOT):
    if token_path(root).is_file():return 'new'
    if edition_at(root)=='SITE' and config(root)['repo']==LEGACY_REPO and legacy_token_path().is_file():return 'legacy'
    return ''
def token():
    kind=credential_status()
    if kind=='new':
        value=_dpapi(token_path().read_bytes(),False).decode('ascii')
    elif kind=='legacy':
        # Same Windows-user DPAPI store used by the original CONNECT_GITHUB.bat.
        # Do not modify the old credential or expose it in command-line arguments.
        if os.name!='nt':raise ValueError('Старый токен GitHub доступен только в исходном профиле Windows')
        env=os.environ.copy();env['CF_TOKEN_PATH']=str(legacy_token_path())
        script='$ErrorActionPreference="Stop"; $s=Get-Content -LiteralPath $env:CF_TOKEN_PATH | ConvertTo-SecureString; [System.Net.NetworkCredential]::new("",$s).Password'
        try:
            result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',script],env=env,capture_output=True,text=True,check=True,timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            value=result.stdout.strip()
        except (OSError,subprocess.SubprocessError):raise ValueError('Не удалось открыть прежнее подключение GitHub. Проверьте пользователя Windows.') from None
    else:
        if config()['repo']!=LEGACY_REPO:return ''
        raise ValueError('Сохранённое подключение GitHub не найдено. Откройте дополнительные настройки только при необходимости.')
    if not re.fullmatch(r'[A-Za-z0-9_]{20,300}',value):raise ValueError('Сохранённое подключение GitHub повреждено')
    return value
def configure(repo,branch='',secret='',clear_token=False):
    result=parse_repo(repo,branch)
    if edition_at(ROOT)=='CLIENT' and result['repo'].lower() in OWNER_REPOS:raise ValueError('CLIENT требует отдельный репозиторий')
    previous=config()
    if not isinstance(secret,str) or (secret and not re.fullmatch(r'[A-Za-z0-9_]{20,300}',secret)):
        raise ValueError('Некорректный GitHub-токен')
    if secret and clear_token:raise ValueError('Выберите сохранение или удаление токена')
    encrypted=_dpapi(secret.encode('ascii'),True) if secret else None
    if clear_token or result['repo']!=previous['repo']:token_path().unlink(missing_ok=True)
    if encrypted is not None:atomic(token_path(),encrypted)
    write_json(state()/'config.json',result)
    return {**result,'token_saved':bool(credential_status()),'credential_source':credential_status()}

class RepoUnavailable(ValueError):
    pass

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):raise ValueError('GitHub вернул перенаправление. Проверьте адрес репозитория.')
def get(url,limit,accept='application/octet-stream',secret=''):
    u=urlsplit(url)
    if u.scheme!='https' or u.netloc not in ('api.github.com','raw.githubusercontent.com') or u.fragment or (u.query and (u.netloc!='api.github.com' or not re.fullmatch(r'ref=[0-9a-f]{40}',u.query))):
        raise ValueError('Недопустимый источник обновления')
    try:
        headers={'User-Agent':'ClipForge-SITE-Updater/1','Accept':accept,'X-GitHub-Api-Version':'2022-11-28'}
        if secret:
            if u.netloc!='api.github.com':raise ValueError('Токен разрешено передавать только GitHub API')
            headers['Authorization']='Bearer '+secret
        with build_opener(NoRedirect()).open(Request(url,headers=headers),timeout=20) as r:
            data=r.read(limit+1)
            if len(data)>limit:raise ValueError('Файл обновления слишком большой')
            return data
    except HTTPError as e:
        if e.code in (401,404):raise RepoUnavailable('Репозиторий/файл не найден или нет доступа. Для приватного репозитория сохраните токен с Contents: Read-only.') from None
        if e.code in (403,429):raise ValueError('GitHub ограничил запросы. Повторите позже.') from e
        raise
def json_get(url,secret=''):return json.loads(get(url,1024*1024,'application/vnd.github+json',secret))
def resolve():
    cfg=config()
    if not cfg['repo']:raise ValueError('Укажите GitHub-репозиторий этой редакции в настройках обновлений')
    secret=token()
    candidates=migration_repos(cfg,edition_at(ROOT))
    for i,repo in enumerate(candidates):
        api='https://api.github.com/repos/'+repo.split('github.com/',1)[1]
        try:
            branch=cfg['branch'] or json_get(api,secret)['default_branch']
            parse_repo(repo,branch)
            sha=json_get(api+'/commits/'+quote(branch,safe=''),secret)['sha']
        except RepoUnavailable:
            if i+1<len(candidates):continue
            raise
        if not COMMIT_RE.fullmatch(sha):raise ValueError('Некорректный GitHub commit')
        return {**cfg,'repo':repo},branch,sha,api,secret
def fetch_file(api,sha,name,limit,secret):
    return get(api+'/contents/'+quote(name)+'?ref='+sha,limit,'application/vnd.github.raw+json',secret)
def manifest(raw,expected=None):
    m=json.loads(raw)
    v=version(m.get('version'))
    if m.get('edition')!=(expected or edition_at(ROOT)) or m.get('channel')!='source' or m.get('update_schema')!=1:
        raise ValueError('Пакет другой редакции или устаревший манифест.')
    hashes=m.get('files')
    if not isinstance(hashes,dict) or set(hashes)!=set(FILES) or not all(isinstance(h,str) and SHA_RE.fullmatch(h) for h in hashes.values()):
        raise ValueError('Неполный или некорректный манифест обновления')
    return m

def check():
    cfg,branch,sha,api,secret=resolve()
    raw=fetch_file(api,sha,'version.json',65536,secret)
    m=manifest(raw)
    return {'local':local(),'version':m['version'],'available':version(m['version'])>version(local()),'commit':sha,'repo':cfg['repo'],'branch':branch},sha

def validate(folder,expected=None):
    m=manifest(safe_path(folder,'version.json').read_bytes(),expected)
    total=0
    for n in FILES:
        p=safe_path(folder,n)
        if not p.is_file() or p.stat().st_size>MAX_FILE:raise ValueError('Отсутствует или повреждён '+n)
        raw=p.read_bytes();total+=len(raw)
        if digest(raw)!=m['files'][n]:raise ValueError('Контрольная сумма не совпадает: '+n)
        if n.endswith('.py'):compile(raw,n,'exec')
    if total>MAX_TOTAL:raise ValueError('Пакет слишком большой')
    cfg={}
    for s in ast.parse((folder/'edition_config.py').read_text('utf-8')).body:
        if isinstance(s,ast.Assign) and len(s.targets)==1 and isinstance(s.targets[0],ast.Name):
            name=s.targets[0].id
            if name in ('SITE_MODE','PORT','EDITION'):cfg[name]=ast.literal_eval(s.value)
    if cfg!={'SITE_MODE':True,'PORT':8766 if m['edition']=='CLIENT' else 8765,'EDITION':'CLIENT' if m['edition']=='CLIENT' else 'OWNER'}:raise ValueError('Неверная конфигурация веб-редакции')
    return m['version']

def stage_dir(root=ROOT):
    base=state(root)/'staging';base.mkdir(parents=True,exist_ok=True)
    return Path(tempfile.mkdtemp(prefix='stage-',dir=base))
def install(expected_version,expected_commit,progress=print):
    cfg,branch,sha,api,secret=resolve()
    if sha!=expected_commit:raise ValueError('Ветка GitHub изменилась. Проверьте новую версию ещё раз.')
    raw=fetch_file(api,sha,'version.json',65536,secret);m=manifest(raw)
    if m['version']!=expected_version or version(m['version'])<=version(local()):raise ValueError('Версия изменилась или не новее установленной')
    folder=stage_dir()
    try:
        total=0
        for i,n in enumerate(FILES,1):
            progress(f'Загрузка {i}/{len(FILES)}: {n}')
            data=fetch_file(api,sha,n,MAX_FILE,secret);total+=len(data)
            if total>MAX_TOTAL or digest(data)!=m['files'][n]:raise ValueError('Неполный пакет или неверная контрольная сумма: '+n)
            (folder/n).write_bytes(data)
        (folder/'version.json').write_bytes(raw)
        validate(folder)
        return folder
    except Exception:
        shutil.rmtree(folder,ignore_errors=True);raise

def backups(root=ROOT):
    base=state(root)/'backups'
    if not base.exists():return []
    result=[]
    for p in sorted(base.iterdir(),reverse=True):
        if p.is_dir() and not p.is_symlink() and re.fullmatch(r'[0-9]{14}-[0-9a-f]{8}',p.name):
            try:result.append({'id':p.name,'version':local(p)})
            except (OSError,ValueError,KeyError):pass
    return result[:20]
def rollback(name):
    if name not in {b['id'] for b in backups()}:raise ValueError('Резервная копия не найдена')
    folder=stage_dir()
    try:
        for n in ORDER:shutil.copy2(safe_path(state()/'backups'/name,n),folder/n)
        validate(folder)
        return folder
    except Exception:
        shutil.rmtree(folder,ignore_errors=True);raise
def last_result(root=ROOT):
    try:return read_json(state(root)/'result.json')
    except (OSError,ValueError):return {}
def record(root,status,message,**values):
    write_json(state(root)/'result.json',{'status':status,'message':str(message)[:500],**values})
@contextlib.contextmanager
def exclusive(root):
    p=state(root)/'apply.lock';p.parent.mkdir(parents=True,exist_ok=True)
    with p.open('a+b') as f:
        if f.tell()==0:f.write(b'0');f.flush()
        f.seek(0)
        if os.name=='nt':
            import msvcrt
            try:msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
            except OSError:raise RuntimeError('ClipForge уже устанавливает обновление. Дождитесь завершения.')
        else:
            import fcntl
            try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except OSError:raise RuntimeError('ClipForge уже устанавливает обновление. Дождитесь завершения.')
        try:yield
        finally:
            f.seek(0)
            if os.name=='nt':msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)
            else:fcntl.flock(f,fcntl.LOCK_UN)
def restore(root,backup):
    validate(backup,edition_at(root))
    for n in ORDER:atomic(safe_path(root,n),safe_path(backup,n).read_bytes())
def recover_on_start():
    """Called before server imports other modules; normal child launch uses a one-time token."""
    root=ROOT;p=state(root)/'transaction.json'
    if not p.exists():return
    txn=read_json(p)
    if txn.get('phase')=='testing' and txn.get('token') and os.environ.get('CF_SITE_UPDATE_TOKEN')==txn['token']:
        os.environ.pop('CF_SITE_UPDATE_TOKEN',None);return
    with exclusive(root):
        txn=read_json(p) if p.exists() else None
        if not txn:return
        name=txn.get('backup','')
        if not re.fullmatch(r'[0-9]{14}-[0-9a-f]{8}',name):raise RuntimeError('Некорректная резервная копия обновления')
        restore(root,state(root)/'backups'/name)
        p.unlink()
        record(root,'rollback','Прерванное обновление отменено',version=local(root))
    os.execv(sys.executable,[sys.executable,str(root/'server.py'),*sys.argv[1:]])

def launch(root,token=None):
    env=os.environ.copy()
    env.pop('CF_SITE_UPDATE_TOKEN',None)
    if token:env['CF_SITE_UPDATE_TOKEN']=token
    log=state(root)/'startup.log';log.parent.mkdir(parents=True,exist_ok=True)
    with log.open('ab') as f:
        return subprocess.Popen([sys.executable,str(root/'server.py'),'--quiet'],cwd=root,env=env,stdout=f,stderr=f)
def health(proc,expected,timeout=35,root=ROOT):
    from urllib.request import urlopen
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if proc.poll() is not None:return False
        try:
            req=Request(f'http://127.0.0.1:{port_at(root)}/api/edition')
            with urlopen(req,timeout=1) as r:
                row=json.load(r)
                if row.get('edition')==edition_at(root) and row.get('version')==expected and row.get('site') is True:
                    with urlopen(f'http://127.0.0.1:{port_at(root)}/',timeout=2) as page:
                        if page.status==200 and b'ClipForge' in page.read(2048) and proc.poll() is None:return True
        except (OSError,ValueError):pass
        time.sleep(.3)
    return False
def stop(proc):
    if proc is not None and proc.poll() is None:
        proc.terminate()
        try:proc.wait(8)
        except subprocess.TimeoutExpired:proc.kill();proc.wait(5)

def apply(root,folder):
    """Only invoked by a helper after old server closes its socket and mutex."""
    target=validate(folder,edition_at(root))
    with exclusive(root):
        st=state(root);journal=st/'transaction.json'
        if journal.exists():raise RuntimeError('Обновление уже в процессе, запустите восстановление.')
        with socket.socket() as sock:
            sock.settimeout(.3)
            if sock.connect_ex(('127.0.0.1',port_at(root)))==0:raise RuntimeError('Порт текущей редакции занят. Обновление не установлено.')
        backup=st/'backups'/(time.strftime('%Y%m%d%H%M%S')+'-'+uuid.uuid4().hex[:8])
        backup.mkdir(parents=True)
        for n in ORDER:shutil.copy2(safe_path(root,n),backup/n)
        old=validate(backup,edition_at(root))
        token=uuid.uuid4().hex
        txn={'phase':'applying','backup':backup.name,'token':token}
        write_json(journal,txn)
        child=None
        try:
            for n in ORDER:atomic(safe_path(root,n),safe_path(folder,n).read_bytes())
            validate(root,edition_at(root))
            txn['phase']='testing';write_json(journal,txn)
            child=launch(root,token)
            if not health(child,target,root=root):raise RuntimeError('Новая версия не прошла проверку запуска; см. startup.log')
            record(root,'done','Обновление установлено',version=target,backup=backup.name)
            journal.unlink()
        except Exception as e:
            stop(child)
            restore(root,backup)
            journal.unlink()
            record(root,'rollback','Обновление отменено: '+str(e),version=old,backup=backup.name)
            child=launch(root)
            if not health(child,old,root=root):record(root,'error','Старая версия восстановлена, но запуск не подтверждён. См. startup.log.',version=old)
        finally:
            if not journal.exists():shutil.rmtree(folder,ignore_errors=True)

def spawn_apply(folder):
    # The helper is an independent copy of the currently trusted updater, not new code.
    helper=folder.parent/('apply-'+uuid.uuid4().hex+'.py')
    shutil.copy2(Path(__file__),helper)
    log=state()/'updater.log'
    with log.open('ab') as f:
        subprocess.Popen([sys.executable,str(helper),'--apply',str(ROOT),str(folder)],cwd=ROOT,stdout=f,stderr=f)

if __name__=='__main__' and len(sys.argv)==4 and sys.argv[1]=='--apply':
    root=Path(sys.argv[2]).resolve();folder=Path(sys.argv[3]).resolve()
    try:
        if folder.parent!=state(root)/'staging':raise ValueError('Invalid staging directory')
        apply(root,folder)
    except Exception as e:
        record(root,'error',str(e))
        print(str(e),file=sys.stderr)
        if not (state(root)/'transaction.json').exists():
            with socket.socket() as sock:
                sock.settimeout(.3)
                if sock.connect_ex(('127.0.0.1',port_at(root)))!=0:launch(root)
    finally:
        Path(__file__).unlink(missing_ok=True)
