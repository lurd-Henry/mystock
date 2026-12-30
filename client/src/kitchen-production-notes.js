// Keep meal-level and item-level notes together in each exported row.
export function productionNotes(production, line) {
  const mealNote=String(production?.notes||'').trim();
  const itemNote=String(line?.notes||'').trim();
  if(mealNote&&itemNote&&mealNote!==itemNote)return `Production: ${mealNote}\nItem: ${itemNote}`;
  return itemNote||mealNote;
}
