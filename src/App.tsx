import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { Boxes, Home, LogOut, Moon, Package, ScanLine, Sun, Warehouse as WarehouseIcon, WifiOff } from 'lucide-react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import { auth, configured, db } from './lib/firebase'
import type { Role, UserProfile, Warehouse } from './types'
import { ProductPage } from './features/products/ProductPage'
import { InventoryPage } from './features/inventory/InventoryPage'
import { MovementsPage } from './features/movements/MovementsPage'

const roles: Record<Role, string> = {
  admin: 'Administrador',
  operator_us: 'Operador Estados Unidos',
  operator_mx: 'Operador México',
}

function isProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return typeof p.active === 'boolean' && typeof p.role === 'string' &&
    Object.hasOwn(roles, p.role) && Array.isArray(p.warehouses) &&
    p.warehouses.every((w: unknown) => typeof w === 'string' && /^[A-Za-z0-9_-]+$/.test(w)) &&
    typeof p.canViewCosts === 'boolean'
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!auth) return
    setBusy(true)
    setMessage('')
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password)
    } catch {
      setMessage('No se pudo iniciar sesión. Revisa tus datos y tu conexión.')
    } finally { setBusy(false) }
  }
  async function reset() {
    if (!auth || !email.trim()) {
      setMessage('Escribe tu correo para recuperar la contraseña.')
      return
    }
    try {
      await sendPasswordResetEmail(auth, email.trim())
      setMessage('Si el correo está registrado, recibirás instrucciones para recuperar tu contraseña.')
    } catch {
      setMessage('No se pudo enviar la solicitud. Revisa el correo y tu conexión.')
    }
  }
  return <main className="login"><section className="card login-card">
    <div className="brand-mark">K</div>
    <h1>Kosbell Inventory</h1>
    <p>Accede a tu espacio de trabajo.</p>
    <form onSubmit={submit}>
      <label htmlFor="email">Correo electrónico</label>
      <input id="email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
      <label htmlFor="password">Contraseña</label>
      <input id="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
      <button disabled={busy}>{busy ? 'Ingresando…' : 'Iniciar sesión'}</button>
    </form>
    <button className="text-button" type="button" onClick={reset}>¿Olvidaste tu contraseña?</button>
    {message && <p role="status">{message}</p>}
  </section></main>
}

