import subprocess, shutil, json, math, re, os, time, threading
from fractions import Fraction
from pathlib import Path
from codec_policy import registry

def output_settings(ff, source, opt, w, h):
    probe=subprocess.run([ff,'-hide_banner','-i',str(source)],capture_output=True,text=True,errors='replace').stderr
    video=next((x for x in probe.splitlines() if 'Video:' in x),'')
    dim=re.search(r'(?<![0-9])(\d{2,5})x(\d{2,5})(?![0-9])',video)
    fr=re.search(r'([0-9.]+) fps',video)
    dur=re.search(r'Duration: (\d+):(\d+):([0-9.]+)',probe)
    seconds=sum(float(x)*m for x,m in zip(dur.groups(),(3600,60,1))) if dur else 0
    res=opt.get('resolution','source'); fps=opt.get('fps','source')
    if res=='source': res=min(map(int,dim.groups())) if dim else 1080
    else: res=int(res)
    if fps=='source': fps=float(fr.group(1)) if fr else 30
    else: fps=float(fps)
    if not 2<=res<=8192 or not 1<=fps<=240: raise ValueError('Invalid resolution or FPS')
    w,h=max(2,round(w*res/1080/2)*2),max(2,round(h*res/1080/2)*2)
    codec=opt.get('codec','h264'); mode=opt.get('mode','auto')
    if codec not in ('h264','hevc') or mode not in ('auto','quality','balanced','small','manual'): raise ValueError('Invalid export settings')
    rate=float(opt.get('bitrate',0)); quality={'quality':15,'balanced':21,'small':27}.get(mode,23)
    if mode=='auto': rate=max(.15,min(100,Path(source).stat().st_size*8/seconds/1e6-.192)) if seconds else 5
    elif mode!='manual': rate=0
    if mode=='manual' and not .1<=rate<=100: raise ValueError('Укажите битрейт 0.1–100 Мбит/с')
    return w,h,fps,codec,quality,rate

def thread_budget(profile='balanced'):
    # Real limits for FFmpeg's decoder, filters and software encoder; never
    # change output resolution, FPS, bitrate or quality preset.
    available=max(1,os.cpu_count() or 1)
    limits=(4,6,8) if profile=='maximum' else (2,3,4)
    return tuple(min(available,n) for n in limits)

def hardware_unavailable(name,error,ff=None):
    registry.record(ff,name,False,error)

def encoder_options(codec,quality,rate,profile="balanced",ff=None,preference='auto'):
    for name in registry.candidates(ff,codec,preference):
        backend='cpu' if name.startswith('libx') else name.rsplit('_',1)[1]
        args=['-c:v',name]
        if backend=='nvenc':args+=['-preset','p4']
        elif backend=='qsv':args+=['-preset','veryfast']
        elif backend=='cpu':args+=['-preset','veryfast','-threads',str(thread_budget(profile)[2])]
        if rate:
            k=str(round(rate*1000))+'k';args+=['-b:v',k,'-maxrate',k,'-bufsize',str(round(rate*2000))+'k']
            if backend=='nvenc':args+=['-rc','vbr']
        elif backend=='amf':args+=['-rc','cqp','-qp_i',str(quality),'-qp_p',str(quality)]
        else:args+=[{'nvenc':'-cq','qsv':'-global_quality','cpu':'-crf'}[backend],str(quality)]
        yield args

def audio_filters(options):
    if not isinstance(options,dict):return []
    filters=[]
    if options.get('denoise') is True:filters.append('afftdn=nr=12')
    if options.get('voice') is True:filters.extend(['highpass=f=90','lowpass=f=8000','acompressor=threshold=0.125:ratio=3:attack=20:release=250'])
    if options.get('normalize') is True:filters.extend(['loudnorm=I=-16:TP=-1.5:LRA=11','aresample=48000'])
    if filters:filters.append("aeval=exprs='if(isnan(val(ch))+isinf(val(ch)),0,val(ch))':c=same")
    return filters

def part_speed(part):
    """Source seconds per output second; reject invalid rates rather than silently changing them."""
    try: rate=float(part.get('speed',1))
    except (TypeError,ValueError): raise ValueError('Invalid segment speed')
    if not math.isfinite(rate) or not .25<=rate<=4: raise ValueError('Invalid segment speed (0.25–4)')
    return rate

