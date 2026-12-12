# web3d-to-glb

Chrome-расширение (Manifest V3) для инспекции 3D-моделей на веб-страницах и их конвертации в формат `.glb` с помощью Three.js.

## Возможности

- **Перехват сетевых и DOM-ресурсов** (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`, `.usdz`, `.dae`, `.ply`).
- **Deep** — расширенный перехват ответов через Chrome Debugger (`Network.getResponseBody`).
- **→GLB** — локальная пересборка моделей (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`) в бинарный `.glb` через `GLTFLoader` / `FBXLoader` / `OBJLoader` / `STLLoader` + `GLTFExporter` с поддержкой Draco и Meshopt.
- **SC** — экспорт Three.js-сцены со страницы в `.glb`.
- **GPU** — захват WebGL-геометрии и текстур в `.glb`.

## Установка

1. Склонируй или скачай репозиторий:
   ```bash
   git clone https://github.com/arteminco/web3d-to-glb.git
   ```
2. Открой `chrome://extensions` в Chrome / Edge / Brave.
3. Включи **Режим разработчика** (Developer mode).
4. Нажми **Загрузить распакованное расширение** (Load unpacked) и выбери папку проекта.

> Зависимости Three.js и декодеры Draco уже лежат в папке `lib/`. При необходимости их можно перекачать заново через `setup.bat` и `patch.bat`.

## Структура проекта

- `manifest.json` — манифест расширения (MV3).
- `background.js` — сервис-воркер, сетевой и debugger-перехват, скачивание.
- `content.js` / `inject.js` / `inject-webgl.js` / `inject-scene.js` — скрипты страницы.
- `popup.html` / `popup.js` — интерфейс всплывающего окна.
- `converter.html` / `converter.js` — страница пересборки моделей в `.glb`.
- `lib/` — локальные модули Three.js и декодеры Draco.
