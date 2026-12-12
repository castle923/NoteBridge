import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {existsSync, promises as fs} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {appDir,dataDir,showBrowser} from './lib/windows.mjs';

const dir=path.join(appDir,'sync');
const cli=path.join(dir,'node_modules','obsidian-headless','cli.js');
const profile=path.join(dataDir,'Headless');
const imports=path.join(dataDir,'Imports');

function input(prompt){
  // On Windows a pending console read can survive readline.close() and steal
  // the first line from the next process. Only a child ever reads the terminal.
  const question=`
    const rl=require('node:readline').createInterface({input:process.stdin,output:process.stderr});
    rl.question(process.argv[1],answer=>{rl.close();process.stdout.write(answer)});
  `;
  const result=spawnSync(process.execPath,['-e',question,prompt],{
    stdio:['inherit','pipe','inherit'],encoding:'utf8',shell:false});
  return result.status===0?result.stdout.trim():'';
}
function run(args,env=process.env,json=false){
  const result=spawnSync(process.execPath,args,{cwd:dir,env,encoding:'utf8',
    stdio:json?['ignore','pipe','inherit']:'inherit',shell:false});
  if(result.status!==0) throw new Error('이 단계에서 중단했습니다. 위 도구의 메시지를 확인하세요.');
  if(json) return JSON.parse(result.stdout);
}

// Loading the JS module alone succeeds even when npm skipped the native build.
export function sqliteReady(cwd=dir){
  return spawnSync(process.execPath,['-e',"new (require('better-sqlite3'))(':memory:').close()"],
    {cwd,stdio:'ignore',shell:false}).status===0;
}
function ensureCli(){
  const npm=path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js');
  if(!existsSync(cli)){
    console.log('공식 obsidian-headless 패키지를 이 프로그램의 sync 폴더에 설치합니다.');
    run([npm,'ci','--ignore-scripts','--no-fund','--no-audit']);
  }
  if(!sqliteReady()){
    console.log('동기화에 필요한 SQLite 모듈을 이 PC의 Node.js 버전에 맞춰 설치합니다.');
    run([npm,'rebuild','better-sqlite3','--ignore-scripts=false','--no-fund','--no-audit']);
    if(!sqliteReady()) throw new Error('SQLite 모듈을 열지 못했습니다. Node.js 24 LTS와 인터넷 연결을 확인하세요.');
  }
}

// The CLI keys both its config and its SQLite state by remote vault ID alone.
// Isolate it from other CLI sessions, including any inherited login token.
export function profileEnv(home,source=process.env){
  const env=Object.fromEntries(Object.entries(source).filter(([name])=>
    !/^(USERPROFILE|HOME|XDG_CONFIG_HOME|OBSIDIAN_AUTH_TOKEN)$/i.test(name)));
  return {...env,USERPROFILE:home,HOME:home,XDG_CONFIG_HOME:home};
}

function ob(...args){return run([cli,...args],profileEnv(profile),args.includes('--json'))}

export function checkDownload(config,target){
  if(config?.syncMode!=='pull-only'||config.vaultPath!==target||
     !Array.isArray(config.configs)||config.configs.length!==0)
    throw new Error('내려받기 전용 설정을 확인할 수 없어 동기화를 시작하지 않았습니다.');
}

// Clean up only the official client's link in our private profile.
// A previous interrupted run may still have one. An old state.db paired with
// a new empty folder would make pull-only skip unchanged remote notes.
export function clearLinks(base,command=ob){
  const {vaults}=command('sync-list-local','--json');
  for(const {path:local,id} of vaults){
    if(!/^[a-zA-Z0-9_-]+$/.test(id)||path.dirname(local)!==base||!/^Sync-[a-zA-Z0-9_-]+$/.test(path.basename(local)))
      throw new Error('예상하지 못한 기존 연결이 있습니다. 다른 보관함을 보호하기 위해 중단했습니다.');
    command('sync-unlink','--path',local);
  }
}

