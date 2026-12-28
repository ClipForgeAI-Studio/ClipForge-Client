"""Offline, explicit CLIENT update; preserve profiles, presets, and installed Python."""
import hashlib,json,os,shutil,socket,sys,tempfile
from pathlib import Path
from datetime import datetime
source=Path(__file__).resolve().parent
managed=('auto_scan.py','batch.js','codec_policy.py','edition_config.py','edition_ui.js','editor.js','export_engine.py','index.html','pro.js','release_security.py','server.py','source_pool.py','themes.js','upgrade.py','updater.py')
runtime=('START_CLIENT.bat','INSTALL_CLIENT.bat','INSTALL_AI.bat','requirements-client.txt','README_CLIENT_RU.txt')
def load(root):return json.loads((root/'version.json').read_text(encoding='utf-8'))
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def update(target):
    target=Path(target).resolve()
    if not target.is_dir() or target==source:raise ValueError('Choose the existing CLIENT folder, not the extracted update.')
    old,new=load(target),load(source)
    if old.get('edition')!='CLIENT' or new.get('edition')!='CLIENT':raise ValueError('CLIENT only; OWNER will not be changed.')
    version=lambda x:tuple(map(int,x.split('.')))
    if version(old['version'])>=version(new['version']):raise ValueError('The update is not newer than the installed version.')
    if set(new['files'])!=set(managed) or any(digest(source/f)!=new['files'][f] for f in managed):raise ValueError('Update files are damaged.')
    if not (target/'server.py').is_file():raise ValueError('Invalid CLIENT folder.')
    # Avoid touching the live instance; port can be 18766 from the older workaround.
    for port in (8766,*range(18766,18776)):
        try:
            import urllib.request
            with urllib.request.urlopen('http://127.0.0.1:'+str(port)+'/api/edition',timeout=.35) as r:
                if json.loads(r.read(65536)).get('edition')=='CLIENT':raise RuntimeError('CLIENT is still running. Close its server/CMD and try again.')
        except RuntimeError:raise
        except Exception:pass
    print('Existing CLIENT:',target);print('Version:',old['version'],'->',new['version'])
    if input('All exports stopped and CLIENT server closed? Type YES: ').strip().upper()!='YES':raise ValueError('Cancelled.')
    names=(*managed,*runtime,'version.json')
    backup=Path(tempfile.mkdtemp(prefix='cf642_backup_'+datetime.now().strftime('%Y%m%d_%H%M%S')+'_',dir=target))
    for f in names:
        if (target/f).is_file():shutil.copy2(target/f,backup/f)
    changed=[]
    try:
        for f in names:
            changed.append(f)
            tmp=target/('.cf642-'+f+'.tmp')
            shutil.copy2(source/f,tmp);os.replace(tmp,target/f)
        if any(digest(target/f)!=new['files'][f] for f in managed):raise RuntimeError('Verification failed')
    except BaseException:
        for f in changed:
            if (backup/f).exists():shutil.copy2(backup/f,target/f)
            else:(target/f).unlink(missing_ok=True)
            (target/('.cf642-'+f+'.tmp')).unlink(missing_ok=True)
        raise
    print('Updated successfully. Backup:',backup)
    print('Start START_CLIENT.bat in the existing CLIENT folder.')
if __name__=='__main__':
    try:update(input('Existing CLIENT folder: ').strip().strip('"'))
    except Exception as e:print('Error:',e);sys.exit(1)
