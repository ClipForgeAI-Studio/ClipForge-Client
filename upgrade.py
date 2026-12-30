"""ClipForge 5.3: bounded local analysis, optional model preparation, and output-time helpers."""
import gc
import importlib.util
import json
import math
import os
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from bisect import bisect_right

WHISPER_REPOS={v:'Systran/faster-whisper-'+v for v in ('tiny','base','small')}
MODEL_PATTERNS=['config.json','model.bin','tokenizer.json','vocabulary.*','preprocessor_config.json']
QWEN='qwen2.5:7b'
OLLAMA_URL='http://127.0.0.1:11434'

def ffmpeg_path():
    try:
        import imageio_ffmpeg
        ff=imageio_ffmpeg.get_ffmpeg_exe()
        if shutil.which(ff):return ff
    except (ImportError,RuntimeError,OSError):pass
    ff=shutil.which('ffmpeg')
    if not ff:raise RuntimeError('FFmpeg не найден. Проверьте установку компонентов ClipForge.')
    return ff

def whisper_path(variant,download=False):
    if variant not in WHISPER_REPOS:raise ValueError('Неизвестная модель Whisper')
    from huggingface_hub import snapshot_download
    path=Path(snapshot_download(repo_id=WHISPER_REPOS[variant],allow_patterns=MODEL_PATTERNS,
                                local_files_only=not download,max_workers=2))
    # A snapshot can exist while its weight or tokenizer blob is missing.
    required=['config.json','tokenizer.json','model.bin']
    if any(not (path/n).is_file() or (path/n).stat().st_size<=0 for n in required) or (path/'model.bin').stat().st_size<1024*1024:
        raise RuntimeError('Кеш модели неполный. Подготовьте модель заново.')
    if not any((path/n).is_file() and (path/n).stat().st_size>0 for n in ('vocabulary.json','vocabulary.txt')):
        raise RuntimeError('Кеш модели не содержит словарь.')
    return path

def ollama_request(route,payload=None,timeout=3):
    req=urllib.request.Request(OLLAMA_URL+route,data=None if payload is None else json.dumps(payload).encode(),headers={'Content-Type':'application/json'})
    # Explicitly avoid system HTTP proxies for local, private inference requests.
    return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=timeout)

def face_cascade(cv2):
    # Avoid passing a Cyrillic Windows path to OpenCV's own filesystem layer.
    path=Path(cv2.data.haarcascades)/'haarcascade_frontalface_default.xml'
    classifier=cv2.CascadeClassifier()
    storage=cv2.FileStorage(path.read_text(encoding='utf-8'),cv2.FILE_STORAGE_READ|cv2.FILE_STORAGE_MEMORY)
    try:
        if not storage.isOpened():raise RuntimeError('Классификатор лиц недоступен')
        classifier.read(storage.getFirstTopLevelNode())
        if classifier.empty():raise RuntimeError('Классификатор лиц недоступен')
    finally:storage.release()
    return classifier

def model_inventory():
    rows=[]
    runtime=all(importlib.util.find_spec(n) is not None for n in ('faster_whisper','ctranslate2','huggingface_hub'))
    for v in WHISPER_REPOS:
        state='runtime_missing' if not runtime else 'missing'
        if runtime:
            try:whisper_path(v);state='cached'
            except Exception:pass
        rows.append({'id':'whisper-'+v,'state':state,'runtime':runtime})
    try:
        with ollama_request('/api/tags') as r:tags=json.load(r).get('models',[])
        found=any((m.get('name') or m.get('model'))==QWEN for m in tags)
        rows.append({'id':'qwen','state':'cached' if found else 'missing','runtime':True})
    except Exception:rows.append({'id':'qwen','state':'service_unavailable','runtime':bool(shutil.which('ollama'))})
    try:
        import cv2
        data=getattr(cv2,'data',None)
        detector=Path(data.haarcascades)/'haarcascade_frontalface_default.xml' if data else None
        ready=bool(detector and detector.is_file() and not face_cascade(cv2).empty())
    except Exception:ready=False
    rows.append({'id':'faces','state':'cached' if ready else 'runtime_missing','runtime':ready,'algorithm':'OpenCV Haar cascade'})
    return rows

