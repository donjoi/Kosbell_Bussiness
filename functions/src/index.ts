import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { z } from 'zod'

if (getApps().length === 0) initializeApp({ credential: applicationDefault() })
const db = getFirestore()

type Role = 'admin' | 'operator_us' | 'operator_mx'
interface Profile { active: boolean; role: Role; warehouses: string[]; canViewCosts: boolean }

const productSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  barcode: z.string().trim().max(80).optional(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  brand: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  subcategory: z.string().trim().max(120).optional(),
  variant: z.string().trim().max(120).optional(),
  unit: z.string().trim().min(1).max(30),
  supplierId: z.string().trim().max(100).optional(),
  purchaseCostCents: z.number().int().nonnegative(),
  purchaseCurrency: z.enum(['USD', 'MXN']),
  salePriceMXNCents: z.number().int().nonnegative(),
  salePriceUSDCents: z.number().int().nonnegative().optional(),
  stockMinimum: z.record(z.string(), z.number().int().nonnegative()).optional(),
  lotControlled: z.boolean(),
  expiryControlled: z.boolean(),
  active: z.boolean(),
  photoUrl: z.string().url().max(2048).optional(),
})

const stockSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(128),
  warehouseId: z.string().trim().min(1).max(50),
  reason: z.string().trim().min(1).max(80),
  reference: z.string().trim().max(120).optional(),
  observation: z.string().trim().max(2000).optional(),
  exchangeRateScale: z.number().int().positive().max(1000000).optional(),
  lines: z.array(z.object({
    productId: z.string().trim().min(1).max(100),
    quantity: z.number().int().positive().max(100000),
    unitCostCents: z.number().int().nonnegative(),
    currency: z.enum(['USD', 'MXN']),
  })).min(1).max(50),
})

async function authorize(context: CallableRequest<unknown>) {
  if (!context.auth) throw new HttpsError('unauthenticated', 'Debes iniciar sesión.')
  const uid = context.auth.uid
  const claims = context.auth.token
  const profile = (await db.doc(`users/${uid}`).get()).data() as Profile | undefined
  if (!profile?.active) throw new HttpsError('permission-denied', 'La cuenta está inactiva.')
  if (profile.role !== claims.role) throw new HttpsError('permission-denied', 'El perfil no coincide con la sesión.')
  const claimsWarehouses = Array.isArray(claims.warehouses) ? claims.warehouses as string[] : []
  const authorized = new Set(profile.warehouses)
  return { uid, profile, claims, claimsWarehouses, authorized }
}

function requireWarehouse(authorized: Set<string>, claimsWarehouses: string[], warehouseId: string) {
  if (!authorized.has(warehouseId) || !claimsWarehouses.includes(warehouseId)) {
    throw new HttpsError('permission-denied', 'No tienes acceso a esta bodega.')
  }
}

function adminOnly(profile: Profile) {
  if (profile.role !== 'admin') throw new HttpsError('permission-denied', 'Se requiere el rol administrador.')
}

