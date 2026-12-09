# Fork de Faltoso420 — notas de trabajo

Este fork adapta PhoneBox a la tablet **Samsung SM-P350** (Android 6.0.1, 1,5 GB de RAM), cuyo
WebView tope es **Chromium 95** (el último que existe para Android 6 es el 106.0.5249.126; no hay
actualización por Google Play). El resto de cambios van encaminados a personalizar el panel, el
idioma y las sesiones de OpenCode.

## Cambios de compatibilidad Android 6 / WebView 95

- **Aviso de WebView**: el panel solo avisa cuando su shim de unidades de contenedor no puede
  ejecutarse (`ResizeObserver` ausente, anterior a Chromium 64). En WebView 95 no se muestra nada.
  El cierre se recuerda en `localStorage` (antes solo duraba la sesión).
- **`@container` emulado** en `cq-units.js`: cada condición (`max-height`, `max-width`,
  `aspect-ratio`…) pasa a ser una clase en el contenedor que alterna el `ResizeObserver` ya
  existente, y sus reglas se reemiten con el selector prefijado (`.pb-cq-N .w-clock .date`). Así el
  reloj, media, stat, quotas y pomodoro se pliegan igual que en un motor moderno.
- **`WebViewDoctor`** (lado agente) solo avisa por debajo de Chromium 80, cuando el panel no arranca.
  Antes pedía actualizar por debajo de 105, algo imposible en Android 6.
- `?cq=force` en la URL del panel fuerza la emulación en un motor moderno, para comparar ambas
  representaciones.

Pendiente de compatibilidad (impacto cosmético, sin uso en el panel actual): reglas `:has` del reloj
analógico y Klipper, y los fallbacks de `color-mix()` que ya existen en la mayoría de los sitios.

## Desarrollo

```powershell
.\dev.ps1          # compila y arranca este agente en http://127.0.0.1:8799
.\dev-stop.ps1     # detiene solo el agente de desarrollo
```

- `dev-config.json` es una copia de `%APPDATA%\PhoneBox\config.json` con `updates.auto=false`,
  `updates.repo=Faltoso420/phonebox` y LAN desactivada. Está en `.gitignore` (contiene tokens).
- El agente instalado sigue en `http://127.0.0.1:8765` con el teléfono emparejado: no se toca.
- Nunca volver a ejecutar `setup.ps1` de upstream: reemplazaría este build.

### Builds

```powershell
# Agente autocontenido, como los releases
dotnet publish agent/PhoneBox.Agent -c Release -f net10.0-windows10.0.19041.0 -r win-x64 `
  --self-contained true -p:PublishSingleFile=true -o out

# APK (firmada con la clave de debug)
$env:JAVA_HOME="C:\Program Files\Java\jdk-17"; $env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
Set-Location android; .\gradlew.bat assembleDebug
# -> android/app/build/outputs/apk/debug/app-debug.apk
```

### Instalar en la tablet

La APK de debug lleva otra firma que la oficial: hay que **desinstalar la app oficial una vez** y
volver a emparejar por Wi-Fi. Las actualizaciones siguientes se instalan encima sin desinstalar.

## Verificación

- `dotnet test agent/PhoneBox.Agent.Tests` (en Windows sin privilegios de symlink fallan 3 tests de
  `ClaudeHookWslTests`/`CursorHookTests`, ajenos a este fork).
- Emulación de `@container`: `?cq=force` y comparar `getComputedStyle` con el panel normal.
- `tools/ui-tests/webview.spec.js` cubre el aviso y su cierre persistente.

## Sincronizar con upstream

```powershell
git fetch upstream
git merge upstream/main
```

Conflictos esperados en `WebViewDoctor.cs`, `WebViewDoctorTests.cs`, `index.html`, `cq-units.js` y
`tools/ui-tests/webview.spec.js`.
