import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Boxes, CalendarDays, ChevronDown, Clock3, LayoutDashboard, LogOut, MapPin, Maximize2, Minimize2, Plus, Search, Settings2, ShieldCheck, ShoppingBag, Users, Wrench, X } from 'lucide-react';
import api from './api.js';
import Operations from './Operations.jsx';
import { InventoryView, StockDialog, EditStockDetails } from './StockInventory.jsx';
import { Brand, Overview, Workspace } from './WorkspaceUI.jsx';
import Home from './PublicHome.jsx';
import { SmartAdd, SupervisorDeduction, DailyActivity, StockManagement, StockAlerts } from './InventoryWorkflows.jsx';
import DailySupply from './DailySupply.jsx';
import KitchenPortal from './KitchenPortal.jsx';
import { ManagedIngredients, ManagedSupplies, BadStockRegister } from './IngredientOperations.jsx';

const roleNames = { admin: 'Administrator', inventory_supervisor: 'Supervisor', chef: 'Chef', hostess: 'Hostess' };
const isUsageTracked = item => !['stationery','stationary','cutlery','cutleries','tissue','tissues','cleaningmaterial','cleaningmaterials'].includes(String(item.category||'').toLowerCase().replace(/[^a-z]/g,''));

export default function App() {
  const [auth, setAuth] = useState(() => { try { const saved=JSON.parse(localStorage.getItem('mystock-auth')); return saved?.token&&saved?.user?.role?saved:null; } catch { localStorage.removeItem('mystock-auth'); return null; } });
  const nav = useNavigate();
  const login = data => { setAuth(data); localStorage.setItem('mystock-auth', JSON.stringify(data)); nav(data.user.role==='chef'?'/kitchen':'/inventory'); };
  const logout = () => { localStorage.removeItem('mystock-auth'); setAuth(null); nav('/login'); };
return (
  <Routes>
    <Route path="/" element={<Home auth={auth} />} />

    <Route
      path="/signup"
      element={auth ? <Navigate to="/inventory" replace /> : <TeamSignup onLogin={login} />}
    />

    <Route path="/register" element={<Navigate to="/signup" replace />} />

    <Route
      path="/login"
      element={
        auth
          ? <Navigate to={auth.user.role === 'chef' ? '/kitchen' : '/inventory'} replace />
          : <Login onLogin={login} />
      }
    />

    <Route
      path="/me/register"
      element={auth ? <Navigate to="/inventory" replace /> : <StaffRegister onLogin={login} />}
    />

    <Route
      path="/inventory"
      element={auth ? <Dashboard auth={auth} onLogout={logout} /> : <Navigate to="/login" replace />}
    />

    <Route
      path="/kitchen"
      element={
        !auth
          ? <Navigate to="/login" replace />
          : ['chef', 'admin'].includes(auth.user.role)
            ? <KitchenPage token={auth.token} />
            : <Navigate to="/inventory" replace />
      }
    />

    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
}

function KitchenPage({token}) {
  const nav=useNavigate();
  const [ingredients,setIngredients]=useState([]),[pending,setPending]=useState([]);
  const readDays=useCallback(async(start,end)=>{
    const data=await api('/api/inventory/activity?view=kitchen&start='+start+'&end='+end,{token});
    setIngredients(data.ingredients||[]);
    setPending(data.pendingSpoilage||[]);
    return data;
  },[token]);
  const saveDay=useCallback((id,values)=>api('/api/inventory/'+id+'/withdraw',{token,method:'POST',
    body:JSON.stringify({kitchenAction:'updateDay',values})}),[token]);
  const recordUsage=useCallback((id,values)=>api('/api/inventory/'+id+'/withdraw',{token,method:'POST',
    body:JSON.stringify({kitchenAction:'ingredientUsage',values})}),[token]);
  const saveIngredientDay=useCallback((id,values)=>api('/api/inventory/'+id+'/withdraw',{token,method:'POST',
    body:JSON.stringify({kitchenAction:'ingredientDailyUsage',values})}),[token]);
  const processSpoilage=useCallback(id=>api('/api/inventory/'+id+'/withdraw',{token,method:'POST',
    body:JSON.stringify({kitchenAction:'processSpoilage'})}),[token]);
  const productionAction=useCallback((kitchenAction,values)=>api('/api/inventory/meal/withdraw',{token,method:'POST',
    body:JSON.stringify({kitchenAction,values})}),[token]);
  const receivedAction=useCallback((id,values)=>api('/api/inventory/'+id+'/withdraw',{token,method:'POST',
    body:JSON.stringify({kitchenAction:'receivedUsage',values})}),[token]);
  return <KitchenPortal readDays={readDays} saveDay={saveDay} ingredients={ingredients} pending={pending}
    recordUsage={recordUsage} saveIngredientDay={saveIngredientDay} processSpoilage={processSpoilage} productionAction={productionAction} receivedAction={receivedAction} onExit={()=>nav('/inventory')}/>;
}

function Login({onLogin,showSetup}){
  const [email,Semail]=useState(''),[password,Spass]=useState(''),[error,Serror]=useState(''),[busy,Sbusy]=useState(false);
  async function submit(e){e.preventDefault();Sbusy(true);Serror('');try{onLogin(await api('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})}));}catch(err){Serror(err.message)}finally{Sbusy(false)}}
  return <main className="auth"><section className="auth-visual"><Brand/><div className="visual-copy"><span className="kicker light">THE RESTAURANT STOCKROOM</span><h1>Know what's<br/>in the kitchen.</h1><p>Every ingredient accounted for.<br/>Every shift starts with clarity.</p></div><div className="visual-foot">MADE FOR THE PEOPLE WHO MAKE IT HAPPEN <span>✳</span></div></section><section className="auth-content"><div className="auth-inner"><div className="small-brand"><Brand/></div><span className="kicker">STAFF ACCESS</span><h2>Welcome back.</h2><p className="sub">Sign in to see what the kitchen has in stock.</p><form onSubmit={submit} className="stack"><label>Work email<input type="email" autoComplete="username" placeholder="you@restaurant.com" value={email} onChange={e=>Semail(e.target.value)} required/></label><label>Password<input type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e=>Spass(e.target.value)} required/></labe
