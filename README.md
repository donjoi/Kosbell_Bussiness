# Kosbell Inventory

Base funcional de las **Fases 1 y 2**. Incluye PWA React/TypeScript, acceso por correo y contraseña de Firebase Authentication, recuperación de contraseña, sesión persistente, catálogo de productos y existencias por bodega, entradas y salidas auditables mediante Cloud Functions, navegación adaptable, tema claro/oscuro y caché de Firestore. No hay registro público.

Las reglas deniegan todas las escrituras del cliente y todo acceso a las colecciones que aún no se han implementado. El perfil activo y las bodegas asignadas en Firestore deben coincidir con los custom claims del token. Storage está completamente cerrado. La interfaz no otorga permisos: las reglas los verifican. No se incluyen credenciales privadas en la aplicación.

**Pendiente:** administración de empleados desde la aplicación, transferencias, ventas, lotes, escáner, conteos, reportes y las verificaciones finales de producción; tampoco hay pruebas de extremo a extremo ni validación en dispositivos reales. No usar para operaciones reales hasta completar el sistema y verificar las funciones críticas. La caché offline puede conservar información en un dispositivo compartido incluso después de cerrar sesión; no utilizarla para información sensible en dispositivos compartidos. Una desactivación no puede invalidar datos ya guardados sin conexión.

## Requisitos e instalación

- Node.js 24 y npm, Java 25 (requerida por la versión actual de Firebase CLI para los emuladores), Firebase CLI instalada por separado.
- Ejecutar `npm ci` y copiar `.env.example` a `.env.local`.
- Crear un proyecto Firebase y una aplicación web. Completar en `.env.local` los seis valores de configuración web que proporciona Firebase. Estos valores identifican el proyecto; no son una cuenta de servicio. Nunca incluir claves privadas.
- Habilitar Authentication > Email/Password, crear Firestore y configurar Storage y Hosting en Firebase. Deshabilitar proveedores y registro público que no se utilicen.
- Registrar la aplicación en App Check con reCAPTCHA Enterprise y poner la clave de sitio en `VITE_APPCHECK_SITE_KEY`. Antes de habilitar enforcement de Firestore/Storage, probar los clientes y consultar sus métricas de App Check. El enforcement se configura en Firebase Console; el cliente por sí solo no lo impone. reCAPTCHA Enterprise puede generar cargos.
- Revisar costes y configurar alertas de presupuesto en Google Cloud. Cloud Functions y algunas características requieren Blaze; no se habilitan ni despliegan automáticamente.

## Emuladores

Con Firebase CLI instalada:

```sh
cp .env.example .env.local
# Completar la configuración web y usar VITE_USE_EMULATORS=true
firebase emulators:start --project demo-kosbell
```

La aplicación conecta Authentication a `127.0.0.1:9099`, Firestore a `127.0.0.1:8080` y Functions a `127.0.0.1:5001`. Antes de iniciar los emuladores, compila el backend con `cd functions && npm run build`. El proyecto `demo-kosbell` evita acceder a recursos reales; para usar los emuladores, los valores no vacíos de configuración pueden ser identificadores de prueba y `VITE_FIREBASE_PROJECT_ID` debe ser `demo-kosbell`. En un teléfono físico, `127.0.0.1` apunta al teléfono, no al ordenador. La interfaz del emulador está en `http://127.0.0.1:4000`. App Check se omite explícitamente al usar emuladores.

## Primer administrador

Crear primero el usuario con correo y contraseña en Firebase Authentication, desde la consola del proyecto o la interfaz del emulador. No guardar la contraseña en Firestore ni en el repositorio. Para un proyecto real, autenticarse localmente con Application Default Credentials y permisos administrativos suficientes; verificar cuidadosamente el ID de proyecto. Ejecutar:

```sh
node scripts/bootstrap-admin.mjs ID_DEL_PROYECTO correo@ejemplo.com
```

Para emuladores, con ambos emuladores activos:

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
  node scripts/bootstrap-admin.mjs demo-kosbell correo@ejemplo.com
```

El comando crea un perfil activo, las bodegas USA/MEX, sus claims y un marcador de inicialización. No sobrescribe perfiles ni bodegas existentes. Si falla después de crear el perfil, puede repetirse con el mismo usuario para completar los claims. Cerrar y volver a iniciar sesión para obtener el nuevo token. Proteger las credenciales administrativas y no ejecutar el comando desde el navegador. La gestión segura de otros usuarios se implementará con Cloud Functions; hasta entonces no se ofrece alta o modificación desde la app. Para desactivar una cuenta se debe desactivar su perfil en Firestore y revocar sus sesiones en Authentication desde un entorno administrativo seguro.

## Desarrollo, pruebas y compilación

```sh
npm run dev
npm run lint
npm run test:rules  # requiere Firebase CLI y descarga del emulador de Firestore
npm run build       # incluye verificación estricta de TypeScript
npm run preview
```

Las pruebas de reglas usan el proyecto de demostración y datos creados únicamente en el emulador. La instalación PWA y cámara no se pueden certificar sin pruebas reales en iOS/Android; el escáner aún no está implementado. Se indican conexión y última respuesta confirmada del servidor para bodegas; un estado online del navegador no garantiza acceso a Firebase. No se almacenan ni completan movimientos offline en esta fase.

## Despliegue e instalación

Tras implementar las fases pendientes, revisar reglas, habilitar App Check, comprobar permisos, índices, presupuesto y ejecutar todas las pruebas. Con autorización expresa, compilar y desplegar mediante `firebase deploy --project ID_DEL_PROYECTO`. No se despliega ni activa facturación mediante los comandos de desarrollo.

- **iPhone/iPad:** abrir en Safari por HTTPS, tocar Compartir y «Agregar a inicio».
- **Android:** abrir por HTTPS en un navegador compatible y seleccionar «Instalar aplicación» o «Agregar a pantalla principal».

La aplicación avisa cuando hay una versión nueva y permite actualizarla manualmente. El funcionamiento offline requiere haber abierto la aplicación y sincronizado los datos antes de perder conexión.
