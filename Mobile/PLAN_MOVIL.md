# Wabis Móvil (Android, todo en uno, offline-first)

App Android con Capacitor que reutiliza el frontend React y la lógica de negocio del backend Express, con SQLite y fotos optimizadas en el dispositivo, sin sesión de usuario y con respaldo exportable.

## Resumen

App Android de uso personal. Mantiene el diseño (CSS/React) y los flujos de la versión web (catálogo, detalle, dashboard, formularios, papelera de 7 días, historial). Backend y frontend viven juntos en el dispositivo: Express se reemplaza por una capa de servicios TypeScript que llama directamente a SQLite local.

## Decisiones

- Stack: Node + TypeScript + React + Capacitor (Android) + SQLite (`@capacitor-community/sqlite`).
- Sin login, sesiones, cookies ni CSRF. La tabla `users` y `user_id` de `audit_log` se eliminan.
- Imágenes: se redimensionan y convierten a WebP en el dispositivo (canvas). Original ~1200 px y calidad ~80. Miniatura ~480 px y calidad ~75, como en `images.ts`. Se guardan en el directorio privado de la app con `@capacitor/filesystem`; en SQLite solo se guardan las rutas.
- Videos: solo el enlace (TikTok o Instagram). No se descargan. En el catálogo se ven con una vista previa sin reproducir, y solo se reproducen al abrir el detalle.
- Offline: las imágenes siempre se leen del almacenamiento local. El video embebido solo se carga con conexión (`@capacitor/network`); sin conexión se muestra la imagen principal o una tarjeta con el enlace.
- El proyecto móvil está dentro de `Mobile/`. Reutiliza `shared/` (tipos) y copia o importa la lógica pura del backend.

## Pasos

1. **Estructura y herramientas.** Crear `Mobile/` como workspace (`Mobile/package.json`, `tsconfig`, `vite.config.ts`, `capacitor.config.ts`). Añadir el workspace al `package.json` raíz. Instalar `@capacitor/core`, `cli`, `android`, `filesystem`, `network`, `share`, `app`, `@capacitor-community/sqlite` y `jszip` (versiones estables con más de 7 días de antigüedad). Ejecutar `npx cap add android`.
2. **Capa de datos SQLite.** Portar `backend/src/db/database.ts` (migraciones) a `Mobile/src/data/database.ts`. Se usa API asíncrona. Se quita `users`. Se mantienen constraints, índices, `foreign_keys` y el precio en centavos con mínimo 10000. Se escribe un seed idempotente con los 5 productos de prueba (`seed.ts`).
3. **Servicios (backend embebido).** Portar a asíncrono: `products.ts`, `inventory.ts`, `availability.ts`, `audit.ts`, `cleanup.ts` y `videoUrl.ts`. Se conserva la lógica de negocio: stock 0 → agotado, sin stock negativo, color/talla/variante, categorías no eliminables si están en uso, y las transacciones. Los tests existentes (`availability.test.ts`, `videoUrl.test.ts`) se portan para validar la equivalencia.
4. **Equivalente a las rutas.** Crear `Mobile/src/services/api.ts` con las mismas funciones y firmas que `frontend/src/api.ts` (getProducts, getProduct, getAdminProducts, createProduct, updateProduct, setProductStatus, updateInventory, createCategory/deleteCategory, createSize, createVariant, imágenes, restore, history, deleted). Se eliminan los parámetros `csrfToken`, `login`, `getSession`. Replicar las validaciones de `routes/admin.ts` con los mismos mensajes de error. Así los componentes casi no cambian.
5. **Imágenes en el dispositivo.** Servicio `images.ts` móvil con selector de galería o cámara. Valida PNG/JPG, máximo 5 MB de origen y máximo 5 imágenes por producto. Comprime a WebP (principal y miniatura), guarda en `Filesystem` (directorio de datos), gestiona imagen principal y orden, y borra los archivos al eliminar. Las imágenes se muestran con `Capacitor.convertFileSrc`.
6. **Frontend.** Copiar `frontend/src` (App, styles.css, assets, utils) a `Mobile/src`. Cambios mínimos:
   - Quitar `AdminLogin`, `AdminGate`, `AuthContext` y `useAdminCsrf`. Las rutas `/admin/*` quedan abiertas dentro de la app.
   - Usar `HashRouter` (necesario en Capacitor).
   - Ajustes de safe-area y navegación inferior o menú móvil, respetando la paleta, el modo claro/oscuro y las tarjetas.
   - Mantener formularios, dashboard (activos/agotados/inactivos), filtros, paginación, papelera y historial.
