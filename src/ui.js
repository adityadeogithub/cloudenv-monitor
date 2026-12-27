const colors = ['#eb435a','#f57c32','#eaae1a','#3283ef'];
const logos = {
  AWS:'<svg viewBox="0 0 38 25" fill="none"><text x="2.2" y="15.8" fill="#242E3E" font-family="Inter, sans-serif" font-weight="525" font-size="18.5" letter-spacing="-.95">aws</text><path d="M2 17.5Q16 28 32.4 18.3" stroke="#ff9700" stroke-linecap="round" stroke-width="2.4"/><path d="M28 17q5-2.4 8-.4.1 3-3.3 6.4l.5-5Z" fill="#ff9700"/></svg>',
  Azure:'<svg viewBox="0 0 32 29"><path fill="#0874C5" d="M10 1Q9 1 8.6 2.3L.3 26q-.4 1.6 1.2 1.6h8.1q1.1 0 1.5-1.1L19 1Z"/><path fill="#114B96" d="M15.8 10.5 10 27.6q1-.15 1.4-1.3l1.9-5.1 9 6.4 4.7-2Z"/><path fill="#157EDE" d="M10.6 17.1q-.8 0-.6 1l12.1 9q.8.5 1.8.5h6L26 17.1Z"/><path fill="#3FB8F6" d="M10 1q1 0 1.5 1.5l8.3 23.8q.4 1.3-1 1.3h11.7q1.6 0 1.2-1.6L23.3 2.1Q23 1 21.5 1Z"/></svg>',
  'Google Cloud':'<svg viewBox="0 0 36 30"><path fill="#EA4335" d="M18 1A12.8 12.8 0 0 0 5.4 11.7L11 13a7.3 7.3 0 0 1 12.05-4.3l4.1-4.15A13.2 13.2 0 0 0 18 1Z"/><path fill="#4285F4" d="M27.15 4.55a12 12 0 0 1 3.7 7A9.55 9.55 0 0 1 26.1 29H18v-5.8h8.1a3.8 3.8 0 1 0 0-7.6H25v-2a7.2 7.2 0 0 0-1.95-4.9Z"/><path fill="#34A853" d="M18 29H10a9.7 9.7 0 0 1-5.8-1.9l4.1-4.2a4 4 0 0 0 1.7.35h8Z"/><path fill="#FBBC04" d="M4.2 27.1a9.6 9.6 0 1 1 12.6-14.5l-4.1 4.1a3.8 3.8 0 1 0-4.4 6.2Z"/></svg>'
};
function icon(name,size=18,extra=''){
  return `<svg class="icon ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
const logo = p=>`<span class="provider-logo" aria-hidden="true">${logos[p]||icon('globe',21)}</span>`;
const escapeHTML = text=>String(text??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const esc = escapeHTML;
const byId = id=>document.getElementById(id);
const main = byId('main'), header = byId('header'), dialog = byId('modal'), popup = byId('popup');
const pill = s=>`<span class="severity s${levels.indexOf(s)}"><i></i>${s}</span>`;
const environment = p=>`<span class="provider">${logo(p)}${p}</span>`;
const timeLabel = (ms,short=false)=>{
  const d=new Date(ms);
  const date = (short && d.toDateString()===new Date().toDateString()) ? 'Today' : d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  return date + ' at ' + d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
};
function toast(message) {
  clearTimeout(noticeTimer);
  byId('toast').textContent=message;
  byId('toast').classList.add('show');
  noticeTimer=setTimeout(()=>byId('toast').classList.remove('show'),3500);
}
function heading(title,subtitle,btns=liveMode?'':actions) {
  return `<div class="page-heading"><div class="heading-copy"><h1>${title}</h1><div class="subtitle">${subtitle}</div></div><div class="heading-actions">${btns}</div></div>`;
}
function pagination(start,n,pages,noun) {
  const live=view==='alerts';
  const size=live?liveData.limit:pageSize;
  const current=live?liveData.page:filters.page;
  const pageButton=(number,label,content,disabled=false)=>`<button aria-label="${label}"
    ${live?'data-live="page" data-id':'data-action="page" data-val'}="${number}"
    ${disabled?'disabled':number===current?'aria-current="page"':''}>${content}</button>`;
  const center=Math.max(3,Math.min(current,pages-2));
  const visible=pages<=5?Array.from({length:pages},(_,i)=>i+1):[1,center-1,center,center+1,pages];
  return `<div class="pagination">
    <div class="page-info">
      <label>Rows per page<select aria-label="Rows per page" data-size="${live?'alerts':'scan'}">
        ${[10,20,50].map(v=>`<option ${size===v?'selected':''}>${v}</option>`).join('')}
      </select></label>
      <span role="status"><b>${n?start+1:0}–${Math.min(start+size,n)}</b> of <b>${n}</b> ${n===1?noun.replace(/s$/,''):noun}</span>
    </div>
    <div class="page-list" role="group" aria-label="Page navigation">
      ${pageButton(current-1,'Previous page',icon('chevron-left',16),current===1)}
      ${visible.map((i,k)=>(i-visible[k-1]>1?'<span>…</span>':'')+pageButton(i,'Page '+i,i)).join('')}
      ${pageButton(current+1,'Next page',icon('chevron-right',16),current>=pages)}
    </div></div>`;
}
function modal(title,body,footer='',classes='') {
  if(!liveMode)closePopup();
  dialog.className=classes;
  dialog.innerHTML=`<div class="modal-top"><h2 id="dialog-title">${title}</h2><button class="icon-btn" data-action="close" aria-label="Close">${icon('x',20)}</button></div>
    <div class="modal-body">${body}</div>${footer?`<div class="modal-footer">${footer}</div>`:''}`;
  if (!dialog.open) dialog.showModal();
}
const cancelButton='<button data-action="close" class="btn">Cancel</button>';
const doneButton='<button data-action="close" class="btn primary">Done</button>';