def prepare_model(name,report):
    """Whitelist, explicit local download only; never sends source media."""
    if name.startswith('whisper-') and name[8:] in WHISPER_REPOS:
        variant=name[8:]
        if importlib.util.find_spec('faster_whisper') is None:raise RuntimeError('Установите зависимости ClipForge (faster-whisper).')
        report('Загрузка и проверка файлов Whisper',None)
        whisper_path(variant,download=True)
        report('Файлы Whisper доступны',100)
    elif name=='qwen':
        report('Загрузка Qwen через локальный Ollama',None)
        with ollama_request('/api/pull',{'model':QWEN,'stream':True},timeout=120) as r:
            success=False
            for line in r:
                event=json.loads(line)
                if 'error' in event:raise RuntimeError(str(event['error'])[:300])
                total=event.get('total');done=event.get('completed')
                percent=round(100*done/total) if isinstance(total,(int,float)) and total>0 and isinstance(done,(int,float)) else None
                report(str(event.get('status','Загрузка'))[:120],min(99,max(0,percent)) if percent is not None else None)
                if event.get('status')=='success':success=True
            if not success:raise RuntimeError('Ollama не подтвердил завершение загрузки')
        if not any(r['id']=='qwen' and r['state']=='cached' for r in model_inventory()):raise RuntimeError('Qwen не найдена после загрузки')
        report('Файлы Qwen доступны',100)
    else:raise ValueError('Неизвестная модель')

def stream_blocks(path,args,block_size,timeout=1800,threads=2):
    """Fixed-size decoded blocks, bounded memory and watchdog; not an all-video RAM buffer."""
    with tempfile.TemporaryFile() as err:
        p=subprocess.Popen([ffmpeg_path(),'-v','error','-nostdin','-threads',str(threads),'-filter_threads',str(threads),'-i',str(path),*args],
                           stdout=subprocess.PIPE,stderr=err)
        timer=threading.Timer(timeout,lambda:p.kill() if p.poll() is None else None);timer.daemon=True;timer.start()
        try:
            while True:
                data=p.stdout.read(block_size)
                if not data:break
                yield data
            if p.wait()!=0:
                err.seek(0);raise RuntimeError('FFmpeg анализ: '+err.read(1200).decode(errors='replace'))
        finally:
            timer.cancel()
            if p.poll() is None:p.kill();p.wait()
            p.stdout.close()

