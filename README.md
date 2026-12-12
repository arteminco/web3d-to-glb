# web3d-to-glb

[English](#english) | [Русский](#русский)

---

## English

A Chrome extension (Manifest V3) for inspecting 3D models on web pages and converting them to `.glb` using Three.js.

### Features

- **Network & DOM resource detection** (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`, `.usdz`, `.dae`, `.ply`).
- **Deep** — extended response capture via Chrome Debugger (`Network.getResponseBody`).
- **→GLB** — local conversion of models (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`) to binary `.glb` using `GLTFLoader` / `FBXLoader` / `OBJLoader` / `STLLoader` + `GLTFExporter` with Draco and Meshopt support.
- **SC** — export a Three.js scene from the page to `.glb`.
- **GPU** — capture WebGL geometry and textures into `.glb`.

### Installation

1. Clone or download the repository:
   ```bash
   git clone https://github.com/arteminco/web3d-to-glb.git
   ```
2. Open `chrome://extensions` in Chrome / Edge / Brave.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the project folder.

> Three.js dependencies and Draco decoders are already included in `lib/`. If needed, they can be re-downloaded using `setup.bat` and `patch.bat`.

### Project Structure

- `manifest.json` — extension manifest (MV3).
- `background.js` — service worker, network & debugger listeners, downloads.
- `content.js` / `inject.js` / `inject-webgl.js` / `inject-scene.js` — page scripts.
- `popup.html` / `popup.js` — popup UI.
- `converter.html` / `converter.js` — `.glb` conversion page.
- `lib/` — local Three.js modules and Draco decoders.

> *Disclaimer: Intended for educational purposes, debugging, and inspecting WebGL/Three.js scenes.*

---

## Русский

Chrome-расширение (Manifest V3) для инспекции 3D-моделей на веб-страницах и их конвертации в формат `.glb` с помощью Three.js.

### Возможности

- **Перехват сетевых и DOM-ресурсов** (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`, `.usdz`, `.dae`, `.ply`).
- **Deep** — расширенный перехват ответов через Chrome Debugger (`Network.getResponseBody`).
- **→GLB** — локальная пересборка моделей (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`) в бинарный `.glb` через `GLTFLoader` / `FBXLoader` / `OBJLoader` / `STLLoader` + `GLTFExporter` с поддержкой Draco и Meshopt.
- **SC** — экспорт Three.js-сцены со страницы в `.glb`.
- **GPU** — захват WebGL-геометрии и текстур в `.glb`.

### Установка

1. Склонируй или скачай репозиторий:
   ```bash
   git clone https://github.com/arteminco/web3d-to-glb.git
   ```
2. Открой `chrome://extensions` в Chrome / Edge / Brave.
3. Включи **Режим разработчика** (Developer mode).
4. Нажми **Загрузить распакованное расширение** (Load unpacked) и выбери папку проекта.

> Зависимости Three.js и декодеры Draco уже лежат в папке `lib/`. При необходимости их можно перекачать заново через `setup.bat` и `patch.bat`.

### Структура проекта

- `manifest.json` — манифест расширения (MV3).
- `background.js` — сервис-воркер, сетевой и debugger-перехват, скачивание.
- `content.js` / `inject.js` / `inject-webgl.js` / `inject-scene.js` — скрипты страницы.
- `popup.html` / `popup.js` — интерфейс всплывающего окна.
- `converter.html` / `converter.js` — страница пересборки моделей в `.glb`.
- `lib/` — локальные модули Three.js и декодеры Draco.

> *Дисклеймер: предназначено для учебных целей, отладки и изучения WebGL/Three.js-сцен.*
