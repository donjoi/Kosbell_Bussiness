import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db, functions } from '../../lib/firebase'
import type { StockMovement, UserProfile } from '../../types'

export function MovementsPage({ profile }: { profile: UserProfile }) {
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [warehouse, setWarehouse] = useState(profile.warehouses[0] || '')
  const [mode, setMode] = useState<'ENTRY' | 'EXIT'>('ENTRY')
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState('PURCHASE')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!db || !warehouse) return
    void getDocs(query(collection(db, 'stockMovements'), where('warehouseId', '==', warehouse), orderBy('createdAt', 'desc'), limit(30)))
      .then(snapshot => setMovements(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StockMovement))))
      .catch(() => setMessage('No se pudo cargar el historial.'))
  }, [warehouse])
  async function submit() {
    if (!functions || !warehouse || !productId) { setMessage('Selecciona bodega y producto.'); return }
    setBusy(true)
    setMessage('')
    try {
      const callableName = mode === 'ENTRY' ? 'registerStockEntry' : 'registerStockExit'
      await httpsCallable(functions, callableName)({
        idempotencyKey: crypto.randomUUID(),
        warehouseId: warehouse,
        reason,
        lines: [{ productId, quantity, unitCostCents: 0, currency: 'MXN' }],
      })
      setMessage('Movimiento confirmado por el servidor.')
      setProductId('')
      setQuantity(1)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo registrar el movimiento.')
    } finally { setBusy(false) }
  }
  return <section>
    <div className="section-heading"><div><h2>Movimientos</h2><p>Entradas y salidas auditables</p></div>
      <select className="warehouse-select" value={warehouse} onChange={event => setWarehouse(event.target.value)}>{profile.warehouses.map(id => <option key={id} value={id}>{id}</option>)}</select>
    </div>
    <div className="card movement-form"><div className="checks"><label><input type="radio" checked={mode === 'ENTRY'} onChange={() => { setMode('ENTRY'); setReason('PURCHASE') }} /> Entrada</label><label><input type="radio" checked={mode === 'EXIT'} onChange={() => { setMode('EXIT'); setReason('DAMAGE') }} /> Salida</label></div>
      <div className="form-grid">
        <label>ID del producto<input value={productId} onChange={event => setProductId(event.target.value)} placeholder="ID de Firestore" /></label>
        <label>Cantidad<input type="number" min="1" value={quantity} onChange={event => setQuantity(Number(event.target.value))} /></label>
        <label>Motivo<select value={reason} onChange={event => setReason(event.target.value)}>
          {mode === 'ENTRY' ? <><option value="PURCHASE">Compra</option><option value="INITIAL">Inventario inicial</option><option value="RETURN">Devolución</option><option value="ADJUSTMENT_POSITIVE">Ajuste positivo</option><option value="OTHER">Otro</option></>
            : <><option value="DAMAGE">Daño</option><option value="EXPIRY">Caducidad</option><option value="LOSS">Pérdida</option><option value="SAMPLE">Muestra</option><option value="ADJUSTMENT_NEGATIVE">Ajuste negativo</option><option value="OTHER">Otro</option></>}
        </select></label>
      </div>
      {message && <p className={message.includes('confirmado') ? 'status-message' : 'error'} role="status">{message}</p>}
      <button className="primary-button" onClick={submit} disabled={busy}>{mode === 'ENTRY' ? <ArrowDownToLine /> : <ArrowUpFromLine />}{busy ? 'Confirmando…' : 'Registrar movimiento'}</button>
    </div>
    <div className="table-card"><table><thead><tr><th>Tipo</th><th>Producto</th><th>Cantidad</th><th>Motivo</th></tr></thead><tbody>{movements.map(item => <tr key={item.id}><td>{item.type === 'ENTRY' ? 'Entrada' : 'Salida'}</td><td>{item.productId}</td><td>{item.quantity}</td><td>{item.reason}</td></tr>)}</tbody></table>
      {movements.length === 0 && <div className="empty-state">No hay movimientos registrados.</div>}
    </div>
  </section>
}
