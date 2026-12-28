"""Shared, process-local FFmpeg capability/health registry.

Listing an encoder is not evidence of usable hardware. Only a successful encode
(or the explicitly requested synthetic probe) marks it working.
"""
import os,re,shutil,subprocess,threading,time
from pathlib import Path

PREFERENCES=('auto','nvenc','qsv','amf','cpu')
VENDORS={'10de':'nvenc','8086':'qsv','1002':'amf'}
NAMES=tuple(c+'_'+b for c in ('h264','hevc') for b in ('nvenc','qsv','amf'))+('libx264','libx265')
def preference(value):
    return value if isinstance(value,str) and value in PREFERENCES else 'auto'

def unavailable(error):
    text=str(error).lower()
    return any(p in text for p in (
        'unknown encoder','encoder not found','cannot load libcuda','cannot load nvcuda',
        'cannot load libnvidia-encode','no nvenc capable devices','no capable devices',
        'driver does not support','unsupported device','error creating a mfx session',
        'no device available','error initializing an internal mfx session',
        'amf failed to initialise','amf failed to initialize','amf runtime',
        'failed to initialise amf','failed to initialize amf','dll amfrt64',
        'no device found for decoder','device setup failed','cannot load amfrt'))

def hardware_vendors():
    """Conservative PCI display-controller inventory, not a codec capability test.

    None means unknown; never treat failure to enumerate as absence of GPUs.
    An identified PCI adapter is stronger evidence than a display name.
    """
    try:
        if os.name=='nt':
            r=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',
                'Get-CimInstance Win32_VideoController -ErrorAction Stop | Select-Object -ExpandProperty PNPDeviceID'],
                stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,errors='replace',
                timeout=6,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            if r.returncode:return None
            ids=re.findall(r'PCI\\VEN_([0-9a-fA-F]{4})&DEV_',r.stdout,re.I)
        else:
            ids=[]
            for card in Path('/sys/class/drm').glob('card*'):
                if not re.fullmatch(r'card\d+',card.name):continue
                f=card/'device'/'vendor'
                if f.is_file():ids.append(f.read_text().strip().lower().removeprefix('0x'))
        vendors={VENDORS[v.lower()] for v in ids if v.lower() in VENDORS}
        return vendors or None
    except (OSError,ValueError,subprocess.TimeoutExpired):return None

def diagnostic_detail(error):
    text=str(error or '')
    lines=[' '.join(x.split()) for x in text.splitlines() if x.strip()]
    # The synthetic probe never opens the user's media. Retain useful driver/codec lines.
    if len(lines)>5:lines=lines[:4]+lines[-1:]
    return '\n'.join(lines)[:800]

def probe_command(ff,name):
    # Match the successful standalone NVENC test: normal 720p inputs, full second.
    # The progress stream confirms that FFmpeg actually processed the test frames.
    cmd=[str(ff),'-hide_banner','-loglevel','error','-nostdin','-nostats','-progress','pipe:1',
         '-f','lavfi','-i','color=s=1280x720:r=30','-t','1','-frames:v','30','-an','-c:v',name,'-pix_fmt','yuv420p']
    if name=='libx264':cmd+=['-threads','2','-preset','ultrafast']
    if name=='libx265':cmd+=['-threads','2','-preset','ultrafast','-x265-params','pools=1:frame-threads=1:log-level=error']
    return cmd+['-f','null','-']

