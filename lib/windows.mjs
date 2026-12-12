import {spawn} from 'node:child_process';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

export const appDir = fileURLToPath(new URL('../',import.meta.url));
// Packaged Windows launchers can virtualize LocalAppData to a package-specific
// path. Use one real home folder for the launcher, desktop and Sync sessions.
export const dataDir = path.join(os.homedir(),'.notebridge');
export const homeURL = 'http://127.0.0.1:48761/';
const powershell = path.join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');

function runPS(command, stdin='', env={}, timeout=15000) {
  return new Promise((resolve,reject)=>{
    const encoded = Buffer.from("$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);"+command,'utf16le').toString('base64');
    const proc=spawn(powershell,['-NoProfile','-NonInteractive','-STA','-EncodedCommand',encoded],
      {windowsHide:true,env:{...process.env,...env},timeout,stdio:['pipe','pipe','ignore']});
    let result='';
    proc.stdout.setEncoding('utf8').on('data',part=>{result+=part});
    proc.on('error',reject);
    proc.on('close',code=>code===0?resolve(result.trim()):reject(new Error('Windows 작업을 완료하지 못했습니다.')));
    proc.stdin.on('error',()=>{}); proc.stdin.end(stdin);
  });
}

export function browse() {
  return runPS(`
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $owner = [System.Windows.Forms.Form]::new()
    $owner.TopMost=$true
    $dlg = [System.Windows.Forms.FolderBrowserDialog]::new()
    $dlg.Description = 'Obsidian 보관함 또는 마크다운 폴더 선택'
    if ($dlg.ShowDialog($owner) -eq 'OK') { [Console]::Write($dlg.SelectedPath) }
    $dlg.Dispose()
    $owner.Dispose()
  `,'',{},240000);
}

export function showSync() {
  return runPS(`Start-Process -WindowStyle Normal -FilePath $env:NB_NODE -WorkingDirectory $env:NB_DIR -ArgumentList 'sync.mjs'`,
    '',{NB_NODE:process.execPath,NB_DIR:appDir});
}

export function showBrowser(fragment='') {
  const url=homeURL+fragment;
  if(process.platform==='win32') return runPS('Start-Process -FilePath $env:NB_URL','',{NB_URL:url});
  spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore',detached:true}).on('error',()=>{}).unref();
}

// The plaintext is never included in a process command line or a file.
async function dpapi(input,encrypt) {
  const action=encrypt?'Protect':'Unprotect';
  const result=await runPS(`
    Add-Type -AssemblyName System.Security
    $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $result=[Security.Cryptography.ProtectedData]::${action}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Write([Convert]::ToBase64String($result))
  `,encrypt?Buffer.from(input).toString('base64'):input);
  if(!result) throw new Error();
  return encrypt?result:Buffer.from(result,'base64').toString();
}

export function credentials(dir){
  const secrets=new Map(), saved=new Set();
  function filename(id){return path.join(dir, id+'.dpapi')}
  return {
    async load(defs) {
      const failed=[];
      await Promise.all(defs.filter(d=>d.env).map(async d=>{
        try {
          const input=await fs.readFile(filename(d.id),'utf8');
          secrets.set(d.id,await dpapi(input,false)); saved.add(d.id);
        } catch(e) { if(e.code!=='ENOENT') failed.push(d.name) }
      }));
      return failed;
    },
    async put(id,key,remember) {
      if(!/^(openai|anthropic|gemini)$/.test(id)) throw new Error();
      if(key && remember){
        const cipher=await dpapi(key,true);
        await fs.writeFile(filename(id),cipher,{mode:0o600});
        saved.add(id);
      } else {
        await fs.rm(filename(id),{force:true});
        saved.delete(id);
      }
      if(key) secrets.set(id,key); else secrets.delete(id);
    },
    get(d){return secrets.get(d.id)||process.env[d.env]||''},
    status(d){return saved.has(d.id)?'saved':secrets.has(d.id)?'session':process.env[d.env]?'env':''}
  }
}
