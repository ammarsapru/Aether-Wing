import os
import json,sys,numpy as np
n=sys.argv[1]; mn=int(sys.argv[2]) if len(sys.argv)>2 else 30
d=json.load(open(os.path.join(os.environ.get('REFJSON', 'refjson'), f'{n}.json')))
allp=np.concatenate([np.array(p).reshape(-1,3) for p in d['parts']])
i=allp[:,0].argmin(); ay=allp[i,1]; cx=(allp[:,0].min()+allp[:,0].max())/2
for k,p in zip(d['names'],d['parts']):
    a=np.array(p).reshape(-1,3); G=np.stack([a[:,2],a[:,1]-ay,-(a[:,0]-cx)],1)
    if len(a)<mn: continue
    print(f'{k[:24]:24s} n{len(a)//3:6d} X[{G[:,0].min():6.2f},{G[:,0].max():6.2f}] Y[{G[:,1].min():5.2f},{G[:,1].max():5.2f}] Z[{G[:,2].min():6.2f},{G[:,2].max():6.2f}]')
