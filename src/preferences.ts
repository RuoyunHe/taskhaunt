export function preference(key:string, fallback:string) {
  try {return localStorage.getItem('taskhaunt:'+key)??fallback}
  catch {return fallback}
}
export function remember(key:string,value:string) {
  try {localStorage.setItem('taskhaunt:'+key,value)} catch { /* Room data uses IndexedDB. */ }
}
