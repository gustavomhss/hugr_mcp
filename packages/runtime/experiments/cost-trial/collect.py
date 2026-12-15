"""Read only native usage events for these four child tasks of this session.
Run locally from the parent session after the completed author turns.
No transcript contents, identifiers, timestamps or local paths are exported.
"""
import json, os, sys
from pathlib import Path
from datetime import datetime

parent=os.environ['CODEX_THREAD_ID']
arms=['m1','d1','m2','d2']
result={}
for path in sorted(Path(sys.argv[1]).glob('*.jsonl'),reverse=True):
    with path.open() as f:
        head=json.loads(f.readline())['payload']
        src=head.get('source')
        if not isinstance(src,dict):continue
        who=src.get('subagent',{}).get('thread_spawn',{})
        if who.get('parent_thread_id')!=parent:continue
        role=who.get('agent_path','').removeprefix('/root/cost_')
        if role not in arms or role in result:continue
        phases=[]
        prev={}
        metrics=None
        for line in f:
            if '"type":"event_msg"' not in line and '"type":"turn_context"' not in line:continue
            item=json.loads(line)
            event=item['payload']
            if item['type']=='turn_context':
                model=event.get('model')
                effort=event.get('effort')
            elif event.get('type')=='task_started':
                metrics=None
                begin=datetime.fromisoformat(item['timestamp'])
            elif event.get('type')=='token_count' and event.get('info'):
                metrics=event['info']['total_token_usage']
            elif event.get('type')=='task_complete':
                assert metrics
                values={k:metrics[k]-prev.get(k,0) for k in
                        ['input_tokens','cached_input_tokens','output_tokens','total_tokens']}
                assert values['input_tokens']>=values['cached_input_tokens']>=0
                assert values['total_tokens']==values['input_tokens']+values['output_tokens']
                elapsed=(datetime.fromisoformat(item['timestamp'])-begin).total_seconds()
                phases.append(dict(model=model,effort=effort,ms=event.get('duration_ms',round(elapsed*1000)),**values))
                prev=metrics
        result[role]=phases
print(json.dumps(result,indent=2,sort_keys=True))
