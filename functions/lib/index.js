"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerStockExit = exports.registerStockEntry = exports.updateProduct = exports.createProduct = void 0;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const zod_1 = require("zod");
if ((0, app_1.getApps)().length === 0)
    (0, app_1.initializeApp)({ credential: (0, app_1.applicationDefault)() });
const db = (0, firestore_1.getFirestore)();
const productSchema = zod_1.z.object({
    sku: zod_1.z.string().trim().min(1).max(80),
    barcode: zod_1.z.string().trim().max(80).optional(),
    name: zod_1.z.string().trim().min(1).max(200),
    description: zod_1.z.string().trim().max(2000).optional(),
    brand: zod_1.z.string().trim().max(120).optional(),
    category: zod_1.z.string().trim().max(120).optional(),
    subcategory: zod_1.z.string().trim().max(120).optional(),
    variant: zod_1.z.string().trim().max(120).optional(),
    unit: zod_1.z.string().trim().min(1).max(30),
    supplierId: zod_1.z.string().trim().max(100).optional(),
    purchaseCostCents: zod_1.z.number().int().nonnegative(),
    purchaseCurrency: zod_1.z.enum(['USD', 'MXN']),
    salePriceMXNCents: zod_1.z.number().int().nonnegative(),
    salePriceUSDCents: zod_1.z.number().int().nonnegative().optional(),
    stockMinimum: zod_1.z.record(zod_1.z.string(), zod_1.z.number().int().nonnegative()).optional(),
    lotControlled: zod_1.z.boolean(),
    expiryControlled: zod_1.z.boolean(),
    active: zod_1.z.boolean(),
    photoUrl: zod_1.z.string().url().max(2048).optional(),
});
const stockSchema = zod_1.z.object({
    idempotencyKey: zod_1.z.string().trim().min(8).max(128),
    warehouseId: zod_1.z.string().trim().min(1).max(50),
    reason: zod_1.z.string().trim().min(1).max(80),
    reference: zod_1.z.string().trim().max(120).optional(),
    observation: zod_1.z.string().trim().max(2000).optional(),
    exchangeRateScale: zod_1.z.number().int().positive().max(1000000).optional(),
    lines: zod_1.z.array(zod_1.z.object({
        productId: zod_1.z.string().trim().min(1).max(100),
        quantity: zod_1.z.number().int().positive().max(100000),
        unitCostCents: zod_1.z.number().int().nonnegative(),
        currency: zod_1.z.enum(['USD', 'MXN']),
    })).min(1).max(50),
});
async function authorize(context) {
    if (!context.auth)
        throw new https_1.HttpsError('unauthenticated', 'Debes iniciar sesión.');
    const uid = context.auth.uid;
    const claims = context.auth.token;
    const profile = (await db.doc(`users/${uid}`).get()).data();
    if (!profile?.active)
        throw new https_1.HttpsError('permission-denied', 'La cuenta está inactiva.');
    if (profile.role !== claims.role)
        throw new https_1.HttpsError('permission-denied', 'El perfil no coincide con la sesión.');
    const claimsWarehouses = Array.isArray(claims.warehouses) ? claims.warehouses : [];
    const authorized = new Set(profile.warehouses);
    return { uid, profile, claims, claimsWarehouses, authorized };
}
function requireWarehouse(authorized, claimsWarehouses, warehouseId) {
    if (!authorized.has(warehouseId) || !claimsWarehouses.includes(warehouseId)) {
        throw new https_1.HttpsError('permission-denied', 'No tienes acceso a esta bodega.');
    }
}
function adminOnly(profile) {
    if (profile.role !== 'admin')
        throw new https_1.HttpsError('permission-denied', 'Se requiere el rol administrador.');
}
exports.createProduct = (0, https_1.onCall)(async (context) => {
    const parsed = productSchema.safeParse(context.data);
    if (!parsed.success)
        throw new https_1.HttpsError('invalid-argument', parsed.error.issues[0]?.message || 'Datos inválidos.');
    const authz = await authorize(context);
    adminOnly(authz.profile);
    const data = parsed.data;
    const ref = db.collection('products').doc();
    await db.runTransaction(async (tx) => {
        const skuQuery = await tx.get(db.collection('products').where('sku', '==', data.sku).limit(1));
        if (!skuQuery.empty)
            throw new https_1.HttpsError('already-exists', 'Ya existe un producto con este SKU.');
        if (data.barcode) {
            const barcodeQuery = await tx.get(db.collection('productBarcodes').where('barcode', '==', data.barcode).limit(1));
            if (!barcodeQuery.empty)
                throw new https_1.HttpsError('already-exists', 'Ya existe un producto con este código de barras.');
        }
        tx.set(ref, {
            ...data,
            id: ref.id,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        if (data.barcode)
            tx.set(db.doc(`productBarcodes/${data.barcode}`), { barcode: data.barcode, productId: ref.id });
    });
    await db.collection('auditLogs').add({
        userId: authz.uid, action: 'CREATE_PRODUCT', entity: 'products', entityId: ref.id,
        warehouseId: null, reference: ref.id, before: null, after: data, createdAt: firestore_1.FieldValue.serverTimestamp(),
    });
    return { id: ref.id };
});
exports.updateProduct = (0, https_1.onCall)(async (context) => {
    const parsed = productSchema.safeParse(context.data.data);
    const id = typeof context.data.id === 'string' ? context.data.id : '';
    if (!parsed.success || !id)
        throw new https_1.HttpsError('invalid-argument', 'Datos inválidos.');
    const authz = await authorize(context);
    adminOnly(authz.profile);
    const ref = db.doc(`products/${id}`);
    let before = null;
    await db.runTransaction(async (tx) => {
        const existing = await tx.get(ref);
        if (!existing.exists)
            throw new https_1.HttpsError('not-found', 'Producto no encontrado.');
        before = existing.data();
        const skuQuery = await tx.get(db.collection('products').where('sku', '==', parsed.data.sku).limit(1));
        if (!skuQuery.empty && skuQuery.docs[0].id !== id)
            throw new https_1.HttpsError('already-exists', 'Ya existe un producto con este SKU.');
        tx.update(ref, { ...parsed.data, updatedAt: firestore_1.FieldValue.serverTimestamp() });
    });
    await db.collection('auditLogs').add({
        userId: authz.uid, action: 'UPDATE_PRODUCT', entity: 'products', entityId: id,
        warehouseId: null, reference: id, before, after: parsed.data, createdAt: firestore_1.FieldValue.serverTimestamp(),
    });
    return { id };
});
async function registerStock(context, entry) {
    const parsed = stockSchema.safeParse(context.data);
    if (!parsed.success)
        throw new https_1.HttpsError('invalid-argument', parsed.error.issues[0]?.message || 'Datos inválidos.');
    const authz = await authorize(context);
    requireWarehouse(authz.authorized, authz.claimsWarehouses, parsed.data.warehouseId);
    if (authz.profile.role === 'operator_mx' && entry && parsed.data.reason === 'PURCHASE') {
        throw new https_1.HttpsError('permission-denied', 'Este operador no puede registrar compras.');
    }
    const operationRef = db.doc(`operationRequests/${parsed.data.idempotencyKey}`);
    const result = await db.runTransaction(async (tx) => {
        const operation = await tx.get(operationRef);
        if (operation.exists)
            return { duplicate: true, id: operation.get('resultId') };
        for (const line of parsed.data.lines) {
            const product = await tx.get(db.doc(`products/${line.productId}`));
            if (!product.exists)
                throw new https_1.HttpsError('not-found', `Producto ${line.productId} no encontrado.`);
            if (product.get('active') !== true)
                throw new https_1.HttpsError('failed-precondition', 'No puedes mover un producto inactivo.');
        }
        const refs = [];
        for (const line of parsed.data.lines) {
            const balanceRef = db.doc(`inventory/${line.productId}_${parsed.data.warehouseId}`);
            const balance = await tx.get(balanceRef);
            const available = balance.exists ? Number(balance.get('available') || 0) : 0;
            const nextAvailable = entry ? available + line.quantity : available - line.quantity;
            if (nextAvailable < 0)
                throw new https_1.HttpsError('failed-precondition', 'Existencias insuficientes.');
            const oldAverageCents = balance.exists ? Number(balance.get('averageCostMXNCents') || 0) : 0;
            const oldAvailable = available;
            const costCents = line.currency === 'MXN'
                ? line.unitCostCents
                : line.unitCostCents * ((parsed.data.exchangeRateScale || 10000) / 10000);
            const averageCostMXNCents = entry
                ? oldAvailable === 0 ? Math.round(costCents)
                    : Math.round((oldAverageCents * oldAvailable + costCents * line.quantity) / nextAvailable)
                : oldAverageCents;
            tx.set(balanceRef, {
                id: balanceRef.id,
                productId: line.productId,
                warehouseId: parsed.data.warehouseId,
                available: nextAvailable,
                reserved: balance.exists ? Number(balance.get('reserved') || 0) : 0,
                transit: balance.exists ? Number(balance.get('transit') || 0) : 0,
                averageCostMXNCents,
                averageCostUSDCents: balance.exists ? Number(balance.get('averageCostUSDCents') || 0) : 0,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
            const movementRef = db.collection('stockMovements').doc();
            refs.push(movementRef.id);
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
                createdAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        const resultId = refs.join(',');
        tx.set(operationRef, {
            idempotencyKey: parsed.data.idempotencyKey,
            userId: authz.uid,
            operation: entry ? 'REGISTER_STOCK_ENTRY' : 'REGISTER_STOCK_EXIT',
            resultId,
            completedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        tx.set(db.collection('auditLogs').doc(), {
            userId: authz.uid,
            action: entry ? 'REGISTER_STOCK_ENTRY' : 'REGISTER_STOCK_EXIT',
            entity: 'stockMovements',
            entityId: resultId,
            warehouseId: parsed.data.warehouseId,
            reference: parsed.data.reference || resultId,
            before: null,
            after: parsed.data,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
        });
        return { duplicate: false, id: resultId };
    });
    return result;
}
exports.registerStockEntry = (0, https_1.onCall)((context) => registerStock(context, true));
exports.registerStockExit = (0, https_1.onCall)((context) => registerStock(context, false));
