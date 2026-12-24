const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export default async function api(path, options = {}) {
  const { token, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && rest.body instanceof FormData;
  const headers = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...rest.headers
  };
  if(typeof navigator!=='undefined'&&!navigator.onLine){
    const error=new Error('You are offline. Check your internet connection and try again.');
    error.code='OFFLINE';throw error;
  }
  let res;
  try{res=await fetch(`${API}${path}`, { ...rest, headers });}
  catch(cause){
    const offline=typeof navigator!=='undefined'&&!navigator.onLine;
    const error=new Error(offline?'You are offline. Check your internet connection and try again.':
      'We couldn’t reach MyStock. Check your connection and try again.');
    error.code=offline?'OFFLINE':'NETWORK_ERROR';error.cause=cause;throw error;
  }
  if (res.status === 204) return null;
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    if (res.status === 401 && token && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('mystock:session-expired'));
    }
    const error = Error(res.status>=500
      ?'Sorry, we ran into a problem while completing that request. Please try again shortly.'
      :data.message || 'We couldn’t complete that request. Please review the details and try again.');
    error.code = data.code;
    error.item = data.item;
    throw error;
  }
  return data;
}
