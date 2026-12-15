"""Estimate model charges with your own rates per million tokens."""
import argparse
from decimal import Decimal
from statistics import mean
from report import measures,arms,phases

def nonnegative(v):
    x=Decimal(v)
    if not x.is_finite() or x<0:raise ValueError('Invalid rate')
    return x
cli=argparse.ArgumentParser(description=__doc__)
for flag in ['input','cached','output']:
    cli.add_argument('--'+flag,type=nonnegative,required=True)
args=cli.parse_args()

def cost(u):
    cached=u['cached_input_tokens']
    return ((u['input_tokens']-cached)*args.input + cached*args.cached +
            u['output_tokens']*args.output)/1_000_000

for names in [phases[:1],phases[1:2],phases[:2],phases[2:]]:
    print(' + '.join(names))
    for group in [arms[:2],arms[2:]]:
        values={a:sum(cost(measures[p][a]) for p in names) for a in group}
        print(' ',*values.items(),'mean',mean(values.values()))
print('Extension implementations delivered unequal functionality. See README.md.')
