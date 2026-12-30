import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
// Bundle the three known local modules as a classic script. This makes the
// production frontend static while API routes provide authenticated cloud storage.
const read = p => readFile(p,'utf8');
function moduleBody(source) {
  const exports=[...source.matchAll(/^export (?:const|function) (\w+)/gm)].map(m=>m[1]);
  const body=source.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'');
  return {body,exports};
}
const core=moduleBody(await read('src/core.js'));
const ui=moduleBody(await read('src/ui.js'));
const app=moduleBody(await read('src/app.js'));
const js='(()=>{ "use strict";\nconst C=(()=>{\n'+core.body+'\nreturn {'+core.exports.join(',')+'};})();\nconst UI=(()=>{\nconst {clamp,formatNum,dateLabel,money,percent,duration}=C;\n'+ui.body+'\nreturn {'+ui.exports.join(',')+'};})();\nconst {esc,icon,metricColor,progress,ring,empty,panel,textMetric,trendChart,barChart,donut}=UI;\n'+app.body+'\n})();\n';
await rm('dist', { recursive: true, force: true });
await mkdir('dist/src', { recursive: true });
const html=(await read('index.html')).replace('<script type="module" src="./src/app.js"></script>','<script defer src="./src/bundle.js"></script>');
await writeFile('dist/index.html',html);
await writeFile('dist/src/bundle.js',js);
await cp('src/styles.css','dist/src/styles.css');
await cp('favicon.svg','dist/favicon.svg');
console.log('Built static site in dist/');
