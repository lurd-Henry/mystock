import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardActivity from './DashboardActivity.jsx';
import { ArrowDownLeft, ArrowRight, BarChart3, Bell, Boxes, CalendarDays, Check, ChevronDown, ClipboardList, Home as HomeIcon, LayoutGrid, LogOut, Menu, Package, Plus, Search, ShoppingBag, TriangleAlert, Users, Wallet, Wrench, X } from 'lucide-react';

export function Brand() {
  return <div className="brand"><span className="brand-icon"><Package size={21}/></span><span>MyStock</span></div>;
}

export function StockIllustration({className=''}) {
  return <svg className={className} viewBox="0 0 390 190" role="img" aria-label="Illustration of produce crates and stock boxes">
    <g stroke="#392b79" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
      <path d="M20 169 Q160 148 372 156 L386 175 Q202 192 20 176Z" fill="#c6bdfa" stroke="none"/>
      <path d="M249 48 328 25 378 43 299 67Z" fill="#d5c8ff"/>
      <path d="M249 48 299 67 299 143 249 124Z" fill="#a593f0"/>
      <path d="M299 67 378 43 378 119 299 143Z" fill="#7559e8"/>
      <path d="M279 39 329 57 345 52 295 34Z" fill="#b9a8ff"/>
      <path d="M329 57 345 52 345 70 329 75Z" fill="#c6b6ff"/>
      <path d="M270 83 344 63 386 78 311 101Z" fill="#c5b7ff"/>
      <path d="M270 83 311 101 311 160 270 145Z" fill="#a394f1"/>
      <path d="M311 101 386 78 386 139 311 160Z" fill="#765be5"/>
      <path d="M339 112 365 104 365 117 339 125Z" fill="#d2c7ff"/>
      <path d="M20 106 117 84 236 104 139 133Z" fill="#b9a6ff"/>
      <path d="M20 106 139 133 139 174 20 147Z" fill="#7961dc"/>
      <path d="M139 133 236 104 236 146 139 174Z" fill="#5b42c1"/>
      <path d="M22 120 139 147 235 119 235 129 139 157 22 130Z" fill="#a996f5"/>
      <path d="M22 137 139 163 235 135 235 145 139 174 22 147Z" fill="#a996f5"/>
      <path d="M91 104 C68 81 38 79 30 62 Q21 46 41 49 Q67 54 91 89 Q63 51 72 34 Q84 22 96 48 Q105 69 104 91 Q105 47 123 37 Q137 31 133 53 Q130 72 109 101Z" fill="#9fbc86"/>
      <path d="M95 100 Q79 70 46 57 M101 96 Q91 63 81 42 M107 99 Q117 72 127 48" fill="none" stroke="#536d52" strokeWidth="2"/>
      <path d="M139 103 Q142 77 160 68 Q176 66 169 81 Q160 96 141 113Z" fill="#f59a55"/>
      <path d="M164 72 Q154 59 157 50 Q164 49 169 66 Q174 50 181 52 Q185 62 169 72" fill="#91b781"/>
      <path d="M116 107 Q123 82 140 77 Q153 80 145 91 L121 115Z" fill="#ef8950"/>
      <path d="M140 80 Q135 67 139 62 Q147 62 149 76 Q154 65 161 66 Q162 75 147 82" fill="#9cbd89"/>
      <path d="M20 106 139 132 236 104 236 115 139 143 20 117Z" fill="#8e78ec"/>
      <path d="M31 117 31 148 M128 141 128 170 M151 139 151 167 M222 119 222 148" fill="none"/>
    </g>
  </svg>;
}

