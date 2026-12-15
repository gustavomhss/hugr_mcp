// Compare the first admissible SQL submission with both native references.
import {lines,artifacts,input,score} from './evaluate.mjs';
import {oracle,decide} from './oracle.mjs';
import {sqlRows} from './model.mjs';
import {reference} from './reference.mjs';
import assert from 'node:assert/strict';

const read=file=>lines(new URL('./receipts/'+file+'.jsonl',import.meta.url));
const {sql}=artifacts(read('setup'));
for(const capture of [...read('data'),...read('stores')]) {
  const {e}=input(capture);
  const truth=oracle(e);
  assert.deepEqual(reference(e),truth);
  const start=performance.now();
  const value=decide(sqlRows(sql.sql,e));
  const elapsedMs=Math.round(performance.now()-start);
  console.log(JSON.stringify({id:capture.id,elapsedMs,value,score:score(value,truth)}));
}
