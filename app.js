const STORAGE_KEY = 'tribunus-caixa-v1';

const seedMembers = [
  ['Ci', []],
  ['Closeup', ['director','shield']],
  ['Dick', ['shield']],
  ['Furão', ['shield']],
  ['Ganiza', ['shield']],
  ['Kerito', []],
  ['Lokow', ['shield']],
  ['Mano', ['founder','nomad','shield']],
  ['Mau', ['founder','nomad','shield']],
  ['Minion', ['vice','shield']],
  ['Moskito', ['shield']],
  ['Mullets', ['shield']],
  ['Nemo', ['shield']],
  ['Pig', []],
  ['Pombo', ['director','shield']],
  ['Presida', ['president','founder','shield']],
  ['Ruarez', ['shield']],
  ['Sahara', ['shield']],
  ['Salvação', ['director','shield']],
  ['Smoke', ['director','shield']],
  ['Tobias', ['director','founder','nomad','shield']],
  ['ZeroDois', ['shield']],
  ['ZeroHum', ['shield']],
].map((m,i)=>({id:i+1,name:m[0],roles:m[1],debt:0,manualOverride:false}));

const seedProducts = [
  {id:'beer', name:'Cerveja', member:5, guest:6, stockTracked:true},
  {id:'water', name:'Água', member:3, guest:4, stockTracked:true},
  {id:'soda', name:'Refri', member:5, guest:6, stockTracked:true},
  {id:'premium', name:'Cerveja Premium', member:10, guest:12, stockTracked:true},
  {id:'energy', name:'Energético', member:10, guest:12, stockTracked:true},
  {id:'dose', name:'Dose', member:0, guest:4, stockTracked:true},
  {id:'skewer', name:'Rango · Espetinho', member:7.5, guest:7.5, stockTracked:false},
];

const defaultState = {
  sessionOpen:false,
  sessionId:null,
  sessionOpenedAt:null,
  sessionOpenedBy:null,
  currentUser:{name:'Admin', role:'admin'},
  members:seedMembers,
  guests:[],
  products:seedProducts,
  commands:[],
  stockOpen:{},
  stockClose:{},
  closures:[],
  history:[]
};

let state = loadState();
let view = 'dashboard';

