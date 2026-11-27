# Phantom Tools

Suite de automatización de teclado y ratón para Windows 10/11, hecha con **Tauri 2 + Rust** (backend nativo) y **React + TypeScript + Tailwind CSS 4 + Motion** (interfaz).

Todo funciona en local: sin cuentas, sin conexión a Internet, sin inyección de procesos ni controladores. Solo usa APIs públicas de Win32 (`SendInput`, hooks `WH_KEYBOARD_LL` / `WH_MOUSE_LL` y `GetPixel`).

## Requisitos (una sola vez)

1. **Rust** (toolchain MSVC): <https://rustup.rs> → `rustup default stable-msvc`
2. **Visual Studio Build Tools 2022** con la carga de trabajo *Desarrollo para el escritorio con C++*
3. **Node.js 20 o superior**: <https://nodejs.org>
4. **WebView2**: ya viene instalado en Windows 10/11 actualizados

## Compilar el instalador

```powershell
cd phantom-tools
npm install
npm run tauri build
```

El instalador queda en:

```
src-tauri\target\release\bundle\nsis\Phantom Tools_1.0.0_x64-setup.exe
```

Para desarrollo con recarga en caliente: `npm run tauri dev`.

## Funciones

| Módulo | Qué hace |
|---|---|
| Auto Clicker | CPS de 0,1 a 2500 o intervalo h/m/s/ms, variación aleatoria, duración de pulsación, botón izquierdo/derecho/central, clic simple/doble, cursor o varias posiciones fijas, detención por clics o tiempo, atajo en modo alternar o mantener |
| Multi Clicker | Secuencias de clics en coordenadas (captura con un clic en pantalla), reordenables con arrastrar, espera por punto, bucles y restauración del cursor |
| Key Presser | Tecla o botón del ratón con modificadores, intervalo, duración y variación |
| Auto Typer | Plantillas con variables `{date}` `{time}` `{datetime}` `{clipboard}` `{n}`, ritmo de escritura, retraso inicial, repeticiones y atajo propio |
| Macro Studio | Grabación de teclado y ratón (F9 por defecto), línea de tiempo, reordenación con arrastrar, inspector por paso, bucles, velocidad 0,25×–4× y herramientas para las esperas |
| Biblioteca | Buscador, categorías, favoritas, duplicar, importar y exportar |
| Key Remapper | Reasignación de teclas y botones del ratón por perfil, o desactivación de teclas |
| Programador | Ejecuciones únicas, diarias (por días de la semana) o cada X minutos, con límite de duración |
| Detección de píxel | Vigila un píxel y ejecuta una macro, una plantilla, un clic, una tecla o una notificación cuando cambia al color indicado |
| Perfiles | Perfiles independientes, cambio automático según la aplicación en primer plano, importar/exportar y copia de seguridad completa |
| CPS Tester | Prueba de 1 a 60 s con media, máximo, regularidad, gráfico y récords |
| Actividad | Historial de ejecuciones con filtros y estadísticas |
| Panel rápido | Ventana flotante opcional para activar herramientas y la parada de emergencia |
| Parada de emergencia | `Ctrl + Alt + End` por defecto: detiene todo y suelta cualquier tecla o botón pulsado |

Los atajos globales funcionan con la ventana minimizada o en la bandeja. Al asignar un atajo que ya está en uso, la app pregunta si quieres reasignarlo.

## Estructura

```
src/                     Interfaz (React)
  lib/                   IPC tipado, estado, i18n (es/en), tema, formatos
  components/ui/         Sistema de componentes (botones, sliders, selects, modales…)
  components/layout/     Barra de título y barra lateral
  pages/                 Una página por herramienta + panel rápido
src-tauri/src/           Backend (Rust)
  platform/              Win32: hooks, SendInput, píxeles, procesos, portapapeles
  modules/               Auto clicker, macros, typer, programador, píxel, perfiles…
  engine.rs              Motor de tareas: hilos, cancelación, historial, eventos
  hotkeys.rs             Registro de atajos y conflictos
  commands.rs            Comandos expuestos a la interfaz
```

Los datos se guardan en `%APPDATA%\app.phantom.tools\` (`data.json` y `history.json`).

## Notas

- **Ventanas de administrador:** Windows bloquea la entrada simulada hacia programas que se ejecutan como administrador si Phantom no lo está. En ese caso, ejecuta Phantom como administrador.
- **SmartScreen / antivirus:** el instalador no está firmado digitalmente, así que Windows puede mostrar un aviso la primera vez. Algunos antivirus marcan cualquier software que use hooks de teclado. Es normal en este tipo de herramientas.
- **Juegos en línea:** muchos prohíben la automatización. Revisa sus normas antes de usarla.
