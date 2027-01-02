import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import api from './api.js';
import { downloadXlsx } from './xlsx-download.js';
import './stock-excel-download.css';

export const stockExportHeadings=['Item','Category','Storage location','Unit','Main Inventory',
  'Main status','Kitchen Storage','Kitchen status','Total available','Overall status','Low-stock threshold'];
export function stockExportRows(rows){
  return rows.map(r=>[r.name,r.category||'',r.location||'',r.unit||'',r.main??'',r.mainStatus,
    r.kitchen??'',r.kitchenStatus,r.total??'',r.totalStatus,r.threshold??'']);
}
export default function StockExcelDownload({token,kind}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function download(){
    if(busy)return;
    setBusy(true);setError('');
    try{
      const data=await api('/api/inventory/stock-export?kind='+kind,{token});
      if(!data.rows.length){setError('There are no stock records to export.');return;}
      downloadXlsx('mystock-'+kind+'-'+new Date().toISOString().slice(0,10),stockExportHeadings,stockExportRows(data.rows),
        {widths:[30,22,24,14,20,20,20,20,20,20,24]});
    }catch(e){setError(e.message||'Could not prepare the Excel download.');}
    finally{setBusy(false);}
  }
  return <div className="stock-excel-download">
    <button type="button" className="stock-excel-button" disabled={busy} onClick={download}>
      <FileSpreadsheet size={17}/>{busy?'Preparing Excel…':'Download '+(kind==='inventory'?'Inventory':'Ingredients')+' (.xlsx)'}
    </button>
    {error&&<span role="alert" className="error">{error}</span>}
  </div>;
}