export const createProduct = onCall(async (context) => {
  const parsed = productSchema.safeParse(context.data)
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message || 'Datos inválidos.')
  const authz = await authorize(context)
  adminOnly(authz.profile)
  const data = parsed.data
  const ref = db.collection('products').doc()
  await db.runTransaction(async tx => {
    const skuQuery = await tx.get(db.collection('products').where('sku', '==', data.sku).limit(1))
    if (!skuQuery.empty) throw new HttpsError('already-exists', 'Ya existe un producto con este SKU.')
    if (data.barcode) {
      const barcodeQuery = await tx.get(db.collection('productBarcodes').where('barcode', '==', data.barcode).limit(1))
      if (!barcodeQuery.empty) throw new HttpsError('already-exists', 'Ya existe un producto con este código de barras.')
    }
    tx.set(ref, {
      ...data,
      id: ref.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    if (data.barcode) tx.set(db.doc(`productBarcodes/${data.barcode}`), { barcode: data.barcode, productId: ref.id })
  })
  await db.collection('auditLogs').add({
    userId: authz.uid, action: 'CREATE_PRODUCT', entity: 'products', entityId: ref.id,
    warehouseId: null, reference: ref.id, before: null, after: data, createdAt: FieldValue.serverTimestamp(),
  })
  return { id: ref.id }
})

export const updateProduct = onCall(async (context) => {
  const parsed = productSchema.safeParse(context.data.data)
  const id = typeof context.data.id === 'string' ? context.data.id : ''
  if (!parsed.success || !id) throw new HttpsError('invalid-argument', 'Datos inválidos.')
  const authz = await authorize(context)
  adminOnly(authz.profile)
  const ref = db.doc(`products/${id}`)
  let before: unknown = null
  await db.runTransaction(async tx => {
    const existing = await tx.get(ref)
    if (!existing.exists) throw new HttpsError('not-found', 'Producto no encontrado.')
    before = existing.data()
    const skuQuery = await tx.get(db.collection('products').where('sku', '==', parsed.data.sku).limit(1))
    if (!skuQuery.empty && skuQuery.docs[0].id !== id) throw new HttpsError('already-exists', 'Ya existe un producto con este SKU.')
    tx.update(ref, { ...parsed.data, updatedAt: FieldValue.serverTimestamp() })
  })
  await db.collection('auditLogs').add({
    userId: authz.uid, action: 'UPDATE_PRODUCT', entity: 'products', entityId: id,
    warehouseId: null, reference: id, before, after: parsed.data, createdAt: FieldValue.serverTimestamp(),
  })
  return { id }
})

async function registerStock(context: CallableRequest<unknown>, entry: boolean) {
  const parsed = stockSchema.safeParse(context.data)
  if (!parsed.success) throw new HttpsError('invalid-argument', parsed.error.issues[0]?.message || 'Datos inválidos.')
  const authz = await authorize(context)
  requireWarehouse(authz.authorized, authz.claimsWarehouses, parsed.data.warehouseId)
  if (authz.profile.role === 'operator_mx' && entry && parsed.data.reason === 'PURCHASE') {
    throw new HttpsError('permission-denied', 'Este operador no puede registrar compras.')
  }

  const operationRef = db.doc(`operationRequests/${parsed.data.idempotencyKey}`)
  const result = await db.runTransaction(async tx => {
    const operation = await tx.get(operationRef)
    if (operation.exists) return { duplicate: true, id: operation.get('resultId') as string }
    for (const line of parsed.data.lines) {
      const product = await tx.get(db.doc(`products/${line.productId}`))
      if (!product.exists) throw new HttpsError('not-found', `Producto ${line.productId} no encontrado.`)
      if (product.get('active') !== true) throw new HttpsError('failed-precondition', 'No puedes mover un producto inactivo.')
    }

    const refs: string[] = []
    for (const line of parsed.data.lines) {
      const balanceRef = db.doc(`inventory/${line.productId}_${parsed.data.warehouseId}`)
      const balance = await tx.get(balanceRef)
      const available = balance.exists ? Number(balance.get('available') || 0) : 0
      const nextAvailable = entry ? available + line.quantity : available - line.quantity
      if (nextAvailable < 0) throw new HttpsError('failed-precondition', 'Existencias insuficientes.')

      const oldAverageCents = balance.exists ? Number(balance.get('averageCostMXNCents') || 0) : 0
      const oldAvailable = available
      const costCents = line.currency === 'MXN'
        ? line.unitCostCents
        : line.unitCostCents * ((parsed.data.exchangeRateScale || 10000) / 10000)
      const averageCostMXNCents = entry
        ? oldAvailable === 0 ? Math.round(costCents)
          : Math.round((oldAverageCents * oldAvailable + costCents * line.quantity) / nextAvailable)
        : oldAverageCents

      tx.set(balanceRef, {
        id: balanceRef.id,
        productId: line.productId,
        warehouseId: parsed.data.warehouseId,
        available: nextAvailable,
        reserved: balance.exists ? Number(balance.get('reserved') || 0) : 0,
        transit: balance.exists ? Number(balance.get('transit') || 0) : 0,
        averageCostMXNCents,
        averageCostUSDCents: balance.exists ? Number(balance.get('averageCostUSDCents') || 0) : 0,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true })

      const movementRef = db.collection('stockMovements').doc()
      refs.push(movementRef.id)
      tx.set(movementRef, {
        id: movementRef.id,
        warehouseId: parsed.data.warehouseId,
        productId: line.productId,
        type: entry ? 'ENTRY' : 'EXIT',
        reason: parsed.data.reason,
        quantity: line.quantity,
        unitCostCents: line.unitCostCents,
        currency: line.currency,
        exchangeRateScale: parsed.data.exchangeRateScale || null,
        reference: parsed.data.reference || null,
        observation: parsed.data.observation || null,
        userId: authz.uid,
        userEmail: typeof authz.claims.email === 'string' ? authz.claims.email : null,
        createdAt: FieldValue.serverTimestamp(),
      })
    }

    const resultId = refs.join(',')
    tx.set(operationRef, {
      idempotencyKey: parsed.data.idempotencyKey,
      userId: authz.uid,
      operation: entry ? 'REGISTER_STOCK_ENTRY' : 'REGISTER_STOCK_EXIT',
      resultId,
      completedAt: FieldValue.serverTimestamp(),
    })
    tx.set(db.collection('auditLogs').doc(), {
      userId: authz.uid,
      action: entry ? 'REGISTER_STOCK_ENTRY' : 'REGISTER_STOCK_EXIT',
      entity: 'stockMovements',
      entityId: resultId,
      warehouseId: parsed.data.warehouseId,
      reference: parsed.data.reference || resultId,
      before: null,
      after: parsed.data,
      createdAt: FieldValue.serverTimestamp(),
    })
    return { duplicate: false, id: resultId }
  })
  return result
}

export const registerStockEntry = onCall((context) => registerStock(context, true))
export const registerStockExit = onCall((context) => registerStock(context, false))
