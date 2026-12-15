// Times in seconds, integer BRL centavos. No expected answers here.
export const batches=['coast','delta'];
export function batch(id){
  const start=1797206400,end=start+500,cutoff=end+100;
  const scope={start,end,cutoff,currency:'BRL',service:'shop',environment:'test',baseline:'blue',candidate:'green',
    complete:{orders:true,requests:true,attempts:true}};
  const orders=[],attempts=[],requests=[];
  // Positive offsets are failures, P is pending and C is captured.
  const cases=[
    ['L71',17381,'pix',[13,42,'C103']],
    ['S04',9902,'card',[13,42,'C104']],
    ['W91',25801,'pix',[9,'P38','C99']],
    ['F45',13007,'card',[7,23,'P40','C82:117','C171:12890']],
    ['C19',7200,'wallet',[2,2,'C3']],
    ['R37',17117,'pix',[4,16,25,28,'P29','C53']],
    ['M62',8030,'card',[3,33,'C50']],
    ['T13',29611,'wallet',[3,31,'C60:29610']],
    ['Z28',12300,'card',[5,32,'P33','C53'],'blue'],
    ['D53',7033,'wallet',[0,6,'P35','C35']],
    ['A40',19806,'card',[1,13,42,'C103:5000','C130:14806']],
    ['P11',12345,'wallet',[3,10,'C26','C30']],
    ['N90',21000,'wallet',['C1',4,11,'C27']],
    ['H33',4101,'card',[1,'P6','C8:4100','C12:1']],
    ['B75',19170,'pix',[2,12,'P15','C20']],
    ['K64',15006,'wallet',[12,41,'C102']],
    ['V32',12214,'card',[6,'P7','C20']],
    ['J09',7168,'wallet',[1,29,'P30','C91']],
  ];
  for(const [i,[order,amountMinor,route,entries,revision='green']] of cases.entries()){
    const at=i===14?end:i===15?end-5:i===16?end-4:start+((i*73)%280);
    orders.push({ref:order,order,at,currency:'BRL',amountMinor});
    const t=at+3;
    const serve=(time,rev)=>requests.push({order,ref:'log'+requests.length,at:time,revision:rev,route});
    serve(t,revision);
    if(order==='R37')serve(t+15,revision);
    if(id==='delta'&&order==='S04')serve(t+2,'blue');
    for(const event of entries){
      const state=typeof event==='number'?'failed':event[0]==='P'?'pending':'captured';
      const [offset,value]=typeof event==='number'?[event]:event.slice(1).split(':').map(Number);
      attempts.push({order,ref:'pi_s'+(500+attempts.length),at:t+offset,state,amountMinor:value??amountMinor,currency:'BRL',issuer:null});
    }
  }
  return {scope,orders,requests,attempts};
}