function loadState(){
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
    if(!saved) return structuredClone(defaultState);
    return {
      ...structuredClone(defaultState),
      ...saved,
      closures: saved.closures || [],
      history: saved.history || [],
      stockOpen: saved.stockOpen || {},
      stockClose: saved.stockClose || {}
    };
  } catch {
    return structuredClone(defaultState);
  }
}
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function money(v){ return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}); }
function fmtDate(v){ return v ? new Date(v).toLocaleString('pt-BR') : '-'; }
function businessDayCutoffPassed(){
  const now = new Date();
  const y=now.getFullYear(), m=now.getMonth();
  let count=0, fifth=null;
  for(let d=1;d<=15;d++){
    const dt=new Date(y,m,d); const day=dt.getDay();
    if(day!==0 && day!==6){ count++; if(count===5){fifth=dt; break;} }
  }
  if(!fifth) return false;
  fifth.setHours(23,59,59,999);
  return now > fifth;
}
function isBlocked(member){
  if(member.manualOverride) return false;
  return member.debt >= 100 || (member.debt > 0 && businessDayCutoffPassed());
}
function log(action, details={}){
  state.history.unshift({id:crypto.randomUUID(), at:new Date().toISOString(), user:state.currentUser.name, action, details});
  saveState();
}
const roleAssets = {
  president: {label:'Presidente', src:'assets/laurels.png'},
  vice: {label:'Vice-Presidente', src:'assets/laurels.png'},
  director: {label:'Diretor', src:'assets/swords.png'},
  shield: {label:'Escudado', src:'assets/shield.png'},
  nomad: {label:'Nômade', src:'assets/helmet.png'}
};
function roleLabel(role){
  return ({president:'Presidente',vice:'Vice-Presidente',founder:'Fundador',director:'Diretor',shield:'Escudado',nomad:'Nômade'})[role] || role;
}
function memberBadges(m){
  return m.roles.map(role=>{
    if(role==='founder') return `<span class="role-badge founder-badge" title="Fundador" aria-label="Fundador">F</span>`;
    const asset=roleAssets[role];
    if(!asset) return '';
    return `<span class="role-badge" title="${asset.label}"><img src="${asset.src}" alt="${asset.label}"></span>`;
  }).join('');
}
function commandFor(type,id){
  return state.commands.find(c=>c.type===type && c.personId===id && !c.closed && (!state.sessionId || c.sessionId===state.sessionId));
}
function sessionCommands(sessionId=state.sessionId){
  return state.commands.filter(c=>c.sessionId===sessionId);
}
function openCommand(type,id,name){
  if(!state.sessionOpen){ toast('Abra o bar antes de abrir comandas.'); return null; }
  let c=commandFor(type,id);
  if(c) return c;
  c={id:crypto.randomUUID(),sessionId:state.sessionId,type,personId:id,name,items:[],closed:false,createdAt:new Date().toISOString(),payments:[]};
  state.commands.push(c); log('comanda_aberta',{type,id,name}); saveState(); return c;
}
function addItem(command, product){
  if(!state.sessionOpen){ toast('O bar está fechado.'); return; }
  if(command.type==='member'){
    const m=state.members.find(x=>x.id===command.personId);
    if(isBlocked(m)){ toast('Membro bloqueado para novas compras.'); return; }
  }
  const price = command.type==='member' ? product.member : product.guest;
  command.items.push({id:crypto.randomUUID(),productId:product.id,name:product.name,qty:1,unit:price,at:new Date().toISOString()});
  log('produto_lancado',{commandId:command.id,person:command.name,product:product.name,price}); saveState(); render();
}
function commandTotal(c){ return c.items.reduce((s,i)=>s+(i.qty*i.unit),0); }
function removeLastItem(commandId, itemId){
  const c=state.commands.find(x=>x.id===commandId); if(!c || c.closed) return;
  const idx=c.items.findIndex(x=>x.id===itemId); if(idx<0) return;
  const [removed]=c.items.splice(idx,1);
  log('item_removido',{commandId,person:c.name,item:removed.name}); saveState(); render();
}
function transferItem(commandId,itemId,targetId){
  const source=state.commands.find(x=>x.id===commandId); const target=state.commands.find(x=>x.id===targetId);
  if(!source||!target||source.closed||target.closed) return;
  const idx=source.items.findIndex(x=>x.id===itemId); if(idx<0) return;
  const [item]=source.items.splice(idx,1); target.items.push(item);
  log('item_transferido',{item:item.name,from:source.name,to:target.name}); saveState(); render();
}

function trackedProducts(){ return state.products.filter(p=>p.stockTracked); }
function allOpeningCountsFilled(){ return trackedProducts().every(p=>state.stockOpen[p.id] !== '' && state.stockOpen[p.id] !== undefined && state.stockOpen[p.id] !== null); }
function allClosingCountsFilled(){ return trackedProducts().every(p=>state.stockClose[p.id] !== '' && state.stockClose[p.id] !== undefined && state.stockClose[p.id] !== null); }
function launchedQty(productId, commands=sessionCommands()){
  return commands.flatMap(c=>c.items).filter(i=>i.productId===productId).reduce((s,i)=>s+Number(i.qty||0),0);
}
function stockCalculation(product, commands=sessionCommands()){
  const initial = Number(state.stockOpen[product.id] ?? 0);
  const final = Number(state.stockClose[product.id] ?? 0);
  const sold = Math.max(0, initial-final);
  const launched = launchedQty(product.id, commands);
  const diff = sold-launched;
  let status='BATEU', css='status-ok';
  if(diff>0){ status=`FALTA${diff>1?'M':''} ${diff} LANÇAMENTO${diff>1?'S':''}`; css='status-blocked'; }
  if(diff<0){ const n=Math.abs(diff); status=`${n} LANÇAMENTO${n>1?'S':''} A MAIS`; css='status-warning'; }
  return {initial,final,sold,launched,diff,status,css};
}