export function Workspace({auth, items, stockAlerts, page, setPage, onLogout, onInvite, onAdd, children, search, setSearch}) {
  const supervisor = auth.user.role === 'inventory_supervisor';
  const admin = auth.user.role === 'admin';
  const [alerts, setAlerts] = useState(false);
  const [sidebarOpen,setSidebarOpen]=useState(false);
  const searchRef = useRef(null);
  const menuRef=useRef(null), sidebarRef=useRef(null);
  useEffect(()=>{
    if(!sidebarOpen)return;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    sidebarRef.current?.querySelector('.sidebar-close')?.focus();
    const media=window.matchMedia('(max-width: 680px)');
    const resize=()=>{if(!media.matches)setSidebarOpen(false);};
    const keydown=e=>{
      if(e.key==='Escape')setSidebarOpen(false);
      if(e.key==='Tab'){
        const focusable=[...sidebarRef.current.querySelectorAll('a[href], button:not([disabled])')];
        if(!focusable.length)return;
        if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable.at(-1).focus();}
        else if(!e.shiftKey&&document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0].focus();}
      }
    };
    media.addEventListener('change',resize);
    window.addEventListener('keydown',keydown);
    return ()=>{
      document.body.style.overflow=previousOverflow;
      media.removeEventListener('change',resize);window.removeEventListener('keydown',keydown);
      if(media.matches)menuRef.current?.focus();
    };
  },[sidebarOpen]);
  useEffect(() => {
    const shortcut = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const low = stockAlerts||items.filter(x => x.stock_status === 'Low on Stock' || x.stock_status === 'Out of Stock');
  const go = next => { setPage(next); setAlerts(false);setSidebarOpen(false); };
  const nav = [
    ['overview', 'Overview', LayoutGrid], ['inventory', 'All inventory', Package],
    ['supply', 'Daily Supply', CalendarDays],
    ['purchase', 'Daily Purchase', ShoppingBag],
    ...(['inventory_supervisor','admin'].includes(auth.user.role) ? [['ingredients','Ingredients',ClipboardList],['kitchenSupplies','Kitchen equipment & crockery',Package],['badStock','Bad / Spoilt Stocks',TriangleAlert]] : []),
    ...(supervisor ? [['restock', 'Purchase schedule', ShoppingBag]] : []),
    ...(supervisor ? [['deduct','Deduct stock',ArrowDownLeft]] : []),
    ...(['inventory_supervisor','admin','chef'].includes(auth.user.role) ? [['activity','Daily Activity Log',ClipboardList]] : []),
    ...(['inventory_supervisor','admin'].includes(auth.user.role) ? [['alerts','Stock alerts',Bell]] : []),
    ...(admin ? [['adminReports','Daily email reports',ClipboardList]] : []),
    ...(admin ? [['identityReview','Duplicate stock review',Boxes]] : []),
    ['operations', 'Operations & IT', Wrench]
  ];
  const titles = { overview:'Overview', inventory:'All inventory', supply:'Daily Supply', purchase:'Daily Purchase', ingredients:'Ingredients', kitchenSupplies:'Kitchen equipment & crockery', badStock:'Bad / Spoilt Stocks', restock:'Purchase schedule', operations:'Operations & IT',deduct:'Deduct stock',activity:'Daily Activity Log',alerts:'Stock alerts',adminReports:'Daily email reports' };
  titles.identityReview='Duplicate stock review';
  return <div className="shell workspace-shell">
    {sidebarOpen&&<button className="sidebar-backdrop" aria-label="Close navigation" tabIndex={-1} onClick={()=>setSidebarOpen(false)}/>}
    <aside ref={sidebarRef} id="workspace-sidebar" className={'sidebar workspace-sidebar'+(sidebarOpen?' is-open':'')}
      role={sidebarOpen?'dialog':undefined} aria-modal={sidebarOpen?true:undefined} aria-label="Workspace navigation">
      <div className="sidebar-brand-row"><Link to="/" className="brand-link" onClick={()=>setSidebarOpen(false)}><Brand/></Link>
        <button className="sidebar-close" aria-label="Close navigation" onClick={()=>setSidebarOpen(false)}><X size={20}/></button></div>
      <div className="workspace workspace-select"><span className="workspace-icon"><HomeIcon size={17}/></span><span><b>{auth.user.team_name || 'Restaurant'}</b><small>Restaurant workspace</small></span><ChevronDown size={15}/></div>
      <div className="side-label">WORKSPACE</div>
      <nav>{nav.map(([key, label, Icon]) => <button key={key} className={'nav ' + (page === key ? 'active' : '')} onClick={() => go(key)}><Icon size={18}/><span>{label}</span></button>)}
        {(auth.user.role === 'chef' || auth.user.role === 'admin') && (
  <Link to="/kitchen" className="nav">
    <ClipboardList size={18} />
    <span>Kitchen portal</span>
  </Link>
)}
        {(supervisor || auth.user.role === 'admin') && <button className="nav" onClick={()=>{setSidebarOpen(false);onInvite();}}><Users size={18}/><span>Team</span></button>}
      </nav>
      <div className="sidebar-space"/>
      <div className="workspace-profile"><span className="avatar">{auth.user.full_name?.[0] || 'M'}</span><span><b>{auth.user.full_name}</b><small>{auth.user.role.replaceAll('_',' ')}</small></span><button onClick={onLogout} title="Sign out"><LogOut size={17}/></button></div>
    </aside>
    <main className="main workspace-main"><header className="topbar workspace-topbar">
      <button ref={menuRef} className="sidebar-toggle" aria-label="Open navigation" aria-controls="workspace-sidebar"
        aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(true)}><Menu size={20}/></button>
      <div className="breadcrumbs"><span>Workspace</span><i>/</i><b>{titles[page]}</b></div>
      <div className="top-right"><div className="global-search"><Search size={16}/><input ref={searchRef} aria-label="Search inventory" placeholder="Search inventory..." value={search} onChange={e => {setSearch(e.target.value); if(page !== 'inventory') go('inventory');}}/><kbd>⌘ K</kbd></div>
        <div className="alert-wrap"><button className="top-control" title="Stock alerts" onClick={() => setAlerts(!alerts)}><Bell size={17}/>{low.length > 0 && <i/>}</button>
          {alerts && <div className="alert-popover"><b>Stock alerts</b><p>{low.length ? low.length + ' items need attention.' : 'No low stock alerts.'}</p><button onClick={() => go(['inventory_supervisor','admin'].includes(auth.user.role)?'alerts':'overview')}>View alerts <ArrowRight size={14}/></button></div>}</div>
        <span className="date-control"><CalendarDays size={16}/>{new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</span>
      </div>
    </header>{children}</main>
  </div>;
}

export function Overview({auth, items, stockAlerts, loading, onAdd, onInventory, onAlerts}) {
  const low = stockAlerts||items.filter(x => x.stock_status === 'Low on Stock' || x.stock_status === 'Out of Stock');
  const categories = useMemo(() => {
    const map = new Map();
    items.forEach(x => {const key = x.category || 'Uncategorized'; map.set(key, (map.get(key) || 0) + 1);});
    return [...map].sort((a,b) => b[1] - a[1]);
  }, [items]);
  const value = items.reduce((total, x) => total + Number(x.total_value || 0), 0);
  const money = '₦' + value.toLocaleString('en-NG',{maximumFractionDigits:2});
  const cards = [
    [Package, 'Active items', items.length, 'Across ' + categories.length + ' categories', 'purple'],
    [TriangleAlert, 'Low stock', low.length, 'Includes ' + items.filter(x=>x.stock_status==='Out of Stock').length + ' out of stock', 'orange'],
    [ClipboardList, 'Categories', categories.length, 'In your inventory', 'pink'],
    [Wallet, 'Inventory value', money, 'Current recorded value', 'teal']
  ];
  return <div className="content overview-content">
    <section className="overview-hero"><div><span className="hero-eyebrow"><i/> TODAY’S STOCK BRIEF</span><h1>Inventory overview</h1><p>Track ingredients and supplies, and see what needs attention before service.</p>
      <div className="overview-actions">{auth.user.role === 'inventory_supervisor' && <button className="primary" onClick={onAdd}><Plus size={17}/> Add stock item</button>}<button className="secondary" onClick={onInventory}><ClipboardList size={16}/> View inventory</button></div>
    </div><StockIllustration className="overview-illustration"/></section>
    <div className="overview-stats">{cards.map(([Icon,label,metric,detail,tone]) => <article className="overview-stat" key={label}><div><span className={'metric-icon ' + tone}><Icon size={16}/></span><b>{label}</b></div><strong>{loading ? '…' : metric}</strong><small>{detail}</small></article>)}</div>
    <div className="overview-grid"><section className="overview-panel"><div className="panel-heading"><div><h2>Inventory by category</h2><p>Items tracked in each category</p></div><BarChart3 size={19}/></div>
      {categories.length ? <CategoryChart categories={categories.slice(0,8)} items={items}/> : <div className="overview-empty">{loading ? 'Loading inventory…' : 'Categories will appear when items are added.'}</div>}
    </section><section className="overview-panel"><div className="panel-heading"><div><h2>Needs attention</h2><p>Review before your next service</p></div><span className="alert-count">{low.length} alerts</span></div>
      {low.length ? <div className="attention-list">{low.slice(0,6).map(x => <button key={x.alert_key||x.id} onClick={onAlerts||onInventory}><span className={'metric-icon ' + (x.level==='out' ? 'pink' : 'orange')}><TriangleAlert size={16}/></span><span><b>{x.item_name}</b><small>{x.report?
        'Inventory '+(x.report.main.present?x.report.main.quantity:'—')+' · Kitchen '+(x.report.kitchen.present?x.report.kitchen.quantity:'—')+' · Total '+x.report.total.quantity+' '+x.alert_unit:
        Number(x.alert_quantity??x.quantity)+' '+(x.alert_unit||x.unit)}</small></span><em className={x.level==='out' ? 'out' : ''}>{x.report?.label||(x.level==='out'?'Out of Stock':'Low on Stock')}</em></button>)}</div> : <div className="overview-empty"><Check size={18}/> {loading ? 'Loading alerts…' : 'No items need attention.'}</div>}
      <button className="panel-link" onClick={onInventory}>View all inventory <ArrowRight size={15}/></button>
    </section></div>
    <DashboardActivity token={auth.token} restaurant={auth.user.team_name||'MyStock'}/>
  </div>;
}

function CategoryChart({categories, items}) {
  const points = categories.map(([name,count],i) => ({
    name, count,
    low: items.filter(x => (x.category || 'Uncategorized') === name && ['Low on Stock','Out of Stock'].includes(x.stock_status)).length,
    x: 42 + i * 496 / Math.max(1,categories.length-1)
  }));
  const max = Math.max(1,...points.map(p=>p.count));
  if (points.length === 1) return <div className="single-category-chart">
    <b>{points[0].name}</b><div><span>Items</span><i style={{width:'100%'}}/><strong>{points[0].count}</strong></div>
    <div><span>Needs attention</span><i className="low" style={{width:(points[0].low/max*100)+'%'}}/><strong>{points[0].low}</strong></div>
  </div>;
  const y = n => 148 - n / max * 118;
  function curve(field) {
    return points.map((p,i) => i === 0 ? 'M '+p.x+' '+y(p[field]) : 'C '+((points[i-1].x+p.x)/2)+' '+y(points[i-1][field])+' '+((points[i-1].x+p.x)/2)+' '+y(p[field])+' '+p.x+' '+y(p[field])).join(' ');
  }
  const main = curve('count'), low = curve('low'), last = points[points.length-1];
  return <div className="area-chart"><div className="chart-legend"><span><i/> Items</span><span><i/> Needs attention</span></div>
    <svg viewBox="0 0 560 180" role="img" aria-label={points.map(p=>p.name+': '+p.count+' items, '+p.low+' needing attention').join('; ')}>
      {[0,.33,.66,1].map(n=><g key={n}><line x1="38" x2="545" y1={y(n*max)} y2={y(n*max)} stroke="#dfe0ed" strokeDasharray="3 4"/><text x="30" y={y(n*max)+4} textAnchor="end" fill="#73778c" fontSize="10">{Math.round(n*max)}</text></g>)}
      <path d={main+' L '+last.x+' 148 L 42 148 Z'} fill="#e9e3ff"/>
      <path d={main} fill="none" stroke="#5940e7" strokeWidth="2.5" strokeLinecap="round"/>
      <path d={low} fill="none" stroke="#228b79" strokeWidth="2.5" strokeLinecap="round"/>
      {points.map(p=><text key={p.name} x={p.x} y="169" textAnchor="middle" fill="#686c81" fontSize="9">{p.name.length>11?p.name.slice(0,10)+'…':p.name}</text>)}
    </svg></div>;
}
