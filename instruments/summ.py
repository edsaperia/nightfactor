import json,sys,glob
for f in sorted(glob.glob('out/*/rows.json')):
    d=json.load(open(f)); rows=d['rows']
    name=f.split('/')[1]
    # biggest one-frame drop in branch-not-taken pixels, and value just before rules drop
    big=max(((rows[i]['theirsPx']-rows[i+1]['theirsPx'], rows[i]['x'], rows[i+1]['x'], rows[i]['theirsPx'], rows[i+1]['theirsPx']) for i in range(len(rows)-1)))
    lastT=[r for r in rows if r['theirsPx']>0]
    lastx = lastT[-1]['x'] if lastT else None
    dropi=[i for i in range(1,len(rows)) if rows[i-1]['split'] and not rows[i]['split']]
    pre = rows[dropi[0]-1] if dropi else None
    at = lambda X: next((r['theirsPx'] for r in rows if r['x']>=X), None)
    print(f"{name:22s} frames={len(rows)} notTaken@200={at(200)} @300={at(300)} @400={at(400)} @450={at(450)} lastSeenAt x={lastx} | biggest 1-frame loss {big[0]}px ({big[3]}->{big[4]}) at x={big[1]}->{big[2]} | rules drop at x={rows[dropi[0]]['x'] if dropi else None}")
