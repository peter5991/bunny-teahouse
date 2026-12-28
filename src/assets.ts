declare global {
  interface Window {
    /** Injected by tools/package.mjs in the self-contained copy only. */
    __TEA_ASSETS__?: Record<string, string>
  }
}

function resource(path: string): string {
  return globalThis.window?.__TEA_ASSETS__?.[path] ?? './' + path
}

export function asset(id: string): string {
  return resource('img/' + id + '.webp')
}

export const invitationURL = () => resource('img/invitation.jpg')

export function soundURL(filename: string): string {
  return resource('audio/' + filename)
}

// Use short-lived object URLs for downloads. Embedded browsers can ignore large data URLs.
export function jpegFile(data:string) {
  const header='data:image/jpeg;base64,'
  if(!data.startsWith(header))throw Error('照片格式有误')
  const binary=atob(data.slice(header.length))
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
  return new Blob([bytes],{type:'image/jpeg'})
}

export function downloadFile(file:Blob,name:string){
  const link=document.createElement('a')
  const url=URL.createObjectURL(file)
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export function registerOffline(): void {
  if (!import.meta.env.PROD || window.__TEA_ASSETS__ || !window.isSecureContext ||
      !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return

  // Resolve relative to the document, including installations under a subdirectory.
  void navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => window.dispatchEvent(new Event('tea-offline-ready')))
    .catch(() => window.dispatchEvent(new Event('tea-offline-error')))
}