def part_transition(part, previous_duration, duration, fps):
    """Incoming crossfade in output seconds; absent means a hard cut."""
    try: value=float(part.get('transition',0))
    except (TypeError,ValueError): raise ValueError('Invalid transition duration')
    if not math.isfinite(value) or value<0 or value>min(5,previous_duration/2,duration/2):
        raise ValueError('Invalid transition duration')
    return min(round(value*fps),math.floor(min(5,previous_duration/2,duration/2)*fps+1e-8))/fps if value else 0

def tempo_filters(rate):
    factors=[]
    while rate>2: factors.append(2); rate/=2
    while rate<.5: factors.append(.5); rate/=.5
    if rate!=1: factors.append(rate)
    return ''.join(f',atempo={factor}' for factor in factors)

def part_audio(part, duration):
    """Per-cut gain (0–100%) and fades, in seconds. Old cuts are unchanged."""
    def number(key,default,maximum):
        try: value=float(part.get(key,default))
        except (TypeError,ValueError): raise ValueError('Некорректная настройка громкости')
        if not math.isfinite(value): raise ValueError('Некорректная настройка громкости')
        return max(0,min(maximum,value))
    return number('gain',1,1),number('fadeIn',0,min(10,duration/2)),number('fadeOut',0,min(10,duration/2))

def color_filter(options):
    if not isinstance(options,dict):return ''
    def bounded(k,default,lo,hi):
        try:
            v=float(options.get(k,default))
            return max(lo,min(hi,v)) if math.isfinite(v) else default
        except (TypeError,ValueError):return default
    brightness=bounded('brightness',0,-.4,.4);contrast=bounded('contrast',1,.5,2);saturation=bounded('saturation',1,0,2)
    return f'eq=brightness={brightness}:contrast={contrast}:saturation={saturation},' if (brightness,contrast,saturation)!=(0,1,1) else ''

def track_number(item,key,default,lo,hi):
    try: value=float(item.get(key,default))
    except (TypeError,ValueError): raise ValueError('Invalid track '+key)
    if not math.isfinite(value) or not lo<=value<=hi: raise ValueError('Invalid track '+key)
    return value

def track_settings(item, output_duration):
    """Additional tracks use independent source and output clocks."""
    start=track_number(item,'start',0,0,output_duration)
    length=track_number(item,'duration',0,.001,86400)
    trim=track_number(item,'sourceIn',0,0,86400)
    gain=track_number(item,'gain',1,0,1)
    x=track_number(item,'x',50,0,100); y=track_number(item,'y',50,0,100)
    scale=track_number(item,'scale',35,1,200)
    raw=item.get('keyframes',[])
    if not isinstance(raw,list) or len(raw)>32: raise ValueError('Invalid keyframes')
    keys=[]
    for k in raw:
        if not isinstance(k,dict): raise ValueError('Invalid keyframe')
        t=track_number(k,'t',0,0,length)
        keys.append(dict(t=t,x=track_number(k,'x',x,0,100),y=track_number(k,'y',y,0,100),gain=track_number(k,'gain',gain,0,1)))
    keys.sort(key=lambda k:k['t'])
    if any(a['t']>=b['t'] for a,b in zip(keys,keys[1:])):raise ValueError('Duplicate keyframe time')
    if start>=output_duration:raise ValueError('Track starts outside output')
    return start,min(length,output_duration-start),trim,gain,x,y,scale,keys

def key_expression(keys,name,default,clock='t'):
    """Piecewise-linear interpolation in track-local seconds; hold outside keys."""
    if not keys:return str(default)
    result=str(keys[-1][name])
    for a,b in reversed(list(zip(keys,keys[1:]))):
        result=f"if(lt({clock},{b['t']}),{a[name]}+({b[name]-a[name]})*({clock}-{a['t']})/{b['t']-a['t']},{result})"
    return f"if(lt({clock},{keys[0]['t']}),{keys[0][name]},{result})"

def source_dimensions(ff, source):
    probe=subprocess.run([ff,'-hide_banner','-i',str(source)],capture_output=True,text=True,errors='replace').stderr
    video=next((x for x in probe.splitlines() if 'Video:' in x),'')
    dim=re.search(r'(?<![0-9])(\d{2,5})x(\d{2,5})(?![0-9])',video)
    if not dim: raise ValueError('Не удалось определить размер видео')
    w,h=map(int,dim.groups())
    # FFmpeg auto-rotates decoded frames.
    rot=re.search(r'rotation of (-?[\d.]+) degrees',probe)
    if rot and int(round(float(rot.group(1))))%180: w,h=h,w
    return w,h