function WarehouseList({ ids }: { ids: string[] }) {
  const [items, setItems] = useState<Record<string, Warehouse>>({})
  const [error, setError] = useState(false)
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const key = ids.join(',')
  useEffect(() => {
    if (!db) return
    const database = db
    const unsubscribes = ids.map(id => onSnapshot(doc(database, 'warehouses', id), { includeMetadataChanges: true }, snapshot => {
      setItems(previous => {
        const next = { ...previous }
        if (snapshot.exists()) next[id] = snapshot.data() as Warehouse
        else delete next[id]
        return next
      })
      if (!snapshot.metadata.fromCache) setLastSync(new Date())
    }, () => setError(true)))
    return () => unsubscribes.forEach(unsubscribe => unsubscribe())
    // The key changes whenever the authorized warehouse list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return <section>
    <h2>Bodegas autorizadas</h2>
    <p>Última sincronización con el servidor: {lastSync ? lastSync.toLocaleString() : 'aún no confirmada'}</p>
    {error && <p role="alert">No se pudieron consultar las bodegas. Revisa tu conexión y permisos.</p>}
    {ids.length === 0 && <p>No tienes bodegas asignadas. Contacta al administrador.</p>}
    <div className="grid">{ids.map(id => <article className="card warehouse" key={id}>
      <WarehouseIcon aria-hidden="true" />
      <div><h3>{items[id]?.name || id}</h3><p>{items[id] ? (items[id].active ? 'Activa' : 'Inactiva') : 'Cargando o sin conexión…'}</p></div>
    </article>)}</div>
  </section>
}

function Session({ user }: { user: User }) {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'denied'>('loading')
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  const location = useLocation()
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    if (!db) return
    return onSnapshot(doc(db, 'users', user.uid), snapshot => {
      const data: unknown = snapshot.data()
      if (!isProfile(data) || !data.active) {
        setProfile(null)
        setState('denied')
      } else {
        setProfile(data)
        setState('ready')
      }
    }, () => { setProfile(null); setState('denied') })
  }, [user.uid])
  if (state === 'loading') return <main className="center">Verificando acceso…</main>
  if (state === 'denied' || !profile) return <main className="center"><div className="card">
    <h1>Acceso no disponible</h1><p>Tu cuenta está inactiva o no tiene un perfil autorizado. Contacta al administrador.</p>
    <button onClick={() => auth && signOut(auth)}>Cerrar sesión</button>
  </div></main>
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">K</span><strong>Kosbell <small>Inventory</small></strong></div>
      <nav aria-label="Navegación principal">
        <Link aria-current={location.pathname === '/' ? 'page' : undefined} to="/"><Home /> Inicio</Link>
        <Link aria-current={location.pathname.startsWith('/products') ? 'page' : undefined} to="/products"><Package /> Productos</Link>
        <Link aria-current={location.pathname.startsWith('/inventory') ? 'page' : undefined} to="/inventory"><Boxes /> Inventario</Link>
        <Link aria-current={location.pathname === '/warehouses' ? 'page' : undefined} to="/warehouses"><WarehouseIcon /> Bodegas</Link>
        <Link aria-current={location.pathname.startsWith('/movements') ? 'page' : undefined} to="/movements"><ScanLine /> Movimientos</Link>
      </nav>
      <div className="sidebar-footer"><p>{user.email}<br /><small>{roles[profile.role]}</small></p>
        <button className="text-button" onClick={() => setDark(!dark)}>{dark ? <Sun /> : <Moon />} {dark ? 'Modo claro' : 'Modo oscuro'}</button>
        <button className="text-button" onClick={() => auth && signOut(auth)}><LogOut /> Cerrar sesión</button>
      </div>
    </aside>
    <main className="content">
      <header><span>Mi espacio</span><h1>{location.pathname === '/warehouses' ? 'Bodegas' : location.pathname === '/products' ? 'Catálogo' : location.pathname === '/inventory' ? 'Inventario' : location.pathname === '/movements' ? 'Movimientos' : 'Bienvenido a Kosbell'}</h1></header>
      <Routes>
        <Route path="/" element={<><p className="intro">Consulta las bodegas disponibles para tu cuenta.</p><WarehouseList ids={profile.warehouses} /></>} />
        <Route path="/products" element={<ProductPage profile={profile} />} />
        <Route path="/inventory" element={<InventoryPage profile={profile} />} />
        <Route path="/movements" element={<MovementsPage profile={profile} />} />
        <Route path="/warehouses" element={<WarehouseList ids={profile.warehouses} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <section className="card installation"><h2>Instalar en tu dispositivo</h2>
        <p>En iPhone o iPad, abre esta página en Safari, pulsa Compartir y selecciona «Agregar a inicio». En Android, usa «Instalar aplicación» o «Agregar a pantalla principal» en el menú del navegador.</p>
      </section>
    </main>
    <nav className="mobile-nav" aria-label="Navegación móvil">
      <Link aria-current={location.pathname === '/' ? 'page' : undefined} to="/"><Home /> Inicio</Link>
      <Link aria-current={location.pathname.startsWith('/inventory') ? 'page' : undefined} to="/inventory"><Boxes /> Inventario</Link>
      <Link aria-current={location.pathname.startsWith('/movements') ? 'page' : undefined} to="/movements"><ScanLine /> Escanear</Link>
      <Link aria-current={location.pathname.startsWith('/movements') ? 'page' : undefined} to="/movements"><ScanLine /> Movimientos</Link>
      <Link aria-current={location.pathname === '/products' || location.pathname === '/warehouses' ? 'page' : undefined} to="/products"><Package /> Más</Link>
      <button onClick={() => setDark(!dark)}>{dark ? <Sun /> : <Moon />} Tema</button>
      <button onClick={() => auth && signOut(auth)}><LogOut /> Salir</button>
    </nav>
  </div>
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(Boolean(auth))
  const [online, setOnline] = useState(navigator.onLine)
  const [update, setUpdate] = useState<(() => void) | null>(null)
  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, next => { setUser(next); setLoading(false) })
  }, [])
  useEffect(() => {
    const refresh = registerSW({ onNeedRefresh: () => setUpdate(() => () => { void refresh(true) }) })
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on) }
  }, [])
  return <>
    {!online && <div className="notice" role="status"><WifiOff /> Sin conexión. Los datos pueden estar desactualizados.</div>}
    {update && <div className="notice" role="status">Hay una actualización disponible. <button onClick={update}>Actualizar</button></div>}
    {!configured ? <main className="center"><div className="card"><h1>Configuración necesaria</h1><p>Configura Firebase en el archivo .env antes de iniciar la aplicación. Consulta el README.</p></div></main>
      : loading ? <main className="center">Cargando…</main> : user ? <Session key={user.uid} user={user} /> : <Login />}
  </>
}
