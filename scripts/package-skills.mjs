// Stage a companion artifact from an explicit list. Never package a user's
// installed skills, host selection, generated reports or the pilot runtime.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function packageSkills(destination) {
  mkdirSync(destination);
  const files=['LICENSE'];
  for (const [name,reference] of [
    ['hugr-compose-query','authoring'],
    ['hugr-compose-correlation','sequences'],
    ['hugr-run-query','launcher'],
  ]) {
    for (const file of ['SKILL.md','agents/openai.yaml','references/'+reference+'.md']) {
      files.push('skills/'+name+'/'+file);
    }
  }
  const hashes=files.map(file=>{
    const contents=readFileSync(new URL('../'+file,import.meta.url));
    const output=join(destination,file);
    mkdirSync(dirname(output),{recursive:true});
    writeFileSync(output,contents,{flag:'wx'});
    return createHash('sha256').update(contents).digest('hex')+'  '+file;
  });
  writeFileSync(join(destination,'SHA256SUMS'),hashes.join('\n')+'\n',{flag:'wx'});
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  if (process.argv.length!==3) throw Error('Provide a new output directory');
  packageSkills(process.argv[2]);
}
