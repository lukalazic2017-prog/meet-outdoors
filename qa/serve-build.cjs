const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../build');
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2','.mp4':'video/mp4'};
http.createServer((req,res)=>{
 try {
 const u=new URL(req.url,'http://127.0.0.1');const pathname=decodeURIComponent(u.pathname);let f=path.resolve(root,'.'+pathname);
 if(f!==root&&!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 if(!fs.existsSync(f)||!fs.statSync(f).isFile()){if(path.extname(pathname)){res.writeHead(404);return res.end();}f=path.join(root,'index.html');}
 res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res);
 }catch{res.writeHead(500);res.end();}
}).listen(4173,'127.0.0.1');
