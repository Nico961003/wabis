# Wabis Móvil (Android)

App Android autónoma (frontend y backend juntos) con Capacitor, React, TypeScript y SQLite local. No usa servidor, sesión ni login: todo vive en el teléfono.

## Qué incluye

- Catálogo, detalle, panel de administración, formularios de producto, variantes, tallas e inventario con la misma lógica de negocio que la versión web.
- Dashboard con conteo de productos activos, agotados e inactivos.
- Imágenes guardadas en el almacenamiento privado de la app como WebP optimizado (principal ~1200 px y miniatura ~480 px). Se ven sin conexión.
- Videos de TikTok/Instagram: en el catálogo solo se muestra una vista previa sin reproducir. En el detalle el video se carga al tocar y solo con conexión; sin conexión se muestra un aviso.
- Papelera de 7 días con limpieza al abrir la app y al volver a primer plano.
- Respaldo: exportar e importar el catálogo y sus imágenes en un `.zip` (Panel Admin → "Papelera, historial y respaldo").

## Diferencias con la web

- Sin login, cookies ni CSRF.
- Sin captura automática de fotogramas del video (usaba Playwright). Las imágenes se suben manualmente desde la galería.
- Gestión avanzada (papelera, historial y respaldo) siempre activa.
- Los datos viven solo en el teléfono: usa el respaldo con regularidad.

## Estructura

- `src/data`: conexión SQLite, esquema, seed y almacenamiento de archivos.
- `src/services`: lógica de negocio (productos, inventario, imágenes, limpieza, respaldo).
- `src/api.ts`: mismas funciones que `frontend/src/api.ts`, sin red.
- `src/App.tsx`: interfaz (misma de la web, sin sesión).

## Comandos (desde la raíz del repositorio)

```bash
npm install
npm run mobile:typecheck
npm run mobile:test
npm run mobile:build
```

Desde `Mobile/`:

```bash
npm run sync            # build web + cap sync android
npm run android:open    # abre el proyecto en Android Studio
npm run android:debug   # genera el APK de depuración
```

El APK de depuración queda en `Mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

## Requisitos para compilar el APK

- JDK 21 y Android SDK (se instalan con Android Studio).
- Variable `ANDROID_HOME` apuntando al SDK.

Para un APK/AAB firmado usa Android Studio: Build → Generate Signed Bundle / APK.