class EncoderRegistry:
    def __init__(self):
        self.lock=threading.RLock()
        self.listings={}
        self.health={}
        self.inventory=None
        self.inventory_lock=threading.Lock()
    def identity(self,ff):
        path=Path(shutil.which(str(ff)) or str(ff)).resolve()
        try:
            st=path.stat()
            return (str(path),st.st_size,st.st_mtime_ns)
        except OSError:return (str(path),0,0)
    def listing(self,ff):
        key=self.identity(ff)
        with self.lock:
            now=time.monotonic()
            row=self.listings.get(key)
            if row and now-row[0]<(300 if row[1] is not None else 15):return row[1]
            try:
                r=subprocess.run([str(ff),'-hide_banner','-encoders'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,errors='replace',timeout=6)
                listed=set(re.findall(r'^\s*V[A-Z.]{5}\s+(\S+)',r.stdout,re.M)) if r.returncode==0 else None
                if not listed:listed=None
            except (OSError,subprocess.TimeoutExpired):listed=None
            self.listings[key]=(time.monotonic(),listed)
            # Different FFmpeg binaries / upgrades cannot inherit a failed driver's state.
            if len(self.listings)>8:
                oldest=min(self.listings,key=lambda k:self.listings[k][0])
                self.listings.pop(oldest,None)
                self.health={k:v for k,v in self.health.items() if k[0]!=oldest}
            return listed
    def vendors(self,refresh=False):
        with self.inventory_lock:
            if not refresh and self.inventory and time.monotonic()-self.inventory[0] < (300 if self.inventory[1] is not None else 20):
                return self.inventory[1]
            result=hardware_vendors()
            self.inventory=(time.monotonic(),result)
            return result
    @staticmethod
    def not_present(name,vendors):
        return vendors is not None and not name.startswith('libx') and name.rsplit('_',1)[-1] not in vendors
    def candidates(self,ff,codec,pref='auto'):
        if codec not in ('h264','hevc'):raise ValueError('Invalid codec')
        pref=preference(pref)
        backends=('nvenc','qsv','amf') if pref=='auto' else () if pref=='cpu' else (pref,)
        cpu='libx265' if codec=='hevc' else 'libx264'
        if ff is None:return [codec+'_'+b for b in backends]+[cpu]
        if not backends:return [cpu]
        known=self.listing(ff);key=self.identity(ff)
        vendors=self.vendors() if pref=='auto' else None
        now=time.monotonic()
        with self.lock:
            result=[codec+'_'+b for b in backends if (known is None or codec+'_'+b in known)
                    and (not self.not_present(codec+'_'+b,vendors) or self.health.get((key,codec+'_'+b),{}).get('ok') is True)
                    and self.health.get((key,codec+'_'+b),{}).get('until',0)<=now]
        return result+[cpu]
    def record(self,ff,name,ok,error='',probe=False,elapsed_ms=None):
        if ff is None or name not in NAMES:return
        if not ok and not probe and not unavailable(error):return
        with self.lock:
            key=(self.identity(ff),name)
            prev=self.health.get(key,{})
            # A synthetic failure alone must not force genuine exports onto CPU.
            until=0 if ok or name.startswith('libx') else prev.get('until',0) if probe else time.monotonic()+120
            self.health[key]={'checked':int(time.time()),'ok':bool(ok),'until':until,
                'reason':'' if ok else ('timeout' if error=='timeout' else 'device' if unavailable(error) else 'test_failed'),
                'source':'probe' if probe else 'export',
                'detail':diagnostic_detail(error) if not ok and probe else '',
                'elapsed_ms':elapsed_ms}
    def status(self,ff):
        if not ff:return [{'name':name,'status':'ffmpeg_missing','listed':None,'checked':None,'cooldown_seconds':0} for name in NAMES]
        known=self.listing(ff);key=self.identity(ff);now=time.monotonic()
        vendors=self.vendors()
        with self.lock:
            rows=[]
            for name in NAMES:
                info=self.health.get((key,name),{})
                listed=None if known is None else name in known
                absent=self.not_present(name,vendors) and info.get('ok') is not True
                cooldown=max(0,int(info.get('until',0)-now+0.999))
                state='not_present' if absent else 'not_listed' if listed is False else 'working' if info.get('ok') is True else 'failed' if info else 'untested'
                rows.append({'name':name,'listed':listed,'status':state,'checked':None if absent else info.get('checked'),
                             'reason':'' if absent else info.get('reason',''),'cooldown_seconds':0 if absent else cooldown,
                             'detail':'' if absent else info.get('detail',''),'source':None if absent else info.get('source'),
                             'elapsed_ms':None if absent else info.get('elapsed_ms')})
            return rows
    def probe(self,ff):
        """One 30-frame 720p test per present hardware codec and each CPU codec."""
        known=self.listing(ff)
        vendors=self.vendors(refresh=True);key=self.identity(ff)
        for name in NAMES:
            if known is not None and name not in known:continue
            with self.lock:previous=self.health.get((key,name),{})
            if self.not_present(name,vendors) and previous.get('ok') is not True:continue
            cmd=probe_command(ff,name)
            start=time.monotonic()
            elapsed=lambda:round((time.monotonic()-start)*1000)
            try:
                res=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                    text=True,encoding='utf-8',errors='replace',timeout=15,
                    creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0) if os.name=='nt' else 0)
                frames=max((int(n) for n in re.findall(r'^frame=\s*(\d+)',res.stdout,re.M)),default=0)
                ok=res.returncode==0 and frames>=30
                detail=res.stderr or ('FFmpeg не подтвердил 30 тестовых кадров (получено %d, код %d)'%(frames,res.returncode) if not ok else '')
                self.record(ff,name,ok,detail,probe=True,elapsed_ms=elapsed())
            except subprocess.TimeoutExpired as e:
                self.record(ff,name,False,'timeout',probe=True,elapsed_ms=elapsed())
            except OSError as e:
                self.record(ff,name,False,'Не удалось запустить FFmpeg: '+str(e),probe=True,elapsed_ms=elapsed())
        return self.status(ff)

registry=EncoderRegistry()
