// Only the official GIS script handles the Google account/password. Tokens stay
// in memory until posted to FixLink; never put them in storage or a URL.
export interface GoogleIdentityClient {
  initialize(options: { client_id: string; nonce: string; callback(response: { credential?: string }): void; ux_mode: 'popup'; auto_select: false }): void
  renderButton(element: HTMLElement, options: { theme: 'outline'; size: 'large'; text: 'continue_with'; width: number; locale: 'vi' }): void
}
declare global { interface Window { google?: { accounts?: { id?: GoogleIdentityClient } } } }
let scriptPromise: Promise<GoogleIdentityClient> | undefined
export function loadGoogleIdentity(): Promise<GoogleIdentityClient> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id)
  scriptPromise ??= new Promise<GoogleIdentityClient>((resolve, reject) => {
    const script = document.createElement('script')
    let timer: ReturnType<typeof setTimeout>
    const fail = () => { clearTimeout(timer); script.remove(); reject(new Error('Không tải được Google. Bạn vẫn có thể đăng nhập bằng email và mật khẩu.')) }
    script.src = 'https://accounts.google.com/gsi/client'; script.async = true; script.defer = true
    script.onload = () => { clearTimeout(timer); const client = window.google?.accounts?.id; if (client) resolve(client); else fail() }
    script.onerror = fail
    timer = setTimeout(fail, 15000)
    document.head.appendChild(script)
  }).catch(error => { scriptPromise = undefined; throw error })
  return scriptPromise
}