def canvas_dimensions(ratio, sw, sh):
    try:
        if ratio=='original': q=sw/sh
        else:
            a,b=map(float,str(ratio).split(':')); q=a/b
        if not math.isfinite(q) or not .25<=q<=4: raise ValueError()
    except (ValueError,ZeroDivisionError,TypeError): raise ValueError('Недопустимое соотношение сторон (1:4 — 4:1)')
    return (round(1080*q/2)*2,1080) if q>=1 else (1080,round(1080/q/2)*2)

def framing_crop(ff,source,cfg,sw,sh):
    if not cfg.get('cropBars'): return (sw,sh,0,0)
    explicit=cfg.get('frameCrop')
    if isinstance(explicit,dict):
        try:
            x,y,w,h=[float(explicit[k]) for k in ('x','y','w','h')]
            if all(math.isfinite(v) for v in (x,y,w,h)) and 0<=x<1 and 0<=y<1 and .3<=w<=1 and .3<=h<=1 and x+w<=1.001 and y+h<=1.001:
                even=lambda v:max(0,round(v/2)*2)
                x,y=even(x*sw),even(y*sh)
                return min(sw-x,even(w*sw)),min(sh-y,even(h*sh)),x,y
        except (ValueError,TypeError,KeyError): pass
    # Conservative fallback for queued files without a decoded browser preview.
    try:
        p=subprocess.run([ff,'-hide_banner','-ss','0','-i',str(source),'-t','3','-vf','fps=4,cropdetect=limit=25:round=2:reset=0','-an','-f','null','-'],capture_output=True,text=True,errors='replace',timeout=25)
        crops=re.findall(r'crop=(\d+):(\d+):(\d+):(\d+)',p.stderr)
        if len(crops)>=3:
            from collections import Counter
            (w,h,x,y),n=Counter(tuple(map(int,c)) for c in crops).most_common(1)[0]
            valid=(n>=len(crops)*.5 and w>=sw*.35 and h>=sh*.35 and 0<=x<=sw-w and 0<=y<=sh-h and abs(x-(sw-w-x))<=max(4,sw*.035) and abs(y-(sh-h-y))<=max(4,sh*.035))
            if valid and (sw-w>=sw*.07 or sh-h>=sh*.07):return w,h,x,y
    except (OSError,subprocess.TimeoutExpired): pass
    return sw,sh,0,0

def render(files, cfg, out, progress=lambda x:None, metrics=None, profile="balanced"):
    import tempfile
    # Captions use a private temporary workdir; input and output paths remain absolute.
    files=[Path(x).resolve() for x in files];out=Path(out).resolve()
    with tempfile.TemporaryDirectory(prefix='cf-render-') as work:
        return _render(files,cfg,out,progress,metrics,profile,Path(work))

