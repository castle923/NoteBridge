import {buildServer} from './server.mjs';
import {homeURL,showBrowser} from './lib/windows.mjs';
if(Number(process.versions.node.split('.')[0])<22){console.error('Node.js 24 LTS를 설치해 주세요.');process.exit(1)}
const server=await buildServer();
const open=async()=>{
  console.log('NoteBridge  ·  '+homeURL);
  if(!process.argv.includes('--no-open')&&!process.env.NOTEBRIDGE_NO_BROWSER)await showBrowser().catch(()=>console.log('위 주소를 브라우저에서 여세요.'));
};
server.on('error',async e=>{
  if(e.code==='EADDRINUSE'){
    try{
      const res=await fetch(homeURL+'health',{signal:AbortSignal.timeout(2000),redirect:'error'});
      if((await res.json()).app==='NoteBridge'){await open();return}
    }catch{}
  }
  console.error('127.0.0.1:48761 서버를 시작할 수 없습니다. 포트 사용 여부를 확인해 주세요.');
  process.exitCode=1;
});
server.listen(48761,'127.0.0.1',async()=>{
  console.log('이 창을 닫거나 Ctrl+C를 누르면 종료됩니다.');
  await open();
});
