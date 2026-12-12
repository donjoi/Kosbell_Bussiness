import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'

let env
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kosbell',
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  })
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore()
    await Promise.all([
      setDoc(doc(db, 'users/us'), { active: true, role: 'operator_us', warehouses: ['USA'], canViewCosts: false }),
      setDoc(doc(db, 'users/disabled'), { active: false, role: 'admin', warehouses: ['USA', 'MEX'], canViewCosts: true }),
      setDoc(doc(db, 'warehouses/USA'), { name: 'Estados Unidos', active: true }),
      setDoc(doc(db, 'warehouses/MEX'), { name: 'México', active: true }),
      setDoc(doc(db, 'products/product'), { cost: 100 }),
    ])
  })
})
after(async () => { if (env) await env.cleanup() })

test('rules require active matching claims and warehouse authorization', async () => {
  const anonymous = env.unauthenticatedContext().firestore()
  const us = env.authenticatedContext('us', { role: 'operator_us', warehouses: ['USA'] }).firestore()
  const staleClaims = env.authenticatedContext('us', { role: 'admin', warehouses: ['USA', 'MEX'] }).firestore()
  const disabled = env.authenticatedContext('disabled', { role: 'admin', warehouses: ['USA', 'MEX'] }).firestore()
  await assertFails(getDoc(doc(anonymous, 'warehouses/USA')))
  await assertSucceeds(getDoc(doc(us, 'users/us')))
  await assertFails(getDoc(doc(us, 'users/disabled')))
  await assertSucceeds(getDoc(doc(us, 'warehouses/USA')))
  await assertFails(getDoc(doc(us, 'warehouses/MEX')))
  await assertFails(getDoc(doc(staleClaims, 'warehouses/USA')))
  await assertFails(getDoc(doc(disabled, 'warehouses/USA')))
  await assertFails(getDoc(doc(us, 'products/product')))
  await assertFails(setDoc(doc(us, 'warehouses/USA'), { name: 'Alterada' }))
  await assertFails(setDoc(doc(us, 'inventory/product_USA'), { quantity: 100 }))
  await assertFails(setDoc(doc(us, 'users/us'), { active: true, role: 'admin' }))
})