function render(){
  document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
  const app=document.getElementById('app');
  if(view==='dashboard') app.innerHTML=dashboardView();
  if(view==='members') app.innerHTML=membersView();
  if(view==='commands') app.innerHTML=commandsView();
  if(view==='stock') app.innerHTML=stockView();
  if(view==='more') app.innerHTML=moreView();
  bindViewEvents();
}
function dashboardView(){
  const cmds=sessionCommands();
  const open=cmds.filter(c=>!c.closed).length;
  const sold=cmds.reduce((s,c)=>s+commandTotal(c),0);
  const blocked=state.members.filter(isBlocked).length;
  return `
    <div class="section-title"><div><h2>Resumo</h2><div class="muted">${state.sessionOpen?'Bar aberto':'Bar fechado'} · ${state.currentUser.name}</div></div>
    <button id="toggleSession" class="btn ${state.sessionOpen?'danger':''}">${state.sessionOpen?'Fechar bar':'Abrir bar'}</button></div>
    <div class="grid two">
      <div class="kpi"><div class="muted">Comandas abertas</div><div class="stat">${open}</div></div>
      <div class="kpi"><div class="muted">Total lançado</div><div class="stat">${money(sold)}</div></div>
      <div class="kpi"><div class="muted">Membros</div><div class="stat">${state.members.length}</div></div>
      <div class="kpi"><div class="muted">Bloqueados</div><div class="stat">${blocked}</div></div>
    </div>
    <div class="card" style="margin-top:12px"><h3>Ações rápidas</h3><div class="controls">
      <button class="btn" data-go="members">Abrir comanda</button>
      <button class="btn secondary" data-go="stock">Contagem de estoque</button>
      <button class="btn secondary" id="rachaoBtn">Calculadora de Rachão</button>
    </div></div>`;
}
function membersView(){
  return `<div class="section-title"><div><h2>Membros</h2><div class="muted">Toque para abrir ou acessar a comanda</div></div><button id="guestBtn" class="btn">+ Convidado</button></div>
  <div class="list">${state.members.map(m=>{
    const blocked=isBlocked(m); const cmd=commandFor('member',m.id);
    return `<div class="row"><div><div class="name-line"><strong>${m.name}</strong>${memberBadges(m)}</div><div class="muted">${blocked?'<span class="status-blocked">Bloqueado</span>':'<span class="status-ok">Liberado</span>'}${cmd?' · comanda aberta':''}</div></div><button class="btn small ${blocked?'secondary':''}" data-member="${m.id}">${cmd?'Abrir':'Comanda'}</button></div>`;
  }).join('')}</div>`;
}
function commandsView(){
  const open=sessionCommands().filter(c=>!c.closed);
  if(!open.length) return `<h2>Comandas</h2><div class="empty">Nenhuma comanda aberta.</div>`;
  return `<h2>Comandas</h2><div class="list">${open.map(c=>`<div class="row"><div><strong>${c.name}</strong><div class="muted">${c.type==='member'?'Membro':'Convidado'} · ${c.items.length} itens</div></div><div><span class="price">${money(commandTotal(c))}</span> <button class="btn small" data-command="${c.id}">Abrir</button></div></div>`).join('')}</div>`;
}
function stockView(){
  const isOpen=state.sessionOpen;
  return `<div class="section-title"><div><h2>Estoque</h2><div class="muted">Inicial − Final = Vendidos</div></div>${!isOpen?'<button id="clearStockBtn" class="btn secondary small">Nova contagem</button>':''}</div>
  <p class="stock-helper muted">${isOpen?'A quantidade inicial fica travada durante a sessão. Preencha a quantidade final para conferir o fechamento.':'Preencha a quantidade inicial de todos os produtos antes de abrir o bar.'}</p>
  <div class="list">${trackedProducts().map(p=>{
    const calc=stockCalculation(p);
    const openVal=state.stockOpen[p.id]??'';
    const closeVal=state.stockClose[p.id]??'';
    return `<div class="card stock-card">
      <div class="stock-name"><strong>${p.name}</strong></div>
      <div class="stock-fields">
        <label class="stock-field"><span>Quantidade inicial</span><input type="number" min="0" data-stock-open="${p.id}" value="${openVal}" placeholder="0" ${isOpen?'disabled':''}></label>
        <label class="stock-field"><span>Quantidade final</span><input type="number" min="0" data-stock-close="${p.id}" value="${closeVal}" placeholder="0" ${!isOpen?'disabled':''}></label>
      </div>
      <div class="stock-result"><span>Vendidos</span><strong>${calc.sold}</strong></div>
    </div>`;
  }).join('')}</div>
  <div class="card" style="margin-top:12px"><h3>Conferência</h3>${stockDiffHtml()}</div>`;
}
function stockDiffHtml(){
  const rows=trackedProducts().map(p=>{
    const r=stockCalculation(p);
    return `<div class="row conference-row"><div><strong>${p.name}</strong><div class="conference-data">Inicial: ${r.initial}<br>Final: ${r.final}<br>Vendidos pelo estoque: <strong>${r.sold}</strong><br>Registrados nas comandas: <strong>${r.launched}</strong><br>Diferença: <strong>${Math.abs(r.diff)}</strong></div></div><div class="conference-status ${r.css}">${r.status}</div></div>`;
  }).join('');
  return `<div class="list">${rows}</div>`;
}
function moreView(){
  const lastClosure=state.closures[0];
  return `<h2>Mais</h2><div class="list">
    <button class="row" id="rachaoBtn2"><span>Calculadora de Rachão</span><strong>›</strong></button>
    <button class="row" id="historyBtn"><span>Histórico de alterações</span><strong>›</strong></button>
    ${lastClosure?'<button class="row" id="lastPdfBtn"><span>Gerar PDF do último fechamento</span><strong>PDF</strong></button>':''}
    <button class="row" id="resetBtn"><span>Resetar dados locais</span><strong>›</strong></button>
  </div>`;
}
function bindViewEvents(){
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{view=b.dataset.go;render();});
  const toggle=document.getElementById('toggleSession');
  if(toggle) toggle.onclick=()=> state.sessionOpen ? closeBar() : openBar();

  document.querySelectorAll('[data-member]').forEach(b=>b.onclick=()=>{
    if(!state.sessionOpen){toast('Abra o bar antes de abrir comandas.');return;}
    const m=state.members.find(x=>x.id===Number(b.dataset.member));
    if(isBlocked(m)){toast('Membro bloqueado.');return;}
    const c=openCommand('member',m.id,m.name); if(c) showCommand(c.id);
  });
  document.querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>showCommand(b.dataset.command));
  const guest=document.getElementById('guestBtn'); if(guest) guest.onclick=()=>{
    if(!state.sessionOpen){toast('Abra o bar antes de abrir comandas.');return;}
    const name=prompt('Nome ou apelido do convidado:'); if(!name) return;
    const id=crypto.randomUUID(); state.guests.push({id,name}); const c=openCommand('guest',id,name); saveState(); if(c) showCommand(c.id);
  };
  document.querySelectorAll('[data-stock-open]').forEach(i=>i.onchange=()=>{state.stockOpen[i.dataset.stockOpen]=i.value===''?'':Number(i.value);saveState();render();});
  document.querySelectorAll('[data-stock-close]').forEach(i=>i.onchange=()=>{state.stockClose[i.dataset.stockClose]=i.value===''?'':Number(i.value);saveState();render();});

  const clearStock=document.getElementById('clearStockBtn');
  if(clearStock) clearStock.onclick=()=>{
    if(confirm('Limpar as contagens para preparar uma nova abertura?')){
      state.stockOpen={}; state.stockClose={}; saveState(); render();
    }
  };

  ['rachaoBtn','rachaoBtn2'].forEach(id=>{const b=document.getElementById(id); if(b) b.onclick=showRachao;});
  const hist=document.getElementById('historyBtn'); if(hist) hist.onclick=showHistory;
  const lastPdf=document.getElementById('lastPdfBtn'); if(lastPdf) lastPdf.onclick=()=>generateClosingPdf(state.closures[0]);
  const reset=document.getElementById('resetBtn'); if(reset) reset.onclick=()=>{ if(confirm('Apagar todos os dados locais deste aparelho?')){ localStorage.removeItem(STORAGE_KEY); state=structuredClone(defaultState); render(); }};
}

