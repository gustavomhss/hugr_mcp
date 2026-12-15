import {prepare} from './model.mjs';
for(const arm of ['guided','sql','plain']) console.log(JSON.stringify(await prepare(arm)));
