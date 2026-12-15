import {define,derive,whole} from './sdk.js'
export const integration=define({
  read_text_file:{descriptor:'8f62055a5c1c28c92a46fe2030d5637b668f8ca774f42374682c5a9bf0802107',
    args:{path:'path'},codec:'text'}
},[{
  role:'credits',tool:'read_text_file',ids:{'QZ-91':{},projection:{coverage:'forecast'}},
  envelope:{org:'org',snapshot:'snapshot',profile:'profile',complete:'complete',rows:'rows'},
  fields:{team:'team',credits:derive('net','gross','reserved')},unitsPerCredit:1000
}],{net:([gross,reserved])=>whole(gross)-whole(reserved)})