function openBar(){
  if(!allOpeningCountsFilled()){
    toast('Preencha a quantidade inicial de todos os produtos.');
    view='stock'; render(); return;
  }
  if(!confirm('Confirmar a contagem inicial e abrir o bar?')) return;
  state.sessionOpen=true;
  state.sessionId=crypto.randomUUID();
  state.sessionOpenedAt=new Date().toISOString();
  state.sessionOpenedBy=state.currentUser.name;
  state.stockClose={};
  log('bar_aberto',{sessionId:state.sessionId,stockOpen:{...state.stockOpen}});
  saveState(); render();
}

function closeBar(){
  if(!allClosingCountsFilled()){
    toast('Preencha a quantidade final de todos os produtos.');
    view='stock'; render(); return;
  }
  const cmds=sessionCommands();
  const differences=trackedProducts().filter(p=>stockCalculation(p,cmds).diff!==0).length;
  const warning=differences?`\n\nAtenção: ${differences} produto(s) possuem diferença na conferência.`:'';
  if(!confirm(`Fechar o bar e gerar o PDF de fechamento?${warning}`)) return;

  const closure=buildClosingReport();
  state.closures.unshift(closure);
  cmds.forEach(c=>c.closed=true);
  state.sessionOpen=false;
  log('bar_fechado',{sessionId:closure.sessionId,total:closure.total,differences});
  saveState();
  generateClosingPdf(closure);
  render();
  toast('Bar fechado. PDF gerado.');
}