async function download(target){
  const child=spawn(process.execPath,[cli,'sync','--path',target],{
    cwd:dir,env:profileEnv(profile),stdio:['ignore','pipe','inherit'],shell:false});
  // CLI 0.0.14 also exits with code 0 after Ctrl+C. Check its completion line.
  let complete=false;
  const closed=once(child,'close');
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  lines.on('line',line=>{console.log(line); if(line==='Fully synced')complete=true});
  const [status]=await closed;
  if(status!==0||!complete)throw new Error('내려받기가 끝나지 않아 가져온 폴더를 변경하지 않았습니다.');
}

export async function pull(name,target,command=ob,transfer=download){
  try{
    command('sync-setup','--vault',name,'--path',target);
    // Empty --file-types restores default attachments in the pinned CLI.
    const config=command('sync-config','--path',target,'--mode','pull-only','--configs','','--json');
    checkDownload(config,target);
    await transfer(target);
  }finally{
    clearLinks(path.dirname(target),command);
  }
}

async function main(){
  process.title='NoteBridge | Obsidian Sync';
  if(!process.stdin.isTTY||!process.stdout.isTTY) throw new Error('Sync.cmd를 두 번 클릭해 별도의 콘솔 창에서 실행하세요.');
  console.log('\nObsidian Sync · 공식 Headless 도구 (베타)\n');
  console.log('유료 Sync 구독이 필요합니다. 먼저 원본을 백업하세요.');
  console.log('이 기기에서 데스크톱 앱의 Sync를 사용 중이라면 이 창을 닫고 로컬 폴더를 연결하세요.');
  console.log('공식 도구가 NoteBridge 전용 프로필에 로그인 토큰을 보관합니다. 로그아웃도 이 프로필에만 적용됩니다.');
  console.log('새 폴더에 한 번만 내려받습니다. 노트와 이미지·오디오·동영상·PDF를 저장할 공간을 확인하세요.');
  console.log('설정과 플러그인은 제외합니다. 이 과정에서 로컬 노트를 업로드하지 않습니다.\n');
  console.log('1. 계정 로그인 후 보관함 가져오기     2. 공식 도구에서 로그아웃     Enter. 취소');
  const choice=input('선택 > ');
  if(!['1','2'].includes(choice)) return;
  ensureCli();
  await fs.mkdir(profile,{recursive:true});
  clearLinks(imports);
  if(choice==='2'){ob('logout'); return}
  ob('login');
  ob('sync-list-remote');
  const name=input('가져올 보관함 이름 또는 ID (취소는 Enter) > ');
  if(!name) return;
  if(name.startsWith('-')||/[\x00-\x1f]/.test(name))throw new Error('올바른 보관함 ID를 입력하세요.');
  await fs.mkdir(imports,{recursive:true});
  const target=await fs.mkdtemp(path.join(imports,'Sync-'));
  await pull(name,target);
  await fs.writeFile(path.join(dataDir,'import.json'),JSON.stringify({root:target}));
  console.log('\n가져온 폴더',target);
  console.log('NoteBridge에서 가져온 폴더를 확인하고 연결하세요. 서버가 꺼져 있으면 Start.cmd를 먼저 실행하세요.');
  try{if((await (await fetch('http://127.0.0.1:48761/health',{signal:AbortSignal.timeout(2000)})).json()).app==='NoteBridge') await showBrowser('#import')}
  catch{}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // A named pipe releases automatically even if the console window closes.
  const id=createHash('sha256').update(profile.toLowerCase()).digest('hex').slice(0,20);
  const pipe=process.platform==='win32'?'\\\\.\\pipe\\NoteBridgeSync-'+id:'\0NoteBridgeSync-'+id;
  const lock=createServer(socket=>socket.destroy());
  try{
    lock.listen(pipe);
    await once(lock,'listening');
    await main();
  }catch(e){
    console.error(e.code==='EADDRINUSE'?'이미 열린 NoteBridge 동기화 창을 확인하세요.':e.message);
    process.exitCode=1;
  }finally{if(lock.listening)lock.close()}
  if(process.stdin.isTTY) input('창을 닫으려면 Enter > ');
}
