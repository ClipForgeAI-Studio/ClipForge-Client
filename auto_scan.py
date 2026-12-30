import subprocess, math, tempfile, time, hashlib, json, copy, threading
from collections import OrderedDict
import numpy as np
from upgrade import ffmpeg_path
from pathlib import Path

def yellow(rgb):
    r,g,b=rgb.astype(np.float32).transpose(2,0,1)
    return (r>100)&(g>65)&(r>1.4*b+15)&(g>1.25*b+10)

def sponsor_score(rgb, templates):
    if (rgb.max(axis=2)<45).mean()<.72: return 0.0
    m=yellow(rgb)
    if not .008<m.mean()<.20: return 0.0
    return max(float(2*np.count_nonzero(m&t)/(m.sum()+t.sum())) for t in templates)

def feature(rgb):
    x=rgb.astype(np.float32) @ np.array([.299,.587,.114],dtype=np.float32)
    gx=np.zeros_like(x); gy=np.zeros_like(x)
    gx[:,:-1]=abs(x[:,1:]-x[:,:-1]); gy[:-1]=abs(x[1:]-x[:-1])
    v=np.stack(((x-x.mean())/255,(gx+gy)/510),axis=-1).reshape(-1)
    return v/max(float(np.linalg.norm(v)),1e-8)

_cache=OrderedDict()
_cache_lock=threading.Lock()

def scan(path,cfg,progress):
    progress('Проверка кеша анализа…')
    h=hashlib.sha256(json.dumps(cfg,sort_keys=True).encode())
    size=Path(path).stat().st_size;read=0;last=time.monotonic()
    with open(path,'rb') as f:
        for chunk in iter(lambda:f.read(4*1024*1024),b''):
            h.update(chunk);read+=len(chunk)
            if time.monotonic()-last>=1:
                progress(f'Проверка кеша анализа: {int(read/max(1,size)*100)}%');last=time.monotonic()
    key=h.hexdigest()
    with _cache_lock:
        if key in _cache:
            _cache.move_to_end(key)
            return copy.deepcopy(_cache[key])
    result=_scan(path,cfg,progress)
    with _cache_lock:
        _cache[key]=copy.deepcopy(result)
        while len(_cache)>8: _cache.popitem(last=False)
    return result

def _scan(path,cfg,progress):
    duration=float(cfg['duration']); sensitivity=float(cfg['sensitivity'])
    if not math.isfinite(duration) or duration<=0: raise ValueError('Invalid duration')
    refs=[r for r in cfg['refs'] if r['id']!='builtin-ad'];
    from edition_config import EDITION
    templates=None
    if EDITION=='OWNER':
        refs.append(dict(id='builtin-ad',ad=True,signatures=[]))
        templates=np.load(Path(__file__).resolve().parent/'assets'/'sponsor_mask.npy',allow_pickle=False)
    if not refs:return {}
    threshold=.88-max(1,min(100,sensitivity))/100*.24
    # 8 samples/sec, sequential decoding; full and central views in one stream.
    rate=8; step=1/rate; results={r['id']:[] for r in refs}; active={}
    matrices=[(r['id'],np.asarray(r['signatures'][::2],dtype=np.float32).reshape(-1,1152),np.asarray(r['signatures'][1::2],dtype=np.float32).reshape(-1,1152)) for r in refs]
    vf='fps=8,split=2[a][b];[a]scale=96:54:flags=area,setsar=1[c];[b]crop=iw*0.7:ih*0.7,scale=96:54:flags=area,setsar=1[d];[c][d]hstack'
    def close(k,t):
        run=active.pop(k,None)
        if run and run[2]>=(1 if k=='builtin-ad' else 2): results[k].append(dict(start=run[0],end=min(duration,t),score=run[1]))
    def decode(gpu):
        active.clear()
        for rows in results.values(): rows.clear()
        started=time.monotonic()
        with tempfile.TemporaryFile() as err:
            progress(f'Поиск заставок ({"GPU" if gpu else "CPU"}): запуск FFmpeg…')
            p=subprocess.Popen([ffmpeg_path(),'-hide_banner','-loglevel','error','-nostdin']+(['-hwaccel','cuda'] if gpu else [])+['-i',str(path),'-filter_complex_threads','2','-filter_complex',vf,'-an','-sn','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],stdout=subprocess.PIPE,stderr=err)
            i=0
            try:
                while True:
                    raw=p.stdout.read(192*54*3)
                    if not raw: break
                    if len(raw)!=192*54*3: raise RuntimeError('Incomplete frame')
                    t=i*step; rgb=np.frombuffer(raw,np.uint8).reshape(54,192,3); full=rgb[:,:96]; a,b=(feature(v.reshape(18,3,32,3,3).mean(axis=(1,3))) for v in (full,rgb[:,96:]))
                    for k,m,n in matrices:
                        score=max(float(np.einsum('ij,j->i',m,a).max()) if len(m) else 0,float(np.einsum('ij,j->i',n,b).max()) if len(n) else 0)
                        if k=='builtin-ad': score=sponsor_score(full,templates)
                        if score>=(.62 if k=='builtin-ad' else threshold):
                            run=active.setdefault(k,[t,score,0]);run[1]=max(run[1],score);run[2]+=1
                        else: close(k,t)
                    i+=1
                    if i%16==0:
                        speed=t/max(time.monotonic()-started,.001)
                        eta=max(0,int((duration-t)/max(speed,.001)))
                        progress(f'Авто-анализ FFmpeg ({"GPU" if gpu else "CPU"}): {min(99,int(t/duration*100))}% · {speed:.1f}x · осталось {eta//60}:{eta%60:02d}')
                rc=p.wait()
                if rc!=0 or not i:
                    err.seek(0,2);err.seek(max(0,err.tell()-1800))
                    detail=' '.join(err.read().decode(errors='replace').split())
                    raise RuntimeError(f'FFmpeg ({"GPU" if gpu else "CPU"}, код {rc}): '+(detail[:900] or ('FFmpeg завершился без диагностического вывода' if rc else 'видеокадры не получены')))
            finally:
                if p.poll() is None: p.kill();p.wait()
                p.stdout.close()
        return i
    try:
        i=decode(True)
    except (RuntimeError,OSError):
        progress('Авто-анализ FFmpeg: GPU недоступен, переход на CPU')
        i=decode(False)
    for k in list(active): close(k,min(duration,i*step))
    for r in refs:
        k=r['id']; out=[]; ad=r.get('ad',False)
        for m in results[k]:
            # Sampling is approximate; retain a safety margin around transitions.
            m['start']=max(0,m['start']-(.40 if ad else .25))
            m['end']=min(duration,m['end']+(.12 if ad else .25))
            if out and m['start']<=out[-1]['end']+.25:
                out[-1]['end']=max(out[-1]['end'],m['end'])
            else: out.append(m)
        results[k]=out
    return results
