import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const [projectId, email] = process.argv.slice(2)
if (!projectId || !email) {
  console.error('Uso: node scripts/bootstrap-admin.mjs PROJECT_ID CORREO')
  process.exit(1)
}

const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST)
initializeApp({ projectId, ...(emulator ? {} : { credential: applicationDefault() }) })
const db = getFirestore()
const auth = getAuth()
const user = await auth.getUserByEmail(email)
if (user.disabled) throw new Error('El usuario está desactivado en Firebase Authentication.')
const existing = await db.collection('users').where('role', '==', 'admin').limit(1).get()
if (!existing.empty) throw new Error('Ya existe un administrador. No se modificó ninguna cuenta.')

const warehouses = ['USA', 'MEX']
await db.runTransaction(async transaction => {
  const marker = db.doc('settings/bootstrap')
  if ((await transaction.get(marker)).exists) throw new Error('La inicialización ya fue realizada.')
  transaction.set(marker, { initializedAt: FieldValue.serverTimestamp(), uid: user.uid })
  transaction.set(db.doc(`users/${user.uid}`), { active: true, role: 'admin', warehouses, canViewCosts: true })
  transaction.set(db.doc('warehouses/USA'), { name: 'Estados Unidos', active: true })
  transaction.set(db.doc('warehouses/MEX'), { name: 'México', active: true })
})
await auth.setCustomUserClaims(user.uid, { ...user.customClaims, role: 'admin', warehouses })
await auth.revokeRefreshTokens(user.uid)
console.log('Administrador y bodegas inicializados. Vuelve a iniciar sesión para actualizar las credenciales.')
