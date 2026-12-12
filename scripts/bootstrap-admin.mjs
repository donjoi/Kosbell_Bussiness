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

const warehouses = ['USA', 'MEX']
await db.runTransaction(async transaction => {
  const marker = db.doc('settings/bootstrap')
  const profile = db.doc(`users/${user.uid}`)
  const markerSnapshot = await transaction.get(marker)
  const profileSnapshot = await transaction.get(profile)
  if (markerSnapshot.exists) {
    if (markerSnapshot.get('uid') !== user.uid || profileSnapshot.get('active') !== true ||
        profileSnapshot.get('role') !== 'admin') {
      throw new Error('La inicialización ya fue realizada.')
    }
    return
  }
  if (!existing.empty || profileSnapshot.exists) throw new Error('Ya existe un administrador o perfil. No se modificó ninguna cuenta.')
  const usa = db.doc('warehouses/USA')
  const mex = db.doc('warehouses/MEX')
  const [usaSnapshot, mexSnapshot] = await Promise.all([transaction.get(usa), transaction.get(mex)])
  if (usaSnapshot.exists || mexSnapshot.exists) throw new Error('Las bodegas ya existen. No se sobrescribirán.')
  transaction.set(marker, { initializedAt: FieldValue.serverTimestamp(), uid: user.uid })
  transaction.set(profile, { active: true, role: 'admin', warehouses, canViewCosts: true })
  transaction.set(usa, { name: 'Estados Unidos', active: true })
  transaction.set(mex, { name: 'México', active: true })
})
await auth.setCustomUserClaims(user.uid, { ...user.customClaims, role: 'admin', warehouses })
await auth.revokeRefreshTokens(user.uid)
console.log('Administrador y bodegas inicializados. Vuelve a iniciar sesión para actualizar las credenciales.')