7. **Vista previa de video sin reproducir.** Reemplazar el iframe con autoplay de `ProductMedia` por una vista previa estática (la primera imagen del producto o un póster con ícono de play). En el detalle, con red, se carga el embed bajo toque. Sin red, se muestra la imagen y el enlace (que se abre con el navegador).
8. **Capturas de video.** `videoCapture.ts` de la web usa Playwright y no funciona en móvil. En móvil se descarga el MP4 de la página del video (TikTok) o de su embed (Instagram) con `CapacitorHttp`, se reproduce en un `<video>` oculto y se capturan 5 fotogramas repartidos a lo largo del video. Si no se puede obtener el video, se usa la portada. Se ejecuta al crear el producto y con el botón "Capturar imágenes del video".
9. **Limpieza diaria.** Al abrir la app y al volver a primer plano (`App.appStateChange`), ejecutar la limpieza idempotente: borra productos con `delete_after` vencido junto con sus archivos de imagen. Los errores se registran sin detener la app.
10. **Respaldo (exportar/importar).** Pantalla "Respaldo" en el panel. Exportar: genera un `.zip` (con `jszip`) con `catalogo.json` (todas las tablas) y la carpeta de imágenes, y lo comparte con `Share`. Importar: selector de archivo, validación del esquema y versión, y restauración en transacción (con confirmación antes de reemplazar). Las imágenes WebP ya están comprimidas, por lo que el zip no ahorra espacio extra, pero deja un solo archivo.
11. **Android.** Configurar `appId`, nombre, ícono y splash con el avatar KaryOly. Permisos: solo los necesarios (sin acceso general al almacenamiento). `allowBackup=false` para no duplicar datos pesados. Generar APK de depuración y, después, AAB o APK firmado.
12. **Pruebas.** Vitest para servicios (disponibilidad, inventario, precios, límites de imagen, enlaces de video, limpieza y round-trip del respaldo). Pruebas de componentes portadas de `App.test.tsx`. Prueba manual en emulador o dispositivo: crear, editar, agotar, eliminar y recuperar un producto, y ver el modo avión.
13. **Documentación y Git.** Documento de uso y compilación en `Mobile/`. Commit y push a https://github.com/Nico961003/wabis.

## Archivos

- Nuevos: `Mobile/**` (proyecto Capacitor, `src/data`, `src/services`, `src/ui`, `android/`).
- Origen reutilizado: `shared/src/index.ts`, `frontend/src/*`, `backend/src/services/*`, `backend/src/db/*`, `routes/admin.ts` (reglas de validación).
- Modificar: `package.json` raíz (workspace `Mobile`), `.gitignore` (android build, `node_modules`).

## Verificación

- [ ] `npm run typecheck`, `lint` y `test` en `Mobile`
- [ ] `npx cap sync android` y `./gradlew assembleDebug`
- [ ] Prueba en emulador: flujos completos, offline con imágenes, online con video, exportar e importar
- [ ] Revisar el tamaño de la carpeta de imágenes con 5 productos de prueba

## Riesgos

- `better-sqlite3` es síncrono y el plugin de SQLite es asíncrono, así que todos los servicios se vuelven `async` (el mayor volumen de trabajo).
- Los embeds de TikTok/Instagram pueden bloquearse en un WebView y depender de la red. Se mantiene el enlace directo como alternativa.
- Los datos viven solo en el teléfono, por lo que el respaldo es obligatorio como práctica.
- Los productos de prueba usan imágenes capturadas del video. En móvil se cargan manualmente o se incluyen en los assets del seed.