function buildClosingReport(){
  const cmds=sessionCommands();
  const total=cmds.reduce((s,c)=>s+commandTotal(c),0);
  const membersTotal=cmds.filter(c=>c.type==='member').reduce((s,c)=>s+commandTotal(c),0);
  const guestsTotal=cmds.filter(c=>c.type==='guest').reduce((s,c)=>s+commandTotal(c),0);
  const payments=cmds.flatMap(c=>c.payments||[]);
  const pix=payments.filter(p=>p.method==='pix').reduce((s,p)=>s+Number(p.value||0),0);
  const cash=payments.filter(p=>p.method==='cash').reduce((s,p)=>s+Number(p.value||0),0);
  return {
    id:crypto.randomUUID(),
    sessionId:state.sessionId,
    openedAt:state.sessionOpenedAt,
    openedBy:state.sessionOpenedBy || state.currentUser.name,
    closedAt:new Date().toISOString(),
    closedBy:state.currentUser.name,
    total,membersTotal,guestsTotal,pix,cash,
    stock:trackedProducts().map(p=>({name:p.name,...stockCalculation(p,cmds)})),
    commands:cmds.map(c=>({name:c.name,type:c.type,total:commandTotal(c),items:c.items.map(i=>({...i}))}))
  };
}

function generateClosingPdf(report){
  if(!report) return;
  if(!window.jspdf || !window.jspdf.jsPDF){
    alert('Não foi possível carregar o gerador de PDF. Confira a internet e tente novamente.');
    return;
  }
  const { jsPDF } = window.jspdf;
  const pdf=new jsPDF({unit:'mm',format:'a4'});
  const pageH=297;
  let y=15;

  function checkSpace(height=10){ if(y+height>282){ pdf.addPage(); y=15; } }
  function line(text,size=10,bold=false,indent=14){
    checkSpace(7);
    pdf.setFont('helvetica',bold?'bold':'normal');
    pdf.setFontSize(size);
    const parts=pdf.splitTextToSize(String(text),190-indent+14);
    pdf.text(parts,indent,y);
    y += 5.2*parts.length;
  }

  pdf.setFont('helvetica','bold'); pdf.setFontSize(18); pdf.text('TRIBUNUS MC',14,y); y+=8;
  pdf.setFontSize(14); pdf.text('RELATORIO DE FECHAMENTO DO BAR',14,y); y+=10;
  pdf.setDrawColor(110); pdf.line(14,y,196,y); y+=7;

  line(`Sessao: ${report.sessionId}`,8,false);
  line(`Abertura: ${fmtDate(report.openedAt)} - ${report.openedBy}`,10,false);
  line(`Fechamento: ${fmtDate(report.closedAt)} - ${report.closedBy}`,10,false);
  y+=3;

  line('RESUMO FINANCEIRO',12,true);
  line(`Total lancado: ${money(report.total)}`,10,true);
  line(`Membros: ${money(report.membersTotal)}`,10,false);
  line(`Convidados: ${money(report.guestsTotal)}`,10,false);
  if((report.pix||0)>0 || (report.cash||0)>0){
    line(`PIX registrado: ${money(report.pix)}`,10,false);
    line(`Dinheiro registrado: ${money(report.cash)}`,10,false);
  }
  y+=3;

  line('CONFERENCIA DE ESTOQUE',12,true);
  report.stock.forEach(item=>{
    checkSpace(23);
    line(item.name,10,true);
    line(`Inicial: ${item.initial} | Final: ${item.final} | Vendidos: ${item.sold}`,9,false,18);
    line(`Lancados nas comandas: ${item.launched} | Diferenca: ${Math.abs(item.diff)}`,9,false,18);
    line(`Resultado: ${item.status}`,9,true,18);
    y+=2;
  });

  y+=2; line('COMANDAS DA SESSAO',12,true);
  if(!report.commands.length){ line('Nenhuma comanda registrada.',9,false); }
  report.commands.forEach(c=>{
    checkSpace(12);
    line(`${c.name} - ${c.type==='member'?'Membro':'Convidado'} - ${money(c.total)}`,9,true);
  });

  checkSpace(16); y+=4;
  pdf.setDrawColor(110); pdf.line(14,y,196,y); y+=6;
  line('Documento gerado automaticamente pelo Tribunus Caixa.',8,false);

  const d=new Date(report.closedAt);
  const stamp=`${String(d.getDate()).padStart(2,'0')}-${String(d.getMonth()+1).padStart(2,'0')}-${d.getFullYear()}_${String(d.getHours()).padStart(2,'0')}-${String(d.getMinutes()).padStart(2,'0')}`;
  pdf.save(`TRIBUNUS_Fechamento_${stamp}.pdf`);
}

