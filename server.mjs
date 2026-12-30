import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const root = resolve(process.argv.includes('--dist') ? 'dist' : '.');
const port = Number(process.env.PORT || 5173);
const mimes = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
http.createServer(async (req,res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const p = resolve(root, '.'+(pathname === '/' ? '/index.html' : pathname));
    if (!p.startsWith(root+sep) || !(await stat(p)).isFile()) throw Error('Not found');
    const data = await readFile(p);
    res.writeHead(200, {'Content-Type':mimes[extname(p)] || 'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"});
    res.end(data);
  } catch { res.writeHead(404,{'Content-Type':'text/plain'}); res.end('Not found'); }
}).listen(port,'0.0.0.0',()=>console.log('Life Analytics running at http://localhost:'+port));
