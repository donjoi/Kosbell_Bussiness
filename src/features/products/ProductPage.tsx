import { zodResolver } from '@hookform/resolvers/zod'
import { collection, getDocs, orderBy, query } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { PackagePlus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { db, functions } from '../../lib/firebase'
import type { Product, UserProfile } from '../../types'

const schema = z.object({
  sku: z.string().trim().min(1, 'El SKU es obligatorio').max(80),
  barcode: z.string().trim().max(80),
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(200),
  description: z.string().trim().max(2000),
  brand: z.string().trim().max(120),
  category: z.string().trim().max(120),
  subcategory: z.string().trim().max(120),
  variant: z.string().trim().max(120),
  unit: z.string().trim().min(1).max(30),
  purchaseCostCents: z.number().int().nonnegative(),
  purchaseCurrency: z.enum(['USD', 'MXN']),
  salePriceMXNCents: z.number().int().nonnegative(),
  salePriceUSDCents: z.number().int().nonnegative(),
  lotControlled: z.boolean(),
  expiryControlled: z.boolean(),
  active: z.boolean(),
})
type Values = z.infer<typeof schema>

export function ProductPage({ profile }: { profile: UserProfile }) {
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { sku: '', barcode: '', name: '', description: '', brand: '', category: '', subcategory: '', variant: '', unit: 'pieza', purchaseCostCents: 0, purchaseCurrency: 'MXN', salePriceMXNCents: 0, salePriceUSDCents: 0, lotControlled: false, expiryControlled: false, active: true },
  })

  useEffect(() => {
    if (!db) return
    void getDocs(query(collection(db, 'products'), orderBy('name')))
      .then(snapshot => setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product))))
      .catch(() => setMessage('No se pudo cargar el catálogo.'))
  }, [])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return products
    return products.filter(product => `${product.name} ${product.sku} ${product.barcode || ''}`.toLowerCase().includes(term))
  }, [products, search])

  async function submit(values: Values) {
    if (!functions) return
    setBusy(true)
    setMessage('')
    try {
      const callable = httpsCallable(functions, 'createProduct')
      await callable({ ...values, barcode: values.barcode || undefined, stockMinimum: {} })
      setOpen(false)
      form.reset()
      const snapshot = await getDocs(query(collection(db!, 'products'), orderBy('name')))
      setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product)))
      setMessage('Producto creado correctamente.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo crear el producto.')
    } finally { setBusy(false) }
  }

  if (profile.role !== 'admin') return <section className="card"><h2>Catálogo</h2><p>La administración del catálogo está reservada al administrador.</p></section>

  return <section>
    <div className="section-heading"><div><h2>Catálogo de productos</h2><p>{filtered.length} de {products.length} productos</p></div>
      <button className="primary-button" onClick={() => setOpen(true)}><PackagePlus /> Nuevo producto</button>
    </div>
    {message && <p className="status-message" role="status">{message}</p>}
    <label className="search"><Search /><input aria-label="Buscar productos" placeholder="Buscar por nombre, SKU o código" value={search} onChange={event => setSearch(event.target.value)} /></label>
    <div className="table-card">
      <table><thead><tr><th>Producto</th><th>SKU</th><th>Unidad</th><th>Estado</th></tr></thead>
        <tbody>{filtered.map(product => <tr key={product.id}><td><strong>{product.name}</strong>{product.variant && <small>{product.variant}</small>}</td><td>{product.sku}</td><td>{product.unit}</td><td><span className={product.active ? 'badge success' : 'badge'}>{product.active ? 'Activo' : 'Inactivo'}</span></td></tr>)}</tbody>
      </table>
      {filtered.length === 0 && <div className="empty-state">No hay productos que coincidan.</div>}
    </div>
    {open && <div className="modal-backdrop" role="presentation"><section className="modal card" role="dialog" aria-modal="true" aria-labelledby="product-title">
      <div className="section-heading"><h2 id="product-title">Nuevo producto</h2><button className="text-button" type="button" onClick={() => setOpen(false)}>Cerrar</button></div>
      <form onSubmit={form.handleSubmit(submit)}>
        <div className="form-grid">
          <label>SKU *<input {...form.register('sku')} /></label>
          <label>Código de barras<input {...form.register('barcode')} /></label>
          <label className="span-2">Nombre *<input {...form.register('name')} /></label>
          <label>Marca<input {...form.register('brand')} /></label>
          <label>Categoría<input {...form.register('category')} /></label>
          <label>Subcategoría<input {...form.register('subcategory')} /></label>
          <label>Variante<input {...form.register('variant')} /></label>
          <label>Unidad *<input {...form.register('unit')} /></label>
          <label>Costo compra (centavos)<input type="number" min="0" {...form.register('purchaseCostCents', { valueAsNumber: true })} /></label>
          <label>Moneda<select {...form.register('purchaseCurrency')}><option value="MXN">MXN</option><option value="USD">USD</option></select></label>
          <label>Precio MXN (centavos)<input type="number" min="0" {...form.register('salePriceMXNCents', { valueAsNumber: true })} /></label>
          <label>Precio USD (centavos)<input type="number" min="0" {...form.register('salePriceUSDCents', { valueAsNumber: true })} /></label>
        </div>
        <div className="checks"><label><input type="checkbox" {...form.register('lotControlled')} /> Control por lote</label><label><input type="checkbox" {...form.register('expiryControlled')} /> Control de caducidad</label><label><input type="checkbox" {...form.register('active')} /> Activo</label></div>
        {Object.values(form.formState.errors).map((error, index) => error?.message && <p key={index} className="error" role="alert">{String(error.message)}</p>)}
        <button className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar producto'}</button>
      </form>
    </section></div>}
  </section>
}