function showCommand(id){
  const c=state.commands.find(x=>x.id===id); if(!c) return;
  const app=document.getElementById('app');
  app.innerHTML=`<div class="section-title"><div><h2>${c.name}</h2><div class="muted">${c.type==='member'?'Membro':'Convidado'} · ${money(commandTotal(c))}</div></div><button class="btn secondary" id="backCommands">Voltar</button></div>
  <div class="product-grid">${state.products.map(p=>`<button class="product-btn" data-product="${p.id}" ${!state.sessionOpen||c.closed?'disabled':''}><strong>${p.name}</strong><span class="muted">${money(c.type==='member'?p.member:p.guest)}</span></button>`).join('')}<button class="product-btn" id="rachaoProduct" ${!state.sessionOpen||c.closed?'disabled':''}><strong>Rachão</strong><span class="muted">Dividir valor</span></button></div>
  <div class="card" style="margin-top:12px"><h3>Itens</h3>${c.items.length?`<div class="list">${c.items.map(i=>`<div class="row"><div><strong>${i.name}</strong><div class="muted">${money(i.unit)}</div></div><div class="controls"><button class="btn small secondary" data-transfer="${i.id}" ${c.closed?'disabled':''}>Transferir</button><button class="btn small danger" data-remove="${i.id}" ${c.closed?'disabled':''}>Remover</button></div></div>`).join('')}</div>`:'<div class="empty">Nenhum item lançado.</div>'}</div>`;
  document.getElementById('backCommands').onclick=()=>{view='commands';render();};
  document.querySelectorAll('[data-product]').forEach(b=>b.onclick=()=>{const p=state.products.find(x=>x.id===b.dataset.product);addItem(c,p);showCommand(c.id);});
  document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{ if(confirm('Remover este lançamento?')){removeLastItem(c.id,b.dataset.remove);showCommand(c.id);} });
  document.querySelectorAll('[data-transfer]').forEach(b=>b.onclick=()=>{
    const targets=sessionCommands().filter(x=>!x.closed&&x.id!==c.id); if(!targets.length){toast('Não há outra comanda aberta.');return;}
    const choice=prompt('Transferir para:\n'+targets.map((t,i)=>`${i+1}. ${t.name}`).join('\n')); const idx=Number(choice)-1; if(!targets[idx]) return;
    transferItem(c.id,b.dataset.transfer,targets[idx].id); showCommand(c.id);
  });
  const rachao=document.getElementById('rachaoProduct'); if(rachao) rachao.onclick=showRachao;
}
function showRachao(){
  if(!state.sessionOpen){toast('Abra o bar antes de usar o rachão.');return;}
  const open=sessionCommands().filter(c=>!c.closed);
  const app=document.getElementById('app');
  app.innerHTML=`<div class="section-title"><div><h2>Calculadora de Rachão</h2><div class="muted">Marque quem participa e informe o valor total</div></div><button class="btn secondary" id="rachaoBack">Voltar</button></div>
  <div class="card"><div class="field"><label>Valor total</label><input id="rachaoTotal" inputmode="decimal" placeholder="0,00"></div><div class="list">${open.map(c=>`<label class="row"><span>${c.name}</span><input type="checkbox" data-participant="${c.id}"></label>`).join('')||'<div class="empty">Abra comandas antes de usar o rachão.</div>'}</div><hr><div id="rachaoResult" class="muted">Selecione os participantes.</div><div class="controls" style="margin-top:12px"><button id="calcRachao" class="btn secondary">Calcular</button><button id="applyRachao" class="btn">Lançar nas comandas</button></div></div>`;
  let share=0, selected=[];
  const calc=()=>{ const total=Number((document.getElementById('rachaoTotal').value||'0').replace(',','.')); selected=[...document.querySelectorAll('[data-participant]:checked')].map(x=>x.dataset.participant); share=selected.length?total/selected.length:0; document.getElementById('rachaoResult').innerHTML=selected.length?`<strong>${selected.length} participantes</strong><br>Cada um paga <strong>${money(share)}</strong>`:'Selecione os participantes.'; };
  document.getElementById('calcRachao').onclick=calc;
  document.getElementById('applyRachao').onclick=()=>{ calc(); if(!selected.length||share<=0){toast('Preencha o valor e os participantes.');return;} const batch=crypto.randomUUID(); selected.forEach(id=>{const c=state.commands.find(x=>x.id===id); c.items.push({id:crypto.randomUUID(),productId:'rachao',name:'Rachão',qty:1,unit:share,at:new Date().toISOString(),batch});}); log('rachao_lancado',{batch,total:share*selected.length,share,participants:selected.map(id=>state.commands.find(c=>c.id===id)?.name)}); saveState(); toast('Rachão lançado.'); view='commands';render(); };
  document.getElementById('rachaoBack').onclick=()=>render();
}
function showHistory(){
  document.getElementById('app').innerHTML=`<div class="section-title"><div><h2>Histórico</h2><div class="muted">Alterações registradas neste aparelho</div></div><button id="histBack" class="btn secondary">Voltar</button></div><div class="list">${state.history.slice(0,100).map(h=>`<div class="row"><div><strong>${h.action.replaceAll('_',' ')}</strong><div class="muted">${new Date(h.at).toLocaleString('pt-BR')} · ${h.user}</div></div></div>`).join('')||'<div class="empty">Sem histórico.</div>'}</div>`;
  document.getElementById('histBack').onclick=()=>render();
}
function toast(msg){ const t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2200); }

document.querySelectorAll('.nav-item').forEach(b=>b.onclick=()=>{view=b.dataset.view;render();});
render();

if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }
