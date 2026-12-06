# Despliegue e Instalación — Kinetic Log

Guía práctica para probar **Kinetic Log** en tu celular, publicarla gratis como PWA 100 % offline o empaquetarla como APK nativo de Android con Capacitor.

---

## 1. Probar hoy mismo desde el celular en la misma Wi-Fi

1. Compila la versión de producción y levanta el servidor de vista previa en tu red local:
   ```powershell
   npm.cmd run build
   npm.cmd run preview -- --host
   ```
2. En la terminal verás una dirección similar a `Network: http://192.168.X.X:4173/`.
3. Ábrela en Chrome desde tu teléfono conectado a la misma red Wi-Fi.
   *(Nota: Wake Lock y la instalación permanente del Service Worker requieren un origen HTTPS, disponible al publicar en GitHub Pages o Vercel).*

---

## 2. Publicar gratis y permanente (GitHub Pages o Vercel) e instalar en Android

### Opción A — GitHub Pages (automático)
1. Sube el proyecto a GitHub en la rama `main`.
2. En el repositorio ve a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
3. Cada `push` a `main` ejecuta [deploy-pages.yml](.github/workflows/deploy-pages.yml): valida `typecheck`, `test` y compila automáticamente con `VITE_BASE_PATH="/<tu-repo>/"`.
4. Tu PWA quedará publicada en `https://<tu-usuario>.github.io/<tu-repo>/`.

### Opción B — Vercel (raíz `/`)
1. Importa el repositorio en [vercel.com](https://vercel.com) (Preset **Vite**, Build Command `npm run build`, Output Directory `dist`).
2. [vercel.json](vercel.json) ya configura el rewrite SPA hacia `/index.html` y cabeceras `no-cache` para `sw.js`.

### Instalar en Android y probar en Modo Avión
1. Abre la URL HTTPS publicada en **Google Chrome** en Android.
2. Pulsa el botón **"Instalar"** de la cabecera (o el menú `⋮` de Chrome → **"Añadir a pantalla de inicio"** / **"Instalar aplicación"**).
3. Abre **Kinetic Log** desde el icono de tu pantalla de inicio en modo standalone.
4. Activa el **Modo Avión**, cierra y vuelve a abrir la app: todas las vistas, temporizadores, Dexie y gráficas seguirán operando sin conexión.

---

## 3. Compilar APK nativo con Capacitor

`CapacitorPlatformAdapter` ya está conectado a `@capacitor/local-notifications` y `@capacitor/haptics` para avisos de descanso en segundo plano con pantalla bloqueada.

### Requisitos previos
- **Android Studio** (con Android SDK y platform-tools).
- **JDK 17+** configurado en `JAVA_HOME`.

### Pasos
1. Genera la carpeta nativa Android (solo la primera vez):
   ```powershell
   npx.cmd cap add android
   ```
2. Tras cualquier cambio en la app web, compila y sincroniza assets y plugins:
   ```powershell
   npm.cmd run cap:sync
   ```
3. Abre el proyecto nativo en Android Studio para depurar o generar el APK:
   ```powershell
   npx.cmd cap open android
   ```
4. En Android Studio selecciona **Build → Build Bundle(s) / APK(s) → Build APK(s)** o pulsa **Run** sobre tu dispositivo conectado por USB.