def _render(files, cfg, out, progress, metrics, profile, work):
    from upgrade import clean_track,track_expression,output_captions,srt
    try:
        import imageio_ffmpeg
        ff=imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        ff=shutil.which('ffmpeg')
    if not ff: raise RuntimeError('Запустите UPDATE.bat для установки FFmpeg')
    sw,sh=source_dimensions(ff,files[0])
    w,h=canvas_dimensions(cfg['ratio'],sw,sh)
    opt=cfg.get('output',{})
    w,h,fps,codec_name,quality,bitrate=output_settings(ff,files[0],opt,w,h)
    if cfg.get('whole_source') is True:
        probe=subprocess.run([ff,'-hide_banner','-i',str(files[0])],capture_output=True,text=True,errors='replace',timeout=30).stderr
        match=re.search(r'Duration: (\d+):(\d+):([0-9.]+)',probe)
        if not match:raise ValueError('Не удалось определить длительность видео')
        cfg.update(start=0,end=sum(float(x)*m for x,m in zip(match.groups(),(3600,60,1))),parts=None)
    a,b=map(float,(cfg['start'],cfg['end'])); d=b-a
    if not 0<=a<b or not math.isfinite(d): raise ValueError('Invalid duration')
    parts=cfg.get('parts') or [{'start':a,'end':b}]
    ranges=[(float(x['start']),float(x['end'])) for x in parts]
    if any(not (0<=x<y and math.isfinite(y)) for x,y in ranges): raise ValueError('Invalid parts')
    rates=[part_speed(p) for p in parts]
    durations=[(y-x)/rate for (x,y),rate in zip(ranges,rates)]
    transitions=[part_transition(p,durations[i-1] if i else 0,durations[i],fps) for i,p in enumerate(parts)]
    d=sum(durations)-sum(transitions)
    settings=[part_audio(p,duration) for p,duration in zip(parts,durations)]
    part_colors=[color_filter(p.get('color')) for p in parts]
    reframe=clean_track(cfg['reframe']) if cfg.get('reframe') else None
    multi=bool(reframe) or len(ranges)>1 or any(a!=(1,0,0) for a in settings) or any(rate!=1 for rate in rates) or any(part_colors)
    decoder_threads,filter_threads,_=thread_budget(profile)
    args=[ff,'-hide_banner','-loglevel','error','-y','-progress','pipe:1','-nostats','-filter_complex_threads',str(filter_threads),'-threads',str(decoder_threads),'-ss',str(ranges[0][0] if not multi else 0),'-i',str(files[0])]
    scale=max(.2,min(2,float(cfg['scale'])/100))
    fw,fh=max(2,round(w*scale/2)*2),max(2,round(h*scale/2)*2)
    crop_w,crop_h,crop_x,crop_y=(sw,sh,0,0) if reframe else framing_crop(ff,files[0],cfg,sw,sh)
    crop=f'crop={crop_w}:{crop_h}:{crop_x}:{crop_y},' if (crop_w,crop_h,crop_x,crop_y)!=(sw,sh,0,0) else ''
    crop+=color_filter(cfg.get('colorAdjust'))
    fit='increase' if cfg.get('frameFit')=='cover' else 'decrease'
    blur=max(0,min(120,float(cfg['blur'])))
    # Cover the canvas without distorting the background; keep the foreground's real aspect.
    front=f'scale={fw}:{fh}:force_original_aspect_ratio={fit}:force_divisible_by=2,setsar=1'
    if blur:
        bw,bh=round(w*1.1/2)*2,round(h*1.1/2)*2
        qw,qh=max(2,round(w/8)*2),max(2,round(h/8)*2)
        bg=f'scale={bw}:{bh}:force_original_aspect_ratio=increase:force_divisible_by=2,crop={w}:{h},scale={qw}:{qh},gblur=sigma={max(.1,blur*w/1080/4)},scale={w}:{h},setsar=1'
        f=[f'[0:v]fps={fps},{crop}setsar=1,split[bg][fg]',f'[bg]{bg}[back]',f'[fg]{front}[front]',f'[back][front]overlay=(W-w)/2:(H-h)/2[v0]']
    else:
        # A solid black base of the exact output size, with the same frame geometry.
        f=[f'[0:v]fps={fps},{crop}setsar=1,split[bg][fg]',f'[bg]scale={w}:{h},drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill,setsar=1[back]',f'[fg]{front}[front]',f'[back][front]overlay=(W-w)/2:(H-h)/2[v0]']
    last='v0'
    audio='0:a?'
    if multi:
        probe=subprocess.run([ff,'-hide_banner','-i',str(files[0])],capture_output=True,text=True,errors='replace')
        has_audio='Audio:' in probe.stderr
        pre=[]; labels=[]
        if reframe:
            # Crop follows source-time centers BEFORE timing/rate operations, including repeated cuts.
            q=w/h
            cw=max(2,min(sw,int(min(sw,sh*q)/2)*2));ch=max(2,min(sh,int(min(sh,sw/q)/2)*2))
            xx=track_expression(reframe,0);yy=track_expression(reframe,1)
            base=f"[0:v]crop={cw}:{ch}:x='clip(iw*({xx})-ow/2,0,iw-ow)':y='clip(ih*({yy})-oh/2,0,ih-oh)'"
            if len(ranges)>1:base+=f',split={len(ranges)}'+''.join(f'[rf{i}]' for i in range(len(ranges)))
            else:base+='[rf0]'
            pre.append(base)
        for i,(x,y) in enumerate(ranges):
            rate=rates[i]; duration=durations[i]
            pre.append(f'[{"rf"+str(i) if reframe else "0:v"}]trim=start={x}:end={y},setpts=(PTS-STARTPTS)/{rate},fps={fps},tpad=stop_mode=clone:stop_duration={duration},trim=duration={duration},setpts=PTS-STARTPTS,fps={fps},{part_colors[i]}format=yuv420p[pv{i}]');labels.append(f'[pv{i}]')
            if has_audio:
                gain,fadein,fadeout=settings[i]
                chain=f'[0:a]atrim=start={x}:end={y},asetpts=PTS-STARTPTS'+tempo_filters(rate)+f',apad,atrim=duration={duration}'
                if gain!=1:chain+=f',volume={gain}'
                if fadein:chain+=f',afade=t=in:st=0:d={fadein}'
                if fadeout:chain+=f',afade=t=out:st={duration-fadeout}:d={fadeout}'
                pre.append(chain+f'[pa{i}]');labels.append(f'[pa{i}]')
        if any(transitions):
            v='pv0'; a='pa0'; elapsed=durations[0]
            for i in range(1,len(ranges)):
                t=transitions[i]; nv=f'jv{i}'; na=f'ja{i}'
                if t:
                    pre.append(f'[{v}][pv{i}]xfade=transition=fade:duration={t}:offset={elapsed-t},fps={fps}[{nv}]')
                    if has_audio: pre.append(f'[{a}][pa{i}]acrossfade=d={t}[{na}]')
                else:
                    pre.append(f'[{v}][pv{i}]concat=n=2:v=1:a=0,fps={fps}[{nv}]')
                    if has_audio: pre.append(f'[{a}][pa{i}]concat=n=2:v=0:a=1[{na}]')
                v,a=nv,na; elapsed+=durations[i]-t
            pre.append(f'[{v}]null[joined]')
            if has_audio: pre.append(f'[{a}]anull[joined_audio]')
        else:
            pre.append(''.join(labels)+f'concat=n={len(ranges)}:v=1:a={int(has_audio)}[joined]'+('[joined_audio]' if has_audio else ''))
        f[0]=f[0].replace('[0:v]','[joined]',1);f=pre+f
        audio='[joined_audio]' if has_audio else '0:a?'

    filters=audio_filters(cfg.get('audioFilters'))
    if filters:
        if not multi:
            probe=subprocess.run([ff,'-hide_banner','-i',str(files[0])],capture_output=True,text=True,errors='replace')
            has_audio='Audio:' in probe.stderr
        if has_audio:
            f.append((audio if audio.startswith('[') else '[0:a:0]')+','.join(filters)+'[processed_audio]')
            audio='[processed_audio]'

    track_audio=[]
    for i,item in enumerate(cfg['layers'],1):
        if item.get('kind') in ('track-video','track-audio'):
            start,length,trim,gain,x,y,scale,keys=track_settings(item,d)
            args+=['-threads','1','-i',str(files[i])]
            probe=subprocess.run([ff,'-hide_banner','-i',str(files[i])],capture_output=True,text=True,errors='replace',timeout=30).stderr
            if item['kind']=='track-video':
                if 'Video:' not in probe:raise ValueError('Video track has no video')
                width=max(2,round(w*scale/200)*2)
                # setpts uses output clock; overlay expressions use the same clock minus track start.
                xx=key_expression(keys,'x',x,f'(t-{start})');yy=key_expression(keys,'y',y,f'(t-{start})')
                f.append(f'[{i}:v]trim=start={trim}:duration={length},setpts=PTS-STARTPTS+{start}/TB,fps={fps},scale={width}:-2,setsar=1,format=rgba[trackv{i}]')
                f.append(f"[{last}][trackv{i}]overlay=x='W*({xx})/100-w/2':y='H*({yy})/100-h/2':eof_action=pass:repeatlast=0:enable='gte(t,{start})*lt(t,{start+length})'[v{i}]")
                last=f'v{i}'
            if 'Audio:' in probe:
                expr=key_expression(keys,'gain',gain)
                f.append(f"[{i}:a:0]atrim=start={trim}:duration={length},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume='{expr}':eval=frame,adelay={round(start*1000)}:all=1,apad,atrim=duration={d}[tracka{i}]")
                track_audio.append(f'[tracka{i}]')
            elif item['kind']=='track-audio':raise ValueError('Audio track has no audio')
            continue
        image=item['kind']=='image'; repeat=float(item.get('repeat',0)); start=max(0,float(item.get('start',0)))
        if image: args+=['-framerate','1']
        elif repeat>0: args+=['-stream_loop','-1','-t',str(d)]
        args+=['-threads','1','-i',str(files[i])]
        width=max(2,round(w*float(item['scale'])/200)*2); x=float(item['x'])/100;y=float(item['y'])/100
        chain=f'[{i}:v]'+('' if image else f'fps={fps},')+f'scale={width}:'+'-2'+',setsar=1,format=rgba'
        c=item.get('chroma') or cfg.get('chroma',{})
        if c.get('enabled') and (not image or 'chroma' in item):
            color={'black':'000000','green':'00ff00'}.get(c['mode'],c['color'].lstrip('#')); color=''.join(k for k in color if k in '0123456789abcdefABCDEF')[:6]
            chain+=f',colorkey=0x{color}:{max(.01,min(1,float(c["threshold"])/255))}:{max(0,min(1,float(c["feather"])/255))}'
        if not image: chain+=f',setpts=PTS-STARTPTS+{start}/TB'
        f.append(chain+f'[l{i}]'); enable='' if image and start==0 else f":enable='gte(t,{start})'"
        f.append(f'[{last}][l{i}]overlay=W*{x}-w/2:H*{y}-h/2:eof_action={'repeat' if image else 'pass'}:repeatlast={1 if image else 0}{enable}[v{i}]');last=f'v{i}'
    if track_audio:
        if not multi:
            has_audio='Audio:' in subprocess.run([ff,'-hide_banner','-i',str(files[0])],capture_output=True,text=True,errors='replace').stderr
        if has_audio:
            source_audio=audio if audio.startswith('[') else '[0:a:0]'
            f.append(source_audio+f'aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration={d}[main_audio]')
        else:
            f.append(f'anullsrc=r=48000:cl=stereo,atrim=duration={d}[main_audio]')
        f.append('[main_audio]'+''.join(track_audio)+f'amix=inputs={1+len(track_audio)}:duration=first:normalize=0,alimiter=limit=0.95:level=0:latency=1[mixed_audio]')
        audio='[mixed_audio]'
    if cfg.get('captions'):
        rows=output_captions(cfg['captions'],ranges,rates,transitions)
        if rows:
            (work/'captions.srt').write_text(srt(rows),encoding='utf-8')
            f.append(f"[{last}]subtitles=filename=captions.srt:force_style='FontName=Arial,FontSize=18,Outline=2,Shadow=0,Alignment=2,MarginV=25'[captioned]")
            last='captioned'
    f.append(f'[{last}]setsar=1[outv]'); last='outv'
    graph=';'.join(f)
    # Keep many tracking points/parts below Windows' process command line limit.
    if len(graph)>12000:
        (work/'filters.txt').write_text(graph,encoding='utf-8')
        filter_args=['-filter_complex_script','filters.txt']
    else:filter_args=['-filter_complex',graph]
    base=args+filter_args+['-map',f'[{last}]','-map',audio,'-t',str(d),'-r',str(fps),'-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart']
    for codec in encoder_options(codec_name,quality,bitrate,profile,ff,cfg.get('_encoder_preference','auto')):
        import tempfile
        print('ClipForge encoder:',codec[1],flush=True)
        progress(0)
        with tempfile.TemporaryFile() as err:
            p=subprocess.Popen(base+codec+[str(out)],stdout=subprocess.PIPE,stderr=err,text=True,cwd=work)
            sample={}
            for line in p.stdout:
                key,sep,value=line.strip().partition('=')
                if not sep:continue
                if key in ('out_time_us','fps','speed'):
                    try:
                        val=float(value.rstrip('x'))
                        if math.isfinite(val):sample[key]=val
                    except ValueError:pass
                if key=='out_time_us' and 'out_time_us' in sample:
                    progress(max(0,min(99,int(sample['out_time_us']/1e6/d*100))))
                if key=='progress' and metrics is not None:
                    speed=sample.get('speed',0)
                    eta=max(0,(d-sample.get('out_time_us',0)/1e6)/speed) if speed>0 else None
                    metrics(sample.get('fps'),eta)
                    sample={}
            if p.wait()==0:
                registry.record(ff,codec[1],True);return d
            err.seek(0); error=err.read().decode(errors='replace'); hardware_unavailable(codec[1],error,ff); print(error[-2000:],flush=True)
    raise RuntimeError(error[-2000:])
