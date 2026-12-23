import {isServer,spawn,path,fs} from '#runtime';
let busy=false;
const failure=(message,status=400)=>Object.assign(new Error(message),{status});
export function macTicketReader(root,bytes){
 if(!isServer||process.platform!=='darwin'||!spawn||!fs.existsSync('/usr/bin/swift'))throw failure('这台设备暂不支持本地识别，请手动补全',503);
 if(busy)throw failure('正在读取上一张，请稍后重试',429);
 if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw failure('照片无法读取，请换一张');
 return new Promise((resolve,reject)=>{
  const job=spawn('/usr/bin/swift',[path.join(root,'scripts','ReadTicket.swift')],{
   shell:false,stdio:['pipe','pipe','ignore'],env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME||'',TMPDIR:process.env.TMPDIR||'/tmp'}
  });
  let done=false,text='';
  const finish=ok=>{
   if(done)return;done=true;clearTimeout(timer);busy=false;
   if(ok)resolve(text);else reject(failure('设备未能识别这张票，请重拍或手动补全',422));
  };
  busy=true;
  const timer=setTimeout(()=>{job.kill();finish(false);},35000);
  job.stdout.setEncoding('utf8');
  job.stdout.on('data',chunk=>{text=(text+chunk).slice(0,16000);});
  job.once('error',()=>finish(false));
  job.once('close',code=>finish(code===0));
  job.stdin.on('error',()=>finish(false));
  job.stdin.end(bytes);
 });
}

