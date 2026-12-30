// Fetch the complete matching report in manageable pages.
export async function collectReportPages(loadPage,field,limit=500) {
  const rows=[];let offset=0;
  for(;;){
    const page=await loadPage(offset,limit);
    const entries=page[field]||[];
    rows.push(...entries);
    if(!entries.length||entries.length<limit||(typeof page.count==='number'&&rows.length>=page.count))break;
    offset+=entries.length;
  }
  return rows;
}