def signals(path,duration,progress,motion=True,audio=True,threads=2,warnings=None):
    if not (motion or audio):return []
    import numpy as np
    # 0.5s granularity for short videos; adapt for long videos to at most 14400 windows.
    step=max(.5,math.ceil(duration/1800*2)/2)
    movement=[];rms=[]
    if warnings is None:warnings=[]
    if motion:
        progress('Анализ движения…')
        prior=None
        try:
            for raw in stream_blocks(path,['-an','-vf',f'fps=1/{step},scale=64:36,format=gray','-f','rawvideo','pipe:1'],2304,timeout=300,threads=threads):
                if len(raw)!=2304:break
                f=np.frombuffer(raw,np.uint8).astype(np.float32)
                movement.append(float(np.abs(f-prior).mean()) if prior is not None else 0.);prior=f
                if len(movement)%max(1,round(2/step))==0:progress(f'Анализ движения: {min(99,int(len(movement)*step/duration*100))}%')
        except RuntimeError:
            movement=[];warnings.append('Движение: не удалось декодировать видеодорожку.')
    if audio:
        progress('Анализ громкости…')
        try:
            for raw in stream_blocks(path,['-vn','-ac','1','-ar','8000','-f','s16le','pipe:1'],max(2,round(step*8000)*2),timeout=180,threads=threads):
                x=np.frombuffer(raw[:len(raw)//2*2],'<i2').astype(np.float32)/32768
                if len(x):rms.append(float(np.sqrt(np.mean(x*x))))
                if len(rms)%max(1,round(5/step))==0:progress(f'Анализ громкости: {min(99,int(len(rms)*step/duration*100))}%')
        except RuntimeError:
            rms=[];warnings.append('Громкость: звуковая дорожка недоступна.')
    movement=np.asarray(movement);rms=np.asarray(rms)
    channels=[x for x in (movement,rms) if len(x) and float(np.max(x))>1e-5]
    if not channels:return []
    score=np.zeros(max(map(len,channels)))
    for channel in channels:score[:len(channel)]+=np.clip(channel/max(float(np.percentile(channel,95)),.001),0,2)/len(channels)
    out=[]
    for i in np.argsort(score)[::-1]:
        t=float(i)*step
        if score[i]<.65 or len(out)>=40:break
        if t>=duration or any(abs(t-x['time'])<8 for x in out):continue
        out.append(dict(time=t,motion=round(float(movement[i]) if i<len(movement) else 0,2),audio=round(float(rms[i]) if i<len(rms) else 0,3),score=round(float(score[i]),2)))
    return out

def visual_track(path,duration,mode,progress=lambda x:None,threads=2):
    """Sample sequential frames rather than seeking/decompressing every sample.
    faces: trained Haar cascade. motion_track: classical frame-difference heuristic.
    """
    import numpy as np
    if mode not in ('faces','motion_track'):raise ValueError('Invalid tracking mode')
    step=max(.5,math.ceil(duration/240*2)/2);w,h=160,90
    # Keep source coordinates normalized. Stretch to fixed geometry only for motion samples.
    # Face detection should preserve aspect; pad to a known 320x320 and remove the padding.
    detector=None
    if mode=='faces':
        import cv2
        detector=face_cascade(cv2)
        if detector.empty():raise RuntimeError('Классификатор лиц недоступен')
        # Probe real rotated aspect and preserve it (face classification depends on shape).
        from export_engine import source_dimensions
        sw,sh=source_dimensions(ffmpeg_path(),path)
        f=min(320/sw,320/sh);w=max(2,round(sw*f/2)*2);h=max(2,round(sh*f/2)*2)
    track=[];prior_frame=None;center=None;miss=0
    for i,raw in enumerate(stream_blocks(path,['-an','-vf',f'fps=1/{step},scale={w}:{h},format=gray','-f','rawvideo','pipe:1'],w*h,threads=threads)):
        if len(raw)!=w*h:break
        frame=np.frombuffer(raw,np.uint8).reshape(h,w);detected=None
        t=min(duration,i*step)
        if mode=='faces':
            faces=detector.detectMultiScale(frame,scaleFactor=1.1,minNeighbors=5,minSize=(24,24))
            if len(faces):
                # Prefer continuity (near prior subject) rather than changing to every larger face.
                def quality(box):
                    x,y,fw,fh=box;cx=(x+fw/2)/w;cy=(y+fh/2)/h
                    return fw*fh/(1+8*((cx-center[0])**2+(cy-center[1])**2)) if center else fw*fh
                x,y,fw,fh=max(faces,key=quality);detected=((x+fw/2)/w,(y+fh/2)/h)
        elif prior_frame is not None:
            diff=np.abs(frame.astype(np.float32)-prior_frame.astype(np.float32))
            # A full-scene cut or global flash is not a moving subject.
            mask=diff>max(18,float(np.percentile(diff,75)))
            ratio=float(mask.mean())
            if .002<ratio<.45:
                ys,xs=np.nonzero(mask);weights=diff[ys,xs]
                detected=(float(np.average(xs,weights=weights))/w,float(np.average(ys,weights=weights))/h)
        prior_frame=frame.copy()
        if detected:
            center=detected if center is None or miss>=3 else tuple(.55*a+.45*b for a,b in zip(center,detected))
            miss=0;track.append(dict(time=round(t,3),x=round(center[0],4),y=round(center[1],4)))
        else:
            miss+=1
            if center is not None and miss<=2:track.append(dict(time=round(t,3),x=round(center[0],4),y=round(center[1],4)))
            elif center is not None and miss==3:track.append(dict(time=round(t,3),x=.5,y=.5));center=None
        progress(('Отслеживание лиц' if mode=='faces' else 'Трекинг движения')+f': {min(100,int(t/max(duration,.01)*100))}%')
    if not track:return []
    # Sample cap keeps FFmpeg command line within Windows limits, preserving endpoints.
    if len(track)>120:
        track=[track[round(i*(len(track)-1)/119)] for i in range(120)]
    return track

def clean_track(value):
    if not isinstance(value,list) or not value or len(value)>120:raise ValueError('Некорректная траектория кадрирования')
    rows=[];prev=-1
    for r in value:
        if not isinstance(r,dict):raise ValueError('Некорректная точка кадрирования')
        try:t,x,y=map(float,(r['time'],r['x'],r['y']))
        except (ValueError,TypeError,KeyError):raise ValueError('Некорректная точка кадрирования')
        if not all(map(math.isfinite,(t,x,y))) or not (prev<t<=86400 and t>=0 and 0<=x<=1 and 0<=y<=1):raise ValueError('Некорректная точка кадрирования')
        rows.append((t,x,y));prev=t
    return rows

def track_expression(points,axis):
    # Balanced if tree bounds nesting; safe numbers only, no user-provided FFmpeg syntax.
    def n(v):return f'{v:.6f}'
    def branch(a,b):
        if a==b:
            t,x,y=points[a];return n((x,y)[axis])
        if b==a+1:
            t=points[a][0];u=points[b][0];x=points[a][axis+1];y=points[b][axis+1]
            return f'{n(x)}+({n(y-x)})*clip((t-{n(t)})/{n(u-t)},0,1)'
        m=(a+b)//2
        return f'if(lt(t,{n(points[m][0])}),{branch(a,m)},{branch(m,b)})'
    return branch(0,len(points)-1)

def clean_captions(value):
    if not isinstance(value,list) or len(value)>6000:raise ValueError('Слишком много субтитров')
    out=[]
    for row in value:
        if not isinstance(row,dict):raise ValueError('Некорректные субтитры')
        try:a,b=float(row['start']),float(row['end']);text=row['text']
        except (ValueError,TypeError,KeyError):raise ValueError('Некорректные субтитры')
        if not isinstance(text,str) or not all(map(math.isfinite,(a,b))) or not 0<=a<b<=86400:raise ValueError('Некорректные субтитры')
        # Plain text, no ASS/HTML override tags or SRT control sequences.
        text=' '.join(text.replace('<','').replace('>','').replace('{','').replace('}','').replace('\\','').split())[:500]
        if text:out.append(dict(start=a,end=b,text=text))
    return sorted(out,key=lambda r:r['start'])

def output_captions(rows,ranges,rates,transitions):
    """Source cues -> output time. Crossfade switches captions at overlap midpoint."""
    rows=clean_captions(rows);out=[];elapsed=0
    for i,((a,b),rate,incoming) in enumerate(zip(ranges,rates,transitions)):
        d=(b-a)/rate;start=elapsed-incoming
        left=start+incoming/2;right=start+d-(transitions[i+1]/2 if i+1<len(transitions) else 0)
        for r in rows:
            if r['end']<=a:continue
            if r['start']>=b:break
            lo=max(left,start+(max(a,r['start'])-a)/rate);hi=min(right,start+(min(b,r['end'])-a)/rate)
            if hi-lo>=.04:out.append(dict(start=lo,end=hi,text=r['text']))
        elapsed=start+d
    # Resolve overlapping recognition cues without negative or overlapping subtitle durations.
    clean=[]
    for r in sorted(out,key=lambda x:x['start']):
        if clean:r['start']=max(r['start'],clean[-1]['end'])
        if r['end']-r['start']>=.04:clean.append(r)
    return clean

def srt(rows):
    def stamp(t):
        ms=max(0,round(t*1000));h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);sec,ms=divmod(ms,1000)
        return f'{h:02}:{m:02}:{sec:02},{ms:03}'
    return '\n\n'.join(f"{i}\n{stamp(r['start'])} --> {stamp(r['end'])}\n{r['text']}" for i,r in enumerate(rows,1))+'\n'


def scene_analysis_budget(duration):
    """A long source gets proportionally more time; lack of progress is handled separately."""
    duration=float(duration)
    if not math.isfinite(duration) or duration<=0:raise ValueError('Некорректная длительность видео')
    return min(14400,max(420,math.ceil(180+2*duration)))


class SceneDecodeError(RuntimeError):
    def __init__(self,message,deadline=False):
        super().__init__(message)
        self.deadline=deadline


def _scene_decode(path,duration,threshold,progress,threads,gpu,deadline,stall_timeout):
    """Sequential full-frame analysis; consume metadata as it is decoded, with bounded memory."""
    import re
    backend='GPU' if gpu else 'CPU'
    # A single stream avoids buffering frames in a split graph while waiting for rare cuts.
    graph="scale=160:-2:flags=fast_bilinear,select=gte(scene\\,0),metadata=print:key=lavfi.scene_score:file=-:direct=1"
    args=[ffmpeg_path(),'-hide_banner','-loglevel','error','-nostdin','-nostats',
          '-progress','pipe:1','-threads',str(threads),'-filter_threads',str(threads)]
    if gpu:args+=['-hwaccel','cuda']
    args+=['-i',str(path),'-map','0:V:0','-an','-sn','-vf',graph,'-f','null','-']
    progress(f'Поиск смены сцен ({backend}): запуск FFmpeg…')
    start=time.monotonic()
    with tempfile.TemporaryFile() as err:
        try:p=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=err,text=True,encoding='utf-8',errors='replace',bufsize=1,
                               creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        except OSError as exc:raise SceneDecodeError(f'Не удалось запустить FFmpeg ({backend}): {exc}') from exc
        stop=threading.Event()
        tracking={'heartbeat':start,'reason':None}
        def watchdog():
            while not stop.wait(.25):
                if p.poll() is not None:return
                now=time.monotonic()
                if now>=deadline:tracking['reason']='deadline'
                elif now-tracking['heartbeat']>=stall_timeout:tracking['reason']='stall'
                else:continue
                try:p.kill()
                except OSError:pass
                return
        watch=threading.Thread(target=watchdog,daemon=True);watch.start()
        cuts=[];timestamp=None;frames=0;processed=0.;last_report=0.
        try:
            for raw in p.stdout:
                line=raw.strip()
                m=re.search(r'pts_time:([\d.eE+-]+)',line)
                if m:
                    timestamp=float(m.group(1))
                    tracking['heartbeat']=time.monotonic()
                elif line.startswith('lavfi.scene_score=') and timestamp is not None:
                    if float(line.split('=',1)[1])>=threshold-1e-6 and .01<timestamp<duration-.01:
                        if not cuts or timestamp-cuts[-1]>=.08:cuts.append(timestamp)
                        if len(cuts)>5000:raise ValueError('Слишком много смен сцен. Уменьшите чувствительность.')
                    timestamp=None
                elif line.startswith('frame='):
                    try:n=int(line.split('=',1)[1].strip())
                    except ValueError:continue
                    if n>frames:frames=n;tracking['heartbeat']=time.monotonic()
                elif line.startswith('out_time_us='):
                    try:t=max(0.,int(line.split('=',1)[1])/1e6)
                    except ValueError:continue
                    if t>processed:processed=t;tracking['heartbeat']=time.monotonic()
                elif line.startswith('progress=') and frames:
                    now=time.monotonic()
                    if now-last_report>=.35 or line=='progress=end':
                        speed=processed/max(.01,now-start)
                        eta=int(max(0,duration-processed)/max(.01,speed))
                        pct=min(99,int(processed/duration*100))
                        progress(f'Поиск смены сцен ({backend}): {pct}% · {speed:.1f}x · осталось {eta//60}:{eta%60:02d} · найдено {len(cuts)}')
                        last_report=now
            rc=p.wait()
            state=tracking['reason'];pct=min(99,int(processed/duration*100))
            if state=='deadline':raise SceneDecodeError(f'FFmpeg ({backend}): исчерпан лимит анализа, обработано {pct}%. Выберите более короткий исходник.',deadline=True)
            if state=='stall':raise SceneDecodeError(f'FFmpeg ({backend}): нет новых кадров {stall_timeout:g} с, обработано {pct}%. Проверьте исходник и декодер.')
            if rc!=0 or not frames:
                err.seek(0,os.SEEK_END);size=err.tell();err.seek(max(0,size-1800))
                detail=' '.join(err.read().decode('utf-8',errors='replace').split())
                if not detail:detail='FFmpeg завершился без диагностического вывода' if rc else 'видеокадры не получены'
                raise SceneDecodeError(f'FFmpeg ({backend}, код {rc}): {detail[:900]}')
            progress(f'Смен сцен найдено: {len(cuts)}')
            return cuts
        finally:
            stop.set()
            if p.poll() is None:p.kill();p.wait()
            watch.join(timeout=1)
            p.stdout.close()


def scene_boundaries(path,duration,sensitivity,progress=lambda x:None,threads=2,*,prefer_gpu=None,stall_timeout=90,time_limit=None):
    """Full-frame scene scores, adaptive deadline, CPU fallback and real decode heartbeat."""
    sensitivity=float(sensitivity);duration=float(duration)
    if not math.isfinite(sensitivity) or not 1<=sensitivity<=100:raise ValueError('Чувствительность 1–100')
    budget=scene_analysis_budget(duration)
    deadline=time.monotonic()+(budget if time_limit is None else float(time_limit))
    threshold=.60-.0045*sensitivity
    prefer_gpu=os.name=='nt' if prefer_gpu is None else bool(prefer_gpu)
    if prefer_gpu:
        try:return _scene_decode(path,duration,threshold,progress,threads,True,deadline,stall_timeout)
        except SceneDecodeError as exc:
            if exc.deadline:raise
            progress('FFmpeg GPU недоступен: переход на CPU…')
    return _scene_decode(path,duration,threshold,progress,threads,False,deadline,stall_timeout)
