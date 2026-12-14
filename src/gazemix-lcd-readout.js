// Shared seven-segment numerals for the liquid-crystal readouts.
const NS = 'http://www.w3.org/2000/svg';
const segmentMap = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const segments = {
  a:'M3 1H19L22 4L19 7H3L0 4Z', b:'M20 6L23 3V21L20 24L17 21V9Z',
  c:'M20 26L23 23V41L20 44L17 41V29Z', d:'M3 40H19L22 43L19 46H3L0 43Z',
  e:'M2 26L5 29V41L2 44L-1 41V23Z', f:'M2 6L5 9V21L2 24L-1 21V3Z',
  g:'M3 20H19L22 23L19 26H3L0 23Z',
};

export function make(parent, tag, attrs = {}, value) {
  const element = parent.ownerDocument.createElementNS(NS,tag);
  for (const [name,attribute] of Object.entries(attrs)) element.setAttribute(name.replaceAll('_','-'),String(attribute));
  if (value !== undefined) element.textContent = value;
  parent.append(element);
  return element;
}

export const digitWidth = value => Array.from(value).reduce(
  (width, char) => width + (char === '.' ? 9 : '+-−'.includes(char) ? 23 : 29), 0);

export function digits(node,value,center,y,color,scale=.52) {
  const raw=String(value??'—');
  const cache=[raw,center,y,color,scale].join('|');
  if(node.dataset.digits===cache)return;
  node.dataset.digits=cache;node.replaceChildren();
  node.setAttribute('aria-label',raw);node.setAttribute('fill',color);
  if(!/^[+−-]?\d+(?:\.\d+)?$/.test(raw)){
    make(node,'text',{x:center,y:y+23,'font-size':26,'text-anchor':'middle',fill:color},'—');return;
  }
  const width = digitWidth(raw);
  const run=make(node,'g',{transform:`translate(${center-width*scale/2} ${y}) scale(${scale})`});
  let at=0;
  for(const char of raw){
    if(char==='.') {make(run,'rect',{x:at+1,y:42,width:3,height:3,rx:.5});at+=9;continue;}
    if('+-−'.includes(char)){
      make(run,'path',{d:`M${at+2} 23H${at+18}`,stroke:color,'stroke-width':3});
      if(char==='+')make(run,'path',{d:`M${at+10} 15V31`,stroke:color,'stroke-width':3});
      at+=23;continue;
    }
    const digit=make(run,'g',{transform:`translate(${at} 0)`});
    for(const [key,d]of Object.entries(segments))make(digit,'path',{d,opacity:segmentMap[Number(char)].includes(key)?1:.085});
    at+=29;
  }
}
