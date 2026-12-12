@echo off
cd /d "%~dp0"
set B=https://cdn.jsdelivr.net/npm/three@0.160.0
mkdir lib\build 2>nul
mkdir lib\examples\jsm\loaders 2>nul
mkdir lib\examples\jsm\exporters 2>nul
mkdir lib\examples\jsm\utils 2>nul
mkdir lib\examples\jsm\libs 2>nul
mkdir lib\examples\jsm\curves 2>nul
mkdir lib\draco 2>nul

curl -sSL "%B%/build/three.module.js" -o lib\build\three.module.js
curl -sSL "%B%/examples/jsm/loaders/GLTFLoader.js" -o lib\examples\jsm\loaders\GLTFLoader.js
curl -sSL "%B%/examples/jsm/loaders/DRACOLoader.js" -o lib\examples\jsm\loaders\DRACOLoader.js
curl -sSL "%B%/examples/jsm/loaders/FBXLoader.js" -o lib\examples\jsm\loaders\FBXLoader.js
curl -sSL "%B%/examples/jsm/loaders/OBJLoader.js" -o lib\examples\jsm\loaders\OBJLoader.js
curl -sSL "%B%/examples/jsm/loaders/STLLoader.js" -o lib\examples\jsm\loaders\STLLoader.js
curl -sSL "%B%/examples/jsm/exporters/GLTFExporter.js" -o lib\examples\jsm\exporters\GLTFExporter.js
curl -sSL "%B%/examples/jsm/utils/BufferGeometryUtils.js" -o lib\examples\jsm\utils\BufferGeometryUtils.js
curl -sSL "%B%/examples/jsm/utils/TextureUtils.js" -o lib\examples\jsm\utils\TextureUtils.js
curl -sSL "%B%/examples/jsm/libs/fflate.module.js" -o lib\examples\jsm\libs\fflate.module.js
curl -sSL "%B%/examples/jsm/libs/meshopt_decoder.module.js" -o lib\examples\jsm\libs\meshopt_decoder.module.js
curl -sSL "%B%/examples/jsm/curves/NURBSCurve.js" -o lib\examples\jsm\curves\NURBSCurve.js
curl -sSL "%B%/examples/jsm/curves/NURBSUtils.js" -o lib\examples\jsm\curves\NURBSUtils.js
curl -sSL "https://www.gstatic.com/draco/versioned/decoders/1.5.6/draco_decoder.wasm" -o lib\draco\draco_decoder.wasm
curl -sSL "https://www.gstatic.com/draco/versioned/decoders/1.5.6/draco_wasm_wrapper.js" -o lib\draco\draco_wasm_wrapper.js
curl -sSL "https://www.gstatic.com/draco/versioned/decoders/1.5.6/draco_decoder.js" -o lib\draco\draco_decoder.js

echo Готово. Проверь папку lib.
pause