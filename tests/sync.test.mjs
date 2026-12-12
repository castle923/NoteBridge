import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkDownload,clearLinks,profileEnv,pull,sqliteReady} from '../sync.mjs';

const cli=fileURLToPath(new URL('../sync/node_modules/obsidian-headless/cli.js',import.meta.url));
const base=path.resolve('Imports'), target=path.join(base,'Sync-abc123');
const config={vaultPath:target,syncMode:'pull-only',configs:[]};

test('headless profile excludes the system account, including alternate environment key casing',()=>{
  const env=profileEnv('app-home',{Path:'p',USERPROFILE:'user',Home:'user',obsidian_auth_TOKEN:'unused'});
  assert.deepEqual(env,{Path:'p',USERPROFILE:'app-home',HOME:'app-home',XDG_CONFIG_HOME:'app-home'});
});

test('unverified, wrong-path or bidirectional configurations cannot start a transfer',async()=>{
  for(const bad of [null,{}, {...config,syncMode:'bidirectional'}, {...config,vaultPath:base}, {...config,configs:['app']}]){
    assert.throws(()=>checkDownload(bad,target),/내려받기/);
    const calls=[];
    const mock=(cmd,...args)=>{
      calls.push([cmd,...args]);
      if(cmd==='sync-config')return bad;
      if(cmd==='sync-list-local')return {vaults:[{path:target,id:'abc123'}]};
    };
    await assert.rejects(pull('서재',target,mock,()=>assert.fail('transfer was attempted')),/내려받기/);
    assert.deepEqual(calls.map(c=>c[0]),['sync-setup','sync-config','sync-list-local','sync-unlink']);
  }
});

test('transfer runs once with the selected vault name as a single argument and releases the private link',async()=>{
  const calls=[];
  const mock=(cmd,...args)=>{
    calls.push([cmd,...args]);
    if(cmd==='sync-config')return config;
    if(cmd==='sync-list-local')return {vaults:[{path:target,id:'abc123'}]};
  };
  await pull('새 보관함 & 일기',target,mock,folder=>calls.push(['transfer',folder]));
  assert.deepEqual(calls,[
    ['sync-setup','--vault','새 보관함 & 일기','--path',target],
    ['sync-config','--path',target,'--mode','pull-only','--configs','','--json'],
    ['transfer',target],['sync-list-local','--json'],['sync-unlink','--path',target]
  ]);
});

test('private link cleanup refuses unrelated folders',()=>{
  for(const local of [path.resolve('Sync-abc123'),path.join(base,'Other')]){
    assert.throws(()=>clearLinks(base,cmd=>{
      assert.equal(cmd,'sync-list-local');
      return {vaults:[{id:'abc123',path:local}]};
    }),/기존 연결/);
  }
});

test('optional native SQLite and offline CLI configuration on a disposable profile',
  {skip:!fs.existsSync(cli)&&'Optional Sync package not installed'},t=>{
    assert.equal(sqliteReady(),true);
    const home=fs.mkdtempSync(path.join(os.tmpdir(),'NoteBridge-offline-'));
    t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
    const env=profileEnv(home);
    function node(args){
      const result=spawnSync(process.execPath,args,{env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
      assert.equal(result.status,0,result.stderr);
      return result.stdout.trim();
    }
    // Never call a CLI command until the child's profile is known to be isolated.
    assert.equal(node(['-e',"console.log(require('node:os').homedir())"]),home);
    const state=path.join(home,process.platform==='linux'?'obsidian-headless':'.obsidian-headless','sync','abc123');
    const dir=path.join(home,'Imports','Sync-test123');
    fs.mkdirSync(state,{recursive:true});
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'note.md'),'sample');
    fs.writeFileSync(path.join(state,'config.json'),JSON.stringify({
      vaultId:'abc123',vaultName:'Sample',vaultPath:dir,allowSpecialFiles:['app']
    }));
    const cmd=(...args)=>{
      assert.ok(['sync-config','sync-list-local','sync-unlink'].includes(args[0]));
      const output=node([cli,...args]);
      if(args.includes('--json'))return JSON.parse(output);
    };
    const settings=cmd('sync-config','--path',dir,'--mode','pull-only','--configs','','--json');
    checkDownload(settings,dir);
    assert.deepEqual(settings.fileTypes.sort(),['audio','image','pdf','video']);
    checkDownload(cmd('sync-config','--path',dir,'--json'),dir);
    clearLinks(path.dirname(dir),cmd);
    assert.deepEqual(cmd('sync-list-local','--json').vaults,[]);
    assert.equal(fs.readFileSync(path.join(dir,'note.md'),'utf8'),'sample');
  });
