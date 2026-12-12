import { collection, getDocs, query, where } from 'firebase/firestore'
import { Boxes, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../../lib/firebase'
import type { InventoryBalance, UserProfile } from '../../types'

export function InventoryPage({ profile }: { profile: UserProfile }) {
  const [items, setItems] = useState<InventoryBalance[]>([])
  const [warehouse, setWarehouse] = useState(profile.warehouses[0] || 'ALL')
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!db || !profile.warehouses.length) return
    const warehouseIds = warehouse === 'ALL' ? profile.warehouses : [warehouse]
    void getDocs(query(collection(db, 'inventory'), where('warehouseId', 'in', warehouseIds)))
      .then(snapshot => setItems(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as InventoryBalance))))
      .catch(() => setMessage('No se pudo consultar el inventario.'))
  }, [profile.warehouses, warehouse])
  const available = items.reduce((sum, item) => sum + item.available, 0)
  const transit = items.reduce((sum, item) => sum + item.transit, 0)
  return <section>
    <div className="section-heading"><div><h2>Inventario</h2><p>Existencias confirmadas por bodega</p></div>
      <select className="warehouse-select" value={warehouse} onChange={event => setWarehouse(event.target.value)}>
        {profile.warehouses.length > 1 && <option value="ALL">Todas las bodegas</option>}
        {profile.warehouses.map(id => <option key={id} value={id}>{id}</option>)}
      </select>
    </div>
    {message && <p className="error" role="alert">{message}</p>}
    <div className="metric-grid"><article className="card metric"><Boxes /><div><p>Disponible</p><strong>{available}</strong></div></article><article className="card metric"><TriangleAlert /><div><p>En tránsito</p><strong>{transit}</strong></div></article></div>
    <div className="table-card"><table><thead><tr><th>Producto</th><th>Bodega</th><th>Disponible</th><th>Tránsito</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}><td>{item.productId}</td><td>{item.warehouseId}</td><td>{item.available}</td><td>{item.transit}</td></tr>)}</tbody></table>
      {items.length === 0 && <div className="empty-state">No hay existencias registradas.</div>}
    </div>
  </section>
}
